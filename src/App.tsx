import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import { Bell, X } from 'lucide-react';
import { AdaptiveNav, type ActiveTab } from './components/AdaptiveNav.js';
import { LoginPage } from './components/LoginPage.js';
import { LetterComposer } from './components/LetterComposer.js';
import { SenderStatus } from './components/SenderStatus.js';
import { RecipientMailbox } from './components/RecipientMailbox.js';
import { LetterReaderModal } from './components/LetterReaderModal.js';
import { OfflineIndicator } from './components/OfflineIndicator.js';
import { FirebaseStatusModal } from './components/FirebaseStatusModal.js';
import { NotificationSettingsModal } from './components/NotificationSettingsModal.js';
import { useTheme } from './hooks/useTheme.js';
import { testConnection } from './firebase.js';
import { subscribeAuthState, logoutFirebase } from './lib/firebaseAuth.js';
import {
  refreshCurrentDevicePushRegistration,
  deactivateCurrentDeviceOnLogout,
  subscribeForegroundFcm,
} from './lib/pushNotifications.js';
import {
  syncUserSessionProfile,
  subscribeConversations,
  subscribeUnreadNotifications,
  getUnreadCountForUser,
  isConversationArchivedByUser,
  type AppUser,
  type ConversationSummary,
  type AppNotification,
} from './lib/conversationService.js';
import { pageSpatialVariants, toastVariants, type NavDirection } from './lib/motion.js';

