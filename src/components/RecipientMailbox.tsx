import React, { useEffect, useState, useCallback } from 'react';
import { motion } from 'motion/react';
import { Mail, MailOpen, ChevronRight } from 'lucide-react';
import { EMOTIONS } from './EmotionSelector.js';
import { LetterReaderModal } from './LetterReaderModal.js';
import { listItemVariants, SPRING_TACTILE } from '../lib/motion.js';

interface InboxLetter {
  id: string;
  emotionTags: string[];
  createdAt: string;
  readAt: string | null;
  isRead: boolean;
}

interface RecipientMailboxProps {
  filter: 'all' | 'unread';
  onFilterChange: (filter: 'all' | 'unread') => void;
  onUnreadCountChange: (count: number) => void;
}

export const RecipientMailbox: React.FC<RecipientMailboxProps> = ({
  filter,
  onFilterChange,
  onUnreadCountChange,
}) => {
  const [letters, setLetters] = useState<InboxLetter[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [activeMessageId, setActiveMessageId] = useState<string | null>(null);

  const fetchInbox = useCallback(async () => {
    try {
      const res = await fetch('/api/messages/inbox', {
        headers: {
          Authorization: 'Bearer alika-token',
        },
      });
      if (!res.ok) return;
      const data = await res.json();
      const list: InboxLetter[] = data.letters || [];
      setLetters(list);
      onUnreadCountChange(list.filter((l) => !l.isRead).length);
    } catch {
      // silent fail
    } finally {
      setIsLoading(false);
    }
  }, [onUnreadCountChange]);

  useEffect(() => {
    fetchInbox();
  }, [fetchInbox]);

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

  const unreadCount = letters.filter((l) => !l.isRead).length;
  const visibleLetters = filter === 'unread' ? letters.filter((l) => !l.isRead) : letters;

  return (
    <div className="w-full space-y-6">
      {/* Mailbox Header & Clean Segmented Filter */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="text-center sm:text-left">
          <h2 className="font-handwriting text-fluid-display font-bold text-[#493D45] dark:text-[#FAF0EC]">
            kotak surat alika ♡
          </h2>
          <p className="text-xs sm:text-sm text-[#7F7078] dark:text-[#B9A7B0] mt-1">
            {letters.length} surat tersimpan · {unreadCount} belum dibuka
          </p>
        </div>

        {/* Interactive Filter Segmented Control */}
        <div className="inline-flex self-center sm:self-auto items-center p-1 rounded-2xl glass-surface bg-white/75 dark:bg-[#251E24]/80">
          <button
            type="button"
            onClick={() => onFilterChange('all')}
            className={`relative min-h-[36px] px-4 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              filter === 'all'
                ? 'text-[#493D45] dark:text-[#1A1419]'
                : 'text-[#7F7078] dark:text-[#B9A7B0] hover:text-[#493D45] dark:hover:text-[#FAF0EC]'
            }`}
          >
            {filter === 'all' && (
              <motion.span
                layoutId="inbox-filter-pill"
                transition={SPRING_TACTILE}
                className="absolute inset-0 rounded-xl bg-[#F8DDE5] dark:bg-[#E99BB4]"
              />
            )}
            <span className="relative z-10">Semua Surat</span>
          </button>

          <button
            type="button"
            onClick={() => onFilterChange('unread')}
            className={`relative min-h-[36px] px-4 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              filter === 'unread'
                ? 'text-[#493D45] dark:text-[#1A1419]'
                : 'text-[#7F7078] dark:text-[#B9A7B0] hover:text-[#493D45] dark:hover:text-[#FAF0EC]'
            }`}
          >
            {filter === 'unread' && (
              <motion.span
                layoutId="inbox-filter-pill"
                transition={SPRING_TACTILE}
                className="absolute inset-0 rounded-xl bg-[#F8DDE5] dark:bg-[#E99BB4]"
              />
            )}
            <span className="relative z-10 tabular-nums">
              Belum Dibaca{unreadCount > 0 ? ` (${unreadCount})` : ''}
            </span>
          </button>
        </div>
      </div>

      {/* Smooth Skeleton Loading */}
      {isLoading && (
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
      {!isLoading && visibleLetters.length === 0 && (
        <div className="rounded-[28px] paper-card p-8 sm:p-12 text-center">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-[#F8DDE5]/70 dark:bg-[#E99BB4]/15 flex items-center justify-center text-[#D97E9C] dark:text-[#F2AEC4] mb-3.5">
            {filter === 'unread' ? <MailOpen className="w-6 h-6" /> : <Mail className="w-6 h-6" />}
          </div>
          <h3 className="font-handwriting text-3xl font-bold text-[#493D45] dark:text-[#FAF0EC]">
            {filter === 'unread' ? 'semua surat sudah dibaca ♡' : 'belum ada surat masuk'}
          </h3>
          <p className="text-xs sm:text-sm text-[#7F7078] dark:text-[#B9A7B0] mt-1.5 max-w-sm mx-auto leading-relaxed">
            {filter === 'unread'
              ? 'kamu masih bisa membuka dan membaca kembali semua surat di tab Semua Surat.'
              : 'saat pasanganmu mengirim surat dari hatinya, amplopnya akan muncul di kotak surat ini ♡'}
          </p>
          {filter === 'unread' && letters.length > 0 && (
            <button
              type="button"
              onClick={() => onFilterChange('all')}
              className="mt-5 min-h-[42px] px-5 rounded-2xl bg-[#F8DDE5] dark:bg-[#E99BB4]/20 text-xs font-semibold text-[#493D45] dark:text-[#FAF0EC] cursor-pointer"
            >
              Lihat semua surat
            </button>
          )}
        </div>
      )}

      {/* Responsive Envelope Cards Grid (1 col mobile, 2 cols wide desktop) */}
      {!isLoading && visibleLetters.length > 0 && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-3.5 sm:gap-4">
          {visibleLetters.map((letter, idx) => (
            <motion.button
              key={letter.id}
              type="button"
              custom={idx}
              variants={listItemVariants}
              initial="initial"
              animate="animate"
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.98 }}
              transition={SPRING_TACTILE}
              onClick={() => setActiveMessageId(letter.id)}
              className={`w-full text-left rounded-[24px] p-5 border transition-colors group flex items-center justify-between gap-4 cursor-pointer paper-card ${
                letter.isRead
                  ? 'hover:border-[#E99BB4]/60'
                  : 'border-[#E99BB4] dark:border-[#E99BB4]/60 bg-[#FFFDF8] dark:bg-[#2B2229]'
              }`}
            >
              <div className="flex items-start gap-3.5 min-w-0">
                <div
                  className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105 ${
                    letter.isRead
                      ? 'bg-[#FFF9F2] dark:bg-white/6 text-[#7F7078] dark:text-[#B9A7B0]'
                      : 'bg-[#F8DDE5] dark:bg-[#E99BB4]/24 text-[#D97E9C] dark:text-[#F2AEC4]'
                  }`}
                >
                  {letter.isRead ? <MailOpen className="w-5 h-5" /> : <Mail className="w-5 h-5" />}
                </div>

                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-handwriting text-2xl sm:text-[26px] font-bold text-[#493D45] dark:text-[#FAF0EC] leading-tight">
                      surat cinta ♡
                    </span>
                    {!letter.isRead && (
                      <span className="text-[11px] font-semibold text-[#D97E9C] dark:text-[#F2AEC4]">
                        · baru
                      </span>
                    )}
                  </div>

                  {/* Clean unboxed emotion expression metadata */}
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-1 text-xs text-[#493D45] dark:text-[#FAF0EC]">
                    {letter.emotionTags.map((tagId, i) => {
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

                  <p className="text-[11px] text-[#7F7078] dark:text-[#B9A7B0] mt-1.5 tabular-nums">
                    {formatCardDate(letter.createdAt)}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 text-xs font-semibold text-[#D97E9C] dark:text-[#F2AEC4] shrink-0">
                <span className="hidden sm:inline">
                  {letter.isRead ? 'baca lagi' : 'buka'}
                </span>
                <ChevronRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
              </div>
            </motion.button>
          ))}
        </div>
      )}

      {/* Glassmorphic Pan-to-Dismiss Reader Overlay */}
      <LetterReaderModal
        messageId={activeMessageId}
        onClose={() => {
          setActiveMessageId(null);
          fetchInbox();
        }}
      />
    </div>
  );
};
