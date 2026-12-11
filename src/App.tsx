import React, { useState, useEffect, useCallback } from 'react';
import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import { AdaptiveNav, type ActiveTab } from './components/AdaptiveNav.js';
import { LoginPage } from './components/LoginPage.js';
import { LetterComposer } from './components/LetterComposer.js';
import { SenderStatus } from './components/SenderStatus.js';
import { RecipientMailbox } from './components/RecipientMailbox.js';
import { OfflineIndicator } from './components/OfflineIndicator.js';
import { FirebaseStatusModal } from './components/FirebaseStatusModal.js';
import { useTheme } from './hooks/useTheme.js';
import { testConnection } from './firebase.js';
import { pageSpatialVariants, type NavDirection } from './lib/motion.js';
import type { UserProfile } from './server/storage.js';

export default function App() {
  const { theme, toggleTheme } = useTheme();

  const [currentUser, setCurrentUser] = useState<UserProfile | null>(() => {
    try {
      const saved = sessionStorage.getItem('ruang_alika_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  const [activeTab, setActiveTab] = useState<ActiveTab>(() => {
    try {
      const saved = sessionStorage.getItem('ruang_alika_user');
      if (saved) {
        const parsed = JSON.parse(saved) as UserProfile;
        return parsed.role === 'recipient' ? 'inbox' : 'compose';
      }
    } catch {
      // ignore
    }
    return 'compose';
  });

  const [navDirection, setNavDirection] = useState<NavDirection>('forward');
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(false);
  const [isFirebaseModalOpen, setIsFirebaseModalOpen] = useState<boolean>(false);
  const [refreshTrigger, setRefreshTrigger] = useState<number>(0);
  const [unreadCount, setUnreadCount] = useState<number>(0);

  useEffect(() => {
    testConnection();
  }, []);

  const handleLoginSuccess = (user: UserProfile, token: string) => {
    setNavDirection('forward');
    setActiveTab(user.role === 'recipient' ? 'inbox' : 'compose');
    setCurrentUser(user);
    try {
      sessionStorage.setItem('ruang_alika_user', JSON.stringify(user));
      sessionStorage.setItem('ruang_alika_token', token);
    } catch {
      // ignore
    }
  };

  const handleLogout = () => {
    setNavDirection('backward');
    setCurrentUser(null);
    setUnreadCount(0);
    try {
      sessionStorage.removeItem('ruang_alika_user');
      sessionStorage.removeItem('ruang_alika_token');
    } catch {
      // ignore
    }
  };

  const handleSelectTab = (nextTab: ActiveTab) => {
    if (nextTab === activeTab) return;
    const order: Record<ActiveTab, number> = {
      compose: 0,
      status: 1,
      inbox: 0,
      unread: 1,
    };
    setNavDirection(order[nextTab] >= order[activeTab] ? 'forward' : 'backward');
    setActiveTab(nextTab);
  };

  const handleMessageSent = useCallback(() => {
    setRefreshTrigger((prev) => prev + 1);
  }, []);

  const handleMailboxFilterChange = useCallback((filter: 'all' | 'unread') => {
    setNavDirection(filter === 'unread' ? 'forward' : 'backward');
    setActiveTab(filter === 'unread' ? 'unread' : 'inbox');
  }, []);

  // Compute unique view key for directional spatial transitions
  const viewKey = !currentUser
    ? 'login'
    : currentUser.role === 'sender'
      ? `sender-${activeTab}`
      : `recipient-${activeTab}`;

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

        {/* Universal Theme-Aware Adaptive Smoky Glass Navigation */}
        <AdaptiveNav
          currentUser={currentUser}
          activeTab={activeTab}
          onSelectTab={handleSelectTab}
          unreadCount={unreadCount}
          theme={theme}
          onToggleTheme={toggleTheme}
          onOpenSecurityModal={() => setIsFirebaseModalOpen(true)}
          onLogout={handleLogout}
          isSidebarCollapsed={isSidebarCollapsed}
          onToggleSidebar={() => setIsSidebarCollapsed((prev) => !prev)}
        />

        {/* Adaptive Main Workspace (Dynamically Adapts to Desktop Sidebar State & Mobile Safe-Area Bottom Nav) */}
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
              {!currentUser ? (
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
                  <LoginPage
                    onLoginSuccess={handleLoginSuccess}
                    onOpenFirebaseModal={() => setIsFirebaseModalOpen(true)}
                  />
                </motion.div>
              ) : currentUser.role === 'sender' ? (
                /* PAGE 2: SENDER WORKSPACE (lulugeminks@gmail.com) */
                <motion.div
                  key={viewKey}
                  custom={navDirection}
                  variants={pageSpatialVariants}
                  initial="initial"
                  animate="animate"
                  exit="exit"
                  className="w-full"
                >
                  {activeTab === 'status' ? (
                    <div className="max-w-2xl mx-auto w-full space-y-5">
                      <div className="text-center sm:text-left">
                        <h2 className="font-handwriting text-fluid-display font-bold text-[#493D45] dark:text-[#FAF0EC]">
                          status suratmu ♡
                        </h2>
                        <p className="text-xs sm:text-sm text-[#7F7078] dark:text-[#B9A7B0] mt-1">
                          pantau apakah suratmu sudah sampai dan dibuka oleh Alika
                        </p>
                      </div>
                      <SenderStatus refreshTrigger={refreshTrigger} variant="panel" />
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_330px] gap-6 xl:gap-8 items-start">
                      {/* Center Primary Letter Studio */}
                      <div className="w-full max-w-2xl mx-auto xl:max-w-none">
                        <div className="text-center xl:text-left mb-5 select-none">
                          <h2 className="font-handwriting text-fluid-display font-bold text-[#493D45] dark:text-[#FAF0EC]">
                            hai, kamu ♡
                          </h2>
                          <p className="text-sm sm:text-base text-[#7F7078] dark:text-[#B9A7B0] mt-1">
                            ada yang ingin kamu ceritakan hari ini?
                          </p>
                        </div>

                        <LetterComposer
                          onMessageSent={handleMessageSent}
                          isDark={theme === 'dark'}
                        />

                        {/* Subtle Compact Receipt on Mobile/Tablet (< xl) */}
                        <div className="xl:hidden">
                          <SenderStatus refreshTrigger={refreshTrigger} variant="compact" />
                        </div>
                      </div>

                      {/* Desktop Contextual Right Panel (>= xl): Metadata-Only Receipts */}
                      <aside className="hidden xl:block sticky top-8">
                        <SenderStatus refreshTrigger={refreshTrigger} variant="panel" />
                      </aside>
                    </div>
                  )}
                </motion.div>
              ) : (
                /* PAGE 3: RECIPIENT MAILBOX (alikahumairah04@gmail.com) */
                <motion.div
                  key={viewKey}
                  custom={navDirection}
                  variants={pageSpatialVariants}
                  initial="initial"
                  animate="animate"
                  exit="exit"
                  className="w-full max-w-4xl mx-auto"
                >
                  <RecipientMailbox
                    filter={activeTab === 'unread' ? 'unread' : 'all'}
                    onFilterChange={handleMailboxFilterChange}
                    onUnreadCountChange={setUnreadCount}
                  />
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </main>

        {/* Quiet Footer (Hidden on mobile when floating bottom capsule is active to prevent collision) */}
        <footer
          className={`py-4 text-center text-xs text-[#7F7078]/75 dark:text-[#B9A7B0]/65 relative z-10 select-none ${
            currentUser ? 'hidden lg:block' : 'block'
          } ${currentUser ? (isSidebarCollapsed ? 'lg:pl-[116px]' : 'lg:pl-[308px]') : ''}`}
        >
          <p className="font-handwriting text-base">
            ruang alika ♡ ruang aman untuk saling mendengar
          </p>
        </footer>

        {/* Top-Edge Spring Offline Indicator */}
        <OfflineIndicator />

        {/* Glassmorphic Security & Firebase Status Modal / Bottom Sheet */}
        <FirebaseStatusModal
          isOpen={isFirebaseModalOpen}
          onClose={() => setIsFirebaseModalOpen(false)}
        />
      </div>
    </MotionConfig>
  );
}