export default function App() {
  const { theme, toggleTheme } = useTheme();

  const [currentUser, setCurrentUser] = useState<AppUser | null>(null);
  const [isAuthChecking, setIsAuthChecking] = useState<boolean>(true);
  const [activeTab, setActiveTab] = useState<ActiveTab>('inbox');
  const [navDirection, setNavDirection] = useState<NavDirection>('forward');
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(false);
  const [isFirebaseModalOpen, setIsFirebaseModalOpen] = useState<boolean>(false);
  const [isNotifModalOpen, setIsNotifModalOpen] = useState<boolean>(false);

  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [isLoadingConversations, setIsLoadingConversations] = useState<boolean>(false);
  const [conversationsError, setConversationsError] = useState<string | null>(null);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [activeToastNotif, setActiveToastNotif] = useState<AppNotification | null>(null);
  const seenNotifIdsRef = useRef<Set<string>>(new Set());
  const activeConversationIdRef = useRef<string | null>(null);
  const pendingDeepLinkConvIdRef = useRef<string | null>(null);
  const currentUserRef = useRef<AppUser | null>(null);

  useEffect(() => {
    currentUserRef.current = currentUser;
  }, [currentUser]);

  // Sync activeConversationId into ref and URL query param (so Service Worker suppresses duplicate OS push when viewing same thread)
  useEffect(() => {
    activeConversationIdRef.current = activeConversationId;
    if (typeof window === 'undefined') return;
    try {
      const url = new URL(window.location.href);
      if (activeConversationId) {
        url.searchParams.set('conversation', activeConversationId);
      } else {
        url.searchParams.delete('conversation');
      }
      window.history.replaceState({}, '', url.pathname + url.search);
    } catch {
      // ignore history errors
    }
  }, [activeConversationId]);

  // Capture initial ?conversation= deep-link & listen for Service Worker notificationclick messages
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const params = new URLSearchParams(window.location.search);
      const initialConv = params.get('conversation');
      if (initialConv) {
        pendingDeepLinkConvIdRef.current = initialConv;
      }
    } catch {
      // ignore
    }

    if (!('serviceWorker' in navigator)) return;
    const handleSwMessage = (event: MessageEvent) => {
      const data = event.data;
      if (data && data.type === 'OPEN_CONVERSATION' && typeof data.conversationId === 'string' && data.conversationId) {
        pendingDeepLinkConvIdRef.current = data.conversationId;
        setActiveTab('inbox');
        setActiveConversationId(data.conversationId);
      } else if (data && data.type === 'PUSH_SUBSCRIPTION_CHANGED' && currentUserRef.current) {
        refreshCurrentDevicePushRegistration(currentUserRef.current).catch(() => {});
      }
    };

    navigator.serviceWorker.addEventListener('message', handleSwMessage);
    return () => {
      navigator.serviceWorker.removeEventListener('message', handleSwMessage);
    };
  }, []);

  useEffect(() => {
    testConnection();
  }, []);

  // 1. Firebase Auth persistent session observer (Remember Me works automatically across reloads/browser restarts)
  useEffect(() => {
    let isMounted = true;

    const unsubscribe = subscribeAuthState(async (firebaseUser) => {
      if (!isMounted) return;

      if (!firebaseUser) {
        setCurrentUser(null);
        setConversations([]);
        setActiveConversationId(null);
        setActiveToastNotif(null);
        seenNotifIdsRef.current.clear();
        setIsAuthChecking(false);
        return;
      }

      try {
        const syncedUser = await syncUserSessionProfile(firebaseUser);
        if (isMounted) {
          setCurrentUser(syncedUser);
          setActiveTab('inbox');
          // Silently refresh FCM token & last_active_at if this device already enabled push
          refreshCurrentDevicePushRegistration(syncedUser).catch(() => {});
        }
      } catch {
        // Fallback minimal profile if offline during initial session restore
        if (isMounted) {
          const email = (firebaseUser.email || '').trim().toLowerCase();
          setCurrentUser({
            uid: firebaseUser.uid,
            email,
            displayName: firebaseUser.displayName || email.split('@')[0] || 'Pengguna',
            partnerEmail:
              email === 'lulugeminks@gmail.com'
                ? 'alikahumairah04@gmail.com'
                : 'lulugeminks@gmail.com',
            partnerName: email === 'lulugeminks@gmail.com' ? 'Alika ♡' : 'Lulu',
          });
        }
      } finally {
        if (isMounted) setIsAuthChecking(false);
      }
    });

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, []);

  // 2. Permanent Firestore conversations subscription for the authenticated user
  useEffect(() => {
    if (!currentUser) return;

    setIsLoadingConversations(true);
    setConversationsError(null);
    const unsubConvs = subscribeConversations(
      currentUser,
      (list) => {
        setConversations(list);
        setConversationsError(null);
        setIsLoadingConversations(false);

        // Apply pending deep-link only if user is an authorized participant of that thread
        if (pendingDeepLinkConvIdRef.current) {
          const targetId = pendingDeepLinkConvIdRef.current;
          if (list.some((c) => c.id === targetId)) {
            setActiveTab('inbox');
            setActiveConversationId(targetId);
            pendingDeepLinkConvIdRef.current = null;
          }
        }
      },
      (err) => {
        setConversationsError(err.message || 'Gagal memuat percakapan dari Firestore.');
        setIsLoadingConversations(false);
      }
    );

    const unsubNotifs = subscribeUnreadNotifications(currentUser, (notifs) => {
      for (const notif of notifs) {
        const dedupeKey = notif.message_id || notif.id;
        if (!seenNotifIdsRef.current.has(dedupeKey)) {
          seenNotifIdsRef.current.add(dedupeKey);
          // Do not disturb user if they are already reading this exact thread
          if (activeConversationIdRef.current === notif.conversation_id) {
            continue;
          }
          setActiveToastNotif(notif);
          break;
        }
      }
    });

    // Listen for foreground FCM messages with deduplication against Firestore notifications
    let unsubFcm: () => void = () => {};
    let cancelled = false;
    subscribeForegroundFcm((payload) => {
      const data = payload.data || {};
      const convId = data.conversation_id || '';
      const msgId = data.message_id || '';
      const dedupeKey = msgId || data.notification_id || '';
      if (!dedupeKey || seenNotifIdsRef.current.has(dedupeKey)) return;
      seenNotifIdsRef.current.add(dedupeKey);

      if (convId && activeConversationIdRef.current === convId) {
        return;
      }

      setActiveToastNotif({
        id: data.notification_id || dedupeKey,
        notification_id: data.notification_id || dedupeKey,
        recipient_id: currentUser.uid,
        recipient_email: currentUser.email,
        sender_id: '',
        conversation_id: convId,
        message_id: msgId,
        type: data.type === 'NEW_REPLY' ? 'NEW_REPLY' : 'NEW_MESSAGE',
        title: data.title || 'Ruang Aman',
        body:
          data.body ||
          (data.type === 'NEW_REPLY'
            ? 'Kamu mendapatkan balasan baru.'
            : 'Kamu menerima pesan baru. Ada seseorang yang ingin menyampaikan sesuatu kepadamu.'),
        is_read: false,
        created_at: new Date().toISOString(),
      });
    }).then((unsub) => {
      if (cancelled) {
        unsub();
      } else {
        unsubFcm = unsub;
      }
    });

    return () => {
      cancelled = true;
      unsubConvs();
      unsubNotifs();
      unsubFcm();
    };
  }, [currentUser]);

  // Compute total unread messages across active (non-archived) conversations
  const unreadCount = useMemo(() => {
    if (!currentUser) return 0;
    return conversations
      .filter((c) => !isConversationArchivedByUser(c, currentUser))
      .reduce((sum, conv) => sum + getUnreadCountForUser(conv, currentUser), 0);
  }, [conversations, currentUser]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeConversationId) || null,
    [conversations, activeConversationId]
  );

  const handleLogout = async () => {
    setNavDirection('backward');
    // Disable push notifications ONLY for this device (leave user's other devices active)
    await deactivateCurrentDeviceOnLogout(currentUser);
    await logoutFirebase();
  };

  const handleSelectTab = (nextTab: ActiveTab) => {
    if (nextTab === activeTab) return;
    const order: Record<ActiveTab, number> = {
      inbox: 0,
      compose: 1,
      status: 2,
    };
    setNavDirection(order[nextTab] >= order[activeTab] ? 'forward' : 'backward');
    setActiveTab(nextTab);
  };

  const handleMessageSent = useCallback((conversationId?: string) => {
    if (conversationId) {
      setActiveTab('inbox');
    }
  }, []);

  const viewKey = isAuthChecking
    ? 'loading'
    : !currentUser
      ? 'login'
      : `workspace-${activeTab}`;

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-dvh bg-[#FFF9F2] dark:bg-[#1A1419] text-[#493D45] dark:text-[#FAF0EC] flex flex-col relative overflow-x-hidden transition-colors duration-300">
        {/* Ambient Spatial Warm Lighting — Strictly Behind All Content (-z-10) */}
        <div
          className="fixed inset-0 pointer-events-none select-none -z-10 overflow-hidden"
          aria-hidden="true"
        >
          <div className="absolute -top-12 left-1/4 w-80 h-80 rounded-full bg-[#F8DDE5]/45 dark:bg-[#E99BB4]/12 blur-3xl transition-colors duration-500" />
          <div className="absolute bottom-12 right-1/4 w-96 h-96 rounded-full bg-[#FFF0B8]/35 dark:bg-[#9E6B7B]/10 blur-3xl transition-colors duration-500" />
          <div className="absolute top-1/2 -right-10 w-72 h-72 rounded-full bg-[#DFF2FA]/40 dark:bg-[#5E7C94]/10 blur-3xl transition-colors duration-500" />
        </div>

        {/* Privacy-safe Async Notification Toast (never exposes private message text) */}
        <AnimatePresence>
          {activeToastNotif && (
            <motion.div
              key={activeToastNotif.id}
              variants={toastVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              role="status"
              aria-live="polite"
              className="fixed top-4 left-1/2 -translate-x-1/2 z-40 w-[calc(100vw-28px)] max-w-md rounded-2xl glass-surface bg-[#FFFDF9]/95 dark:bg-[#251E24]/95 border border-[#E99BB4]/60 px-4 py-3.5 flex items-center justify-between gap-3 shadow-lg"
            >
              <button
                type="button"
                onClick={() => {
                  setActiveConversationId(activeToastNotif.conversation_id);
                  setActiveToastNotif(null);
                }}
                className="flex items-center gap-3 min-w-0 text-left flex-1 cursor-pointer"
              >
                <span className="w-9 h-9 rounded-full bg-[#F8DDE5] dark:bg-[#E99BB4]/20 text-[#D97E9C] dark:text-[#F2AEC4] flex items-center justify-center shrink-0">
                  <Bell className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#493D45] dark:text-[#FAF0EC]">
                    {activeToastNotif.title}
                  </p>
                  <p className="text-xs text-[#7F7078] dark:text-[#B9A7B0] truncate">
                    {activeToastNotif.body}
                  </p>
                </div>
              </button>
              <button
                type="button"
                onClick={() => setActiveToastNotif(null)}
                aria-label="Tutup notifikasi"
                className="w-8 h-8 rounded-full flex items-center justify-center text-[#7F7078] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Universal Theme-Aware Adaptive Smoky Glass Navigation */}
        <AdaptiveNav
          currentUser={currentUser}
          activeTab={activeTab}
          onSelectTab={handleSelectTab}
          unreadCount={unreadCount}
          theme={theme}
          onToggleTheme={toggleTheme}
          onOpenSecurityModal={() => setIsFirebaseModalOpen(true)}
          onOpenNotificationSettings={() => setIsNotifModalOpen(true)}
          onLogout={handleLogout}
          isSidebarCollapsed={isSidebarCollapsed}
          onToggleSidebar={() => setIsSidebarCollapsed((prev) => !prev)}
        />

        {/* Adaptive Main Workspace */}
        <main
          className={`flex-1 w-full relative z-10 flex flex-col transition-[padding] duration-300 ease-[cubic-bezier(0.2,0.8,0.2,1)] ${
            currentUser
              ? `pb-safe-nav lg:pb-10 pt-2 lg:pt-8 px-4 sm:px-6 lg:pr-8 ${
                  isSidebarCollapsed ? 'lg:pl-[116px]' : 'lg:pl-[308px]'
                }`
              : 'px-4 sm:px-6 py-6 sm:py-10 justify-center'
          }`}
        >
          <div className="w-full max-w-6xl mx-auto flex-1 flex flex-col justify-center">
            <AnimatePresence mode="wait" custom={navDirection}>
              {isAuthChecking ? (
                <motion.div
                  key="auth-loading"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="text-center py-12"
                >
                  <p className="font-handwriting text-3xl text-[#493D45] dark:text-[#FAF0EC]">
                    membuka ruang aman ♡
                  </p>
                </motion.div>
              ) : !currentUser ? (
                /* PAGE 1: LOGIN */
                <motion.div
                  key={viewKey}
                  custom={navDirection}
                  variants={pageSpatialVariants}
                  initial="initial"
                  animate="animate"
                  exit="exit"
                  className="w-full"
                >
                  <LoginPage onOpenFirebaseModal={() => setIsFirebaseModalOpen(true)} />
                </motion.div>
              ) : activeTab === 'compose' ? (
                /* EQUAL TWO-WAY COMPOSER WORKSPACE (Available to BOTH accounts) */
                <motion.div
                  key={viewKey}
                  custom={navDirection}
                  variants={pageSpatialVariants}
                  initial="initial"
                  animate="animate"
                  exit="exit"
                  className="w-full"
                >
                  <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_330px] gap-6 xl:gap-8 items-start">
                    <div className="w-full max-w-2xl mx-auto xl:max-w-none">
                      <div className="text-center xl:text-left mb-5 select-none">
                        <h2 className="font-handwriting text-fluid-display font-bold text-[#493D45] dark:text-[#FAF0EC]">
                          hai, {currentUser.displayName.toLowerCase()} ♡
                        </h2>
                        <p className="text-sm sm:text-base text-[#7F7078] dark:text-[#B9A7B0] mt-1">
                          ada yang ingin kamu ceritakan ke {currentUser.partnerName} hari ini?
                        </p>
                      </div>

                      <LetterComposer
                        currentUser={currentUser}
                        onMessageSent={handleMessageSent}
                        isDark={theme === 'dark'}
                      />

                      {/* Subtle Compact Receipt on Mobile/Tablet (< xl) */}
                      <div className="xl:hidden">
                        <SenderStatus
                          currentUser={currentUser}
                          conversations={conversations}
                          isLoading={isLoadingConversations}
                          variant="compact"
                          onSelectConversation={setActiveConversationId}
                        />
                      </div>
                    </div>

                    {/* Desktop Contextual Right Panel (>= xl) */}
                    <aside className="hidden xl:block sticky top-8">
                      <SenderStatus
                        currentUser={currentUser}
                        conversations={conversations}
                        isLoading={isLoadingConversations}
                        variant="panel"
                        onSelectConversation={setActiveConversationId}
                      />
                    </aside>
                  </div>
                </motion.div>
              ) : activeTab === 'status' ? (
                /* EQUAL TWO-WAY HISTORY & DELIVERY STATUS TAB (Available to BOTH accounts) */
                <motion.div
                  key={viewKey}
                  custom={navDirection}
                  variants={pageSpatialVariants}
                  initial="initial"
                  animate="animate"
                  exit="exit"
                  className="w-full"
                >
                  <div className="max-w-2xl mx-auto w-full space-y-5">
                    <div className="text-center sm:text-left">
                      <h2 className="font-handwriting text-fluid-display font-bold text-[#493D45] dark:text-[#FAF0EC]">
                        riwayat suratmu ♡
                      </h2>
                      <p className="text-xs sm:text-sm text-[#7F7078] dark:text-[#B9A7B0] mt-1">
                        pantau status terkirim, tersampaikan, dan dibaca untuk seluruh percakapan kalian
                      </p>
                    </div>
                    <SenderStatus
                      currentUser={currentUser}
                      conversations={conversations}
                      isLoading={isLoadingConversations}
                      variant="panel"
                      onSelectConversation={setActiveConversationId}
                    />
                  </div>
                </motion.div>
              ) : (
                /* EQUAL TWO-WAY UNIFIED MAILBOX (Available to BOTH accounts) */
                <motion.div
                  key={viewKey}
                  custom={navDirection}
                  variants={pageSpatialVariants}
                  initial="initial"
                  animate="animate"
                  exit="exit"
                  className="w-full max-w-4xl mx-auto"
                >
                  {conversationsError && (
                    <div
                      role="alert"
                      className="mb-4 p-4 rounded-2xl bg-[#FFF0B8]/90 dark:bg-amber-950/50 border border-[#E6D080] dark:border-amber-700/40 text-[#5C4D1D] dark:text-amber-200 text-xs leading-relaxed"
                    >
                      <p className="font-semibold">Gagal memuat kotak surat dari Firestore</p>
                      <p className="mt-1">{conversationsError}</p>
                    </div>
                  )}
                  <RecipientMailbox
                    currentUser={currentUser}
                    conversations={conversations}
                    isLoading={isLoadingConversations}
                    onOpenConversation={setActiveConversationId}
                    onStartCompose={() => handleSelectTab('compose')}
                  />
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </main>

        {/* Quiet Footer */}
        <footer
          className={`py-4 text-center text-xs text-[#7F7078]/75 dark:text-[#B9A7B0]/65 relative z-10 select-none ${
            currentUser ? 'hidden lg:block' : 'block'
          } ${currentUser ? (isSidebarCollapsed ? 'lg:pl-[116px]' : 'lg:pl-[308px]') : ''}`}
        >
          <p className="font-handwriting text-base">
            ruang aman ♡ tempat saling mendengar tanpa tekanan
          </p>
        </footer>

        {/* Top-Edge Spring Offline Indicator */}
        <OfflineIndicator />

        {/* Full Thread Reader & Reply Overlay */}
        <LetterReaderModal
          conversationId={activeConversationId}
          conversation={activeConversation}
          currentUser={currentUser}
          onClose={() => setActiveConversationId(null)}
        />

        {/* Glassmorphic Security & Firebase Status Modal / Bottom Sheet */}
        <FirebaseStatusModal
          isOpen={isFirebaseModalOpen}
          onClose={() => setIsFirebaseModalOpen(false)}
        />

        {/* Glassmorphic Push Notification & Multi-Device Settings Modal */}
        <NotificationSettingsModal
          isOpen={isNotifModalOpen}
          onClose={() => setIsNotifModalOpen(false)}
          currentUser={currentUser}
        />
      </div>
    </MotionConfig>
  );
}
