import React from 'react';
import { motion } from 'motion/react';
import { Check, CheckCheck, Lock, MessageSquare } from 'lucide-react';
import { EMOTIONS } from './EmotionSelector.js';
import type { AppUser, ConversationSummary, MessageStatus } from '../lib/conversationService.js';
import { listItemVariants } from '../lib/motion.js';

interface SenderStatusProps {
  currentUser: AppUser;
  conversations: ConversationSummary[];
  isLoading?: boolean;
  /** 'compact' for subtle inline receipt under composer; 'panel' for desktop side panel or mobile Riwayat tab */
  variant?: 'compact' | 'panel';
  onSelectConversation?: (conversationId: string) => void;
}

export const SenderStatus: React.FC<SenderStatusProps> = ({
  currentUser,
  conversations,
  isLoading = false,
  variant = 'compact',
  onSelectConversation,
}) => {
  // Show threads where current user sent the initial or latest message
  const sentThreads = conversations.filter(
    (c) =>
      c.created_by === currentUser.uid ||
      c.created_by_email === currentUser.email ||
      c.last_message_sender_email === currentUser.email
  );

  const formatTime = (isoString: string) => {
    try {
      const d = new Date(isoString);
      return d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) + ' WIB';
    } catch {
      return '';
    }
  };

  const formatDate = (isoString: string) => {
    try {
      const d = new Date(isoString);
      return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
    } catch {
      return '';
    }
  };

  const getEmoji = (tagId: string) => {
    const found = EMOTIONS.find((e) => e.id === tagId);
    return found ? found.emoji : '♡';
  };

  const getStatusText = (status: MessageStatus, partnerName: string) => {
    if (status === 'READ') return `${partnerName.toLowerCase()} sudah membacanya ♡`;
    if (status === 'DELIVERED') return 'pesanmu sudah tersampaikan ♡';
    return 'pesanmu sudah terkirim ♡';
  };

  const getStatusBadge = (status: MessageStatus) => {
    if (status === 'READ') return 'Dibaca';
    if (status === 'DELIVERED') return 'Tersampaikan';
    return 'Terkirim';
  };

  if (variant === 'compact') {
    if (isLoading || sentThreads.length === 0) return null;
    const latest = sentThreads[0];
    const isLatestRead = latest.last_message_status === 'READ';

    return (
      <motion.button
        type="button"
        onClick={() => onSelectConversation?.(latest.id)}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
        className="w-full text-left mt-5 rounded-2xl glass-surface bg-white/75 dark:bg-[#251E24]/75 px-4 py-3.5 flex items-center gap-3 text-xs cursor-pointer"
      >
        <div
          className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
            isLatestRead
              ? 'bg-[#F8DDE5] dark:bg-[#E99BB4]/22 text-[#D97E9C] dark:text-[#F2AEC4]'
              : 'bg-[#DFF2FA] dark:bg-[#A2D3EA]/20 text-[#4783A1] dark:text-[#9FD3EA]'
          }`}
        >
          {isLatestRead ? <CheckCheck className="w-4 h-4" /> : <Check className="w-4 h-4" />}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 font-medium text-[#493D45] dark:text-[#FAF0EC]">
            <span className="truncate">
              {getStatusText(latest.last_message_status, currentUser.partnerName)}
            </span>
            <span className="inline-flex items-center gap-0.5 ml-0.5 shrink-0">
              {latest.emotion_tags.map((tag) => (
                <span key={tag} className="text-sm">
                  {getEmoji(tag)}
                </span>
              ))}
            </span>
          </div>
          <p className="text-[11px] text-[#7F7078] dark:text-[#B9A7B0] tabular-nums mt-0.5">
            {getStatusBadge(latest.last_message_status)} · {formatTime(latest.last_message_at)} ·{' '}
            {latest.message_count} pesan
          </p>
        </div>
      </motion.button>
    );
  }

  // Panel view (Desktop Right Spatial Panel & Mobile "Riwayat" Tab)
  return (
    <div className="rounded-[26px] glass-surface bg-white/80 dark:bg-[#251E24]/82 p-5 sm:p-6">
      <div className="flex items-center justify-between gap-2 pb-3.5 mb-4 border-b border-[#EBDCD0]/75 dark:border-white/10">
        <div>
          <h3 className="font-handwriting text-2xl font-bold text-[#493D45] dark:text-[#FAF0EC] leading-none">
            riwayat & status surat
          </h3>
          <p className="text-[11px] text-[#7F7078] dark:text-[#B9A7B0] mt-1">
            klik percakapan untuk membaca atau melanjutkan balasan
          </p>
        </div>
      </div>

      {isLoading ? (
        <div className="space-y-3 animate-pulse py-2">
          <div className="h-12 rounded-xl bg-[#EBDCD0]/50 dark:bg-white/8" />
          <div className="h-12 rounded-xl bg-[#EBDCD0]/40 dark:bg-white/5" />
        </div>
      ) : sentThreads.length === 0 ? (
        <div className="py-8 text-center space-y-2">
          <p className="font-handwriting text-2xl text-[#493D45] dark:text-[#FAF0EC]">
            belum ada surat terkirim
          </p>
          <p className="text-xs text-[#7F7078] dark:text-[#B9A7B0] max-w-xs mx-auto leading-relaxed">
            setelah kamu mengirim surat atau balasan, status pengiriman dan riwayatnya akan muncul di sini.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-[#EBDCD0]/65 dark:divide-white/8">
          {sentThreads.map((item, idx) => {
            const isRead = item.last_message_status === 'READ';
            return (
              <motion.button
                key={item.id}
                type="button"
                onClick={() => onSelectConversation?.(item.id)}
                custom={idx}
                variants={listItemVariants}
                initial="initial"
                animate="animate"
                className="w-full text-left py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3 cursor-pointer hover:opacity-85 transition-opacity"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                      isRead
                        ? 'bg-[#F8DDE5] dark:bg-[#E99BB4]/22 text-[#D97E9C] dark:text-[#F2AEC4]'
                        : 'bg-[#DFF2FA] dark:bg-[#A2D3EA]/20 text-[#4783A1] dark:text-[#9FD3EA]'
                    }`}
                  >
                    {isRead ? <CheckCheck className="w-4 h-4" /> : <Check className="w-4 h-4" />}
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-[#493D45] dark:text-[#FAF0EC] truncate">
                      {item.subject || getStatusText(item.last_message_status, currentUser.partnerName)}
                    </div>
                    <div className="text-[11px] text-[#7F7078] dark:text-[#B9A7B0] flex items-center gap-1.5 mt-0.5 tabular-nums flex-wrap">
                      <span>{formatDate(item.last_message_at)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatTime(item.last_message_at)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-0.5">
                        <MessageSquare className="w-3 h-3" />
                        {item.message_count}
                      </span>
                      {item.emotion_tags.length > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex gap-0.5">
                            {item.emotion_tags.map((tag) => (
                              <span key={tag}>{getEmoji(tag)}</span>
                            ))}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <span
                  className={`text-[11px] font-medium shrink-0 ${
                    isRead
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-[#4783A1] dark:text-[#9FD3EA]'
                  }`}
                >
                  {getStatusBadge(item.last_message_status)}
                </span>
              </motion.button>
            );
          })}
        </div>
      )}

      {/* Privacy assurance footer */}
      <div className="mt-5 pt-3.5 border-t border-[#EBDCD0]/70 dark:border-white/10 flex items-start gap-2 text-[11px] text-[#7F7078] dark:text-[#B9A7B0] leading-relaxed">
        <Lock className="w-3.5 h-3.5 text-[#D97E9C] dark:text-[#F2AEC4] shrink-0 mt-0.5" />
        <span>
          Seluruh pesan tersimpan permanen di Firestore dan hanya dapat diakses oleh dua akun peserta percakapan.
        </span>
      </div>
    </div>
  );
};
