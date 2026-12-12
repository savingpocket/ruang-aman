import React, { useState, useEffect, useMemo } from 'react';
import { motion } from 'motion/react';
import {
  Mail,
  MailOpen,
  ChevronRight,
  Archive,
  ArchiveRestore,
  Search,
  X,
  Check,
  CheckCheck,
  MessageSquare,
} from 'lucide-react';
import { EMOTIONS } from './EmotionSelector.js';
import {
  toggleArchiveConversation,
  searchConversationIdsByKeyword,
  getUnreadCountForUser,
  isConversationArchivedByUser,
  type AppUser,
  type ConversationSummary,
  type MessageStatus,
} from '../lib/conversationService.js';
import { listItemVariants, SPRING_TACTILE } from '../lib/motion.js';

export type MailboxFilter = 'all' | 'unread' | 'archived';

interface RecipientMailboxProps {
  currentUser: AppUser;
  conversations: ConversationSummary[];
  isLoading: boolean;
  onOpenConversation: (conversationId: string) => void;
  onStartCompose: () => void;
}

export const RecipientMailbox: React.FC<RecipientMailboxProps> = ({
  currentUser,
  conversations,
  isLoading,
  onOpenConversation,
  onStartCompose,
}) => {
  const [filter, setFilter] = useState<MailboxFilter>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [matchedSearchIds, setMatchedSearchIds] = useState<Set<string> | null>(null);
  const [isSearching, setIsSearching] = useState<boolean>(false);
  const [archivingId, setArchivingId] = useState<string | null>(null);

  // Debounced search across thread subjects, emotion tags, and permanent Firestore messages
  useEffect(() => {
    const clean = searchQuery.trim();
    if (!clean) {
      setMatchedSearchIds(null);
      setIsSearching(false);
      return;
    }

    let cancelled = false;
    setIsSearching(true);
    const timer = setTimeout(async () => {
      try {
        const ids = await searchConversationIdsByKeyword(conversations, clean);
        if (!cancelled) {
          setMatchedSearchIds(ids);
        }
      } finally {
        if (!cancelled) setIsSearching(false);
      }
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searchQuery, conversations]);

  const getEmotion = (tagId: string) => EMOTIONS.find((e) => e.id === tagId);

  const formatCardDate = (isoString: string) => {
    try {
      const d = new Date(isoString);
      return (
        d.toLocaleDateString('id-ID', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        }) +
        ' · ' +
        d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) +
        ' WIB'
      );
    } catch {
      return '';
    }
  };

  const formatStatusLabel = (status: MessageStatus) => {
    if (status === 'READ') return 'Dibaca';
    if (status === 'DELIVERED') return 'Tersampaikan';
    return 'Terkirim';
  };

  const activeConversations = useMemo(
    () => conversations.filter((c) => !isConversationArchivedByUser(c, currentUser)),
    [conversations, currentUser]
  );

  const archivedConversations = useMemo(
    () => conversations.filter((c) => isConversationArchivedByUser(c, currentUser)),
    [conversations, currentUser]
  );

  const unreadCount = useMemo(
    () =>
      activeConversations.reduce(
        (sum, conv) => sum + getUnreadCountForUser(conv, currentUser),
        0
      ),
    [activeConversations, currentUser]
  );

  const visibleConversations = useMemo(() => {
    let base: ConversationSummary[];
    if (filter === 'archived') {
      base = archivedConversations;
    } else if (filter === 'unread') {
      base = activeConversations.filter((c) => getUnreadCountForUser(c, currentUser) > 0);
    } else {
      base = activeConversations;
    }

    if (searchQuery.trim() && matchedSearchIds) {
      return base.filter((c) => matchedSearchIds.has(c.id));
    }

    return base;
  }, [filter, activeConversations, archivedConversations, currentUser, searchQuery, matchedSearchIds]);

  const handleToggleArchive = async (
    e: React.MouseEvent,
    conv: ConversationSummary
  ) => {
    e.stopPropagation();
    const currentlyArchived = isConversationArchivedByUser(conv, currentUser);
    setArchivingId(conv.id);
    try {
      await toggleArchiveConversation(conv.id, currentUser, !currentlyArchived);
    } finally {
      setArchivingId(null);
    }
  };

  return (
    <div className="w-full space-y-6">
      {/* Mailbox Header & Clean Segmented Filter */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="text-center sm:text-left">
          <h2 className="font-handwriting text-fluid-display font-bold text-[#493D45] dark:text-[#FAF0EC]">
            kotak surat ♡
          </h2>
          <p className="text-xs sm:text-sm text-[#7F7078] dark:text-[#B9A7B0] mt-1">
            {activeConversations.length} percakapan tersimpan · {unreadCount} pesan belum dibaca
          </p>
        </div>

        {/* Interactive Filter Segmented Control */}
        <div className="inline-flex self-center sm:self-auto items-center p-1 rounded-2xl glass-surface bg-white/75 dark:bg-[#251E24]/80">
          {(
            [
              { id: 'all', label: 'Semua' },
              {
                id: 'unread',
                label: `Belum Dibaca${unreadCount > 0 ? ` (${unreadCount})` : ''}`,
              },
              {
                id: 'archived',
                label: `Arsip${archivedConversations.length > 0 ? ` (${archivedConversations.length})` : ''}`,
              },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`relative min-h-[36px] px-3.5 sm:px-4 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                filter === tab.id
                  ? 'text-[#493D45] dark:text-[#1A1419]'
                  : 'text-[#7F7078] dark:text-[#B9A7B0] hover:text-[#493D45] dark:hover:text-[#FAF0EC]'
              }`}
            >
              {filter === tab.id && (
                <motion.span
                  layoutId="inbox-filter-pill"
                  transition={SPRING_TACTILE}
                  className="absolute inset-0 rounded-xl bg-[#F8DDE5] dark:bg-[#E99BB4]"
                />
              )}
              <span className="relative z-10 tabular-nums">{tab.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Permanent Message Search Bar */}
      <div className="relative">
        <Search className="w-4 h-4 text-[#7F7078] dark:text-[#B9A7B0] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="search"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="cari surat lama, balasan, atau perasaan..."
          aria-label="Cari percakapan dan pesan lama"
          className="w-full min-h-[44px] text-xs sm:text-sm pl-10 pr-10 py-2.5 rounded-2xl border border-[#E8D9CC] dark:border-white/12 bg-[#FFFDF9]/90 dark:bg-[#251E24]/80 text-[#493D45] dark:text-[#FAF0EC] placeholder:text-[#7F7078]/60 dark:placeholder:text-[#B9A7B0]/50 outline-none focus:border-[#E99BB4] focus:ring-2 focus:ring-[#E99BB4]/20 transition-all"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            aria-label="Hapus pencarian"
            className="absolute right-2.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full flex items-center justify-center text-[#7F7078] hover:text-[#493D45] dark:text-[#B9A7B0] dark:hover:text-[#FAF0EC] cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Smooth Skeleton Loading */}
      {(isLoading || isSearching) && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 animate-pulse">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="h-28 rounded-[24px] paper-card bg-white/60 dark:bg-white/5"
            />
          ))}
        </div>
      )}

      {/* Empty State */}
      {!isLoading && !isSearching && visibleConversations.length === 0 && (
        <div className="rounded-[28px] paper-card p-8 sm:p-12 text-center">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-[#F8DDE5]/70 dark:bg-[#E99BB4]/15 flex items-center justify-center text-[#D97E9C] dark:text-[#F2AEC4] mb-3.5">
            {filter === 'archived' ? (
              <Archive className="w-6 h-6" />
            ) : filter === 'unread' ? (
              <MailOpen className="w-6 h-6" />
            ) : (
              <Mail className="w-6 h-6" />
            )}
          </div>
          <h3 className="font-handwriting text-3xl font-bold text-[#493D45] dark:text-[#FAF0EC]">
            {searchQuery.trim()
              ? 'tidak ada pesan yang cocok'
              : filter === 'archived'
                ? 'arsip masih kosong'
                : filter === 'unread'
                  ? 'semua surat sudah dibaca ♡'
                  : 'belum ada percakapan'}
          </h3>
          <p className="text-xs sm:text-sm text-[#7F7078] dark:text-[#B9A7B0] mt-1.5 max-w-sm mx-auto leading-relaxed">
            {searchQuery.trim()
              ? 'coba gunakan kata kunci lain untuk menemukan percakapan lama kalian.'
              : filter === 'archived'
                ? 'percakapan yang diarsipkan akan tersimpan rapi di sini dan tidak pernah terhapus.'
                : filter === 'unread'
                  ? 'kamu masih bisa membuka dan membalas semua surat kapan saja di tab Semua.'
                  : `mulai tulis surat pertamamu untuk ${currentUser.partnerName}, atau tunggu surat masuk di sini ♡`}
          </p>
          {!searchQuery.trim() && filter === 'all' && (
            <button
              type="button"
              onClick={onStartCompose}
              className="mt-5 min-h-[42px] px-5 rounded-2xl bg-[#D97E9C] hover:bg-[#CC6F8E] text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              Tulis Surat Baru ♡
            </button>
          )}
          {filter === 'unread' && activeConversations.length > 0 && (
            <button
              type="button"
              onClick={() => setFilter('all')}
              className="mt-5 min-h-[42px] px-5 rounded-2xl bg-[#F8DDE5] dark:bg-[#E99BB4]/20 text-xs font-semibold text-[#493D45] dark:text-[#FAF0EC] cursor-pointer"
            >
              Lihat semua percakapan
            </button>
          )}
        </div>
      )}

      {/* Responsive Envelope Cards Grid (1 col mobile, 2 cols wide desktop) */}
      {!isLoading && !isSearching && visibleConversations.length > 0 && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-3.5 sm:gap-4">
          {visibleConversations.map((conv, idx) => {
            const convUnread = getUnreadCountForUser(conv, currentUser);
            const isUnread = convUnread > 0;
            const isArchived = isConversationArchivedByUser(conv, currentUser);
            const lastFromMe = conv.last_message_sender_email === currentUser.email;

            return (
              <motion.div
                key={conv.id}
                custom={idx}
                variants={listItemVariants}
                initial="initial"
                animate="animate"
                whileHover={{ y: -2 }}
                transition={SPRING_TACTILE}
                role="button"
                tabIndex={0}
                onClick={() => onOpenConversation(conv.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onOpenConversation(conv.id);
                  }
                }}
                className={`w-full text-left rounded-[24px] p-5 border transition-colors group flex items-center justify-between gap-4 cursor-pointer paper-card ${
                  !isUnread
                    ? 'hover:border-[#E99BB4]/60'
                    : 'border-[#E99BB4] dark:border-[#E99BB4]/60 bg-[#FFFDF8] dark:bg-[#2B2229]'
                }`}
              >
                <div className="flex items-start gap-3.5 min-w-0 flex-1">
                  <div
                    className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105 ${
                      !isUnread
                        ? 'bg-[#FFF9F2] dark:bg-white/6 text-[#7F7078] dark:text-[#B9A7B0]'
                        : 'bg-[#F8DDE5] dark:bg-[#E99BB4]/24 text-[#D97E9C] dark:text-[#F2AEC4]'
                    }`}
                  >
                    {!isUnread ? <MailOpen className="w-5 h-5" /> : <Mail className="w-5 h-5" />}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-handwriting text-2xl sm:text-[26px] font-bold text-[#493D45] dark:text-[#FAF0EC] leading-tight truncate max-w-full">
                        {conv.subject || 'surat di ruang aman ♡'}
                      </span>
                      {isUnread && (
                        <span className="text-[11px] font-semibold text-[#D97E9C] dark:text-[#F2AEC4] whitespace-nowrap">
                          · {convUnread} baru
                        </span>
                      )}
                    </div>

                    {/* Emotion tags */}
                    {conv.emotion_tags.length > 0 && (
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-1 text-xs text-[#493D45] dark:text-[#FAF0EC]">
                        {conv.emotion_tags.map((tagId, i) => {
                          const em = getEmotion(tagId);
                          return (
                            <React.Fragment key={tagId}>
                              {i > 0 && (
                                <span aria-hidden="true" className="text-[#7F7078]/60">
                                  ·
                                </span>
                              )}
                              <span className="inline-flex items-center gap-1">
                                <span>{em?.emoji || '♡'}</span>
                                <span>{em?.label || tagId}</span>
                              </span>
                            </React.Fragment>
                          );
                        })}
                      </div>
                    )}

                    {/* Thread metadata: last sender, reply count, status, timestamp */}
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-[#7F7078] dark:text-[#B9A7B0] mt-1.5 tabular-nums">
                      <span>
                        {lastFromMe ? 'Kamu' : currentUser.partnerName}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1">
                        <MessageSquare className="w-3 h-3" />
                        {conv.message_count} pesan
                      </span>
                      {lastFromMe && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span
                            className={`inline-flex items-center gap-0.5 font-medium ${
                              conv.last_message_status === 'READ'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-[#4783A1] dark:text-[#9FD3EA]'
                            }`}
                          >
                            {conv.last_message_status === 'READ' ? (
                              <CheckCheck className="w-3 h-3" />
                            ) : (
                              <Check className="w-3 h-3" />
                            )}
                            {formatStatusLabel(conv.last_message_status)}
                          </span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span>{formatCardDate(conv.last_message_at)}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={archivingId === conv.id}
                    onClick={(e) => handleToggleArchive(e, conv)}
                    aria-label={isArchived ? 'Kembalikan dari arsip' : 'Arsipkan percakapan'}
                    title={isArchived ? 'Kembalikan dari arsip' : 'Arsipkan'}
                    className="w-8 h-8 rounded-full flex items-center justify-center text-[#7F7078] dark:text-[#B9A7B0] hover:text-[#D97E9C] dark:hover:text-[#F2AEC4] hover:bg-[#F8DDE5]/50 dark:hover:bg-white/10 transition-colors cursor-pointer"
                  >
                    {isArchived ? (
                      <ArchiveRestore className="w-4 h-4" />
                    ) : (
                      <Archive className="w-4 h-4" />
                    )}
                  </button>
                  <div className="flex items-center gap-1 text-xs font-semibold text-[#D97E9C] dark:text-[#F2AEC4]">
                    <span className="hidden sm:inline">
                      {isUnread ? 'buka' : 'lihat'}
                    </span>
                    <ChevronRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
                  </div>
                </div>
              </motion.div>
            );
          })}
        </div>
      )}
    </div>
  );
};
