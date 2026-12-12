import React, { useEffect, useState, useRef } from 'react';
import { motion } from 'motion/react';
import {
  ArrowLeft,
  Heart,
  ShieldCheck,
  Send,
  Archive,
  ArchiveRestore,
  Check,
  CheckCheck,
  CornerDownRight,
} from 'lucide-react';
import { EMOTIONS } from './EmotionSelector.js';
import { GlassOverlay } from './GlassOverlay.js';
import {
  subscribeThreadMessages,
  markThreadAsRead,
  replyToConversation,
  toggleArchiveConversation,
  isConversationArchivedByUser,
  type AppUser,
  type ConversationSummary,
  type ThreadMessage,
  type MessageStatus,
} from '../lib/conversationService.js';
import { SPRING_BOUNCE, SPRING_TACTILE } from '../lib/motion.js';

interface LetterReaderModalProps {
  conversationId: string | null;
  conversation: ConversationSummary | null;
  currentUser: AppUser | null;
  onClose: () => void;
}

export const LetterReaderModal: React.FC<LetterReaderModalProps> = ({
  conversationId,
  conversation,
  currentUser,
  onClose,
}) => {
  const [messages, setMessages] = useState<ThreadMessage[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [replyContent, setReplyContent] = useState<string>('');
  const [isReplying, setIsReplying] = useState<boolean>(false);
  const [replyError, setReplyError] = useState<string | null>(null);
  const [isArchiving, setIsArchiving] = useState<boolean>(false);
  const clientRequestIdRef = useRef<string>(
    'reply_' + Math.random().toString(36).substring(2, 11) + '_' + Date.now().toString(36)
  );

  useEffect(() => {
    if (!conversationId || !currentUser) {
      setMessages([]);
      setError(null);
      setReplyError(null);
      return;
    }

    setIsLoading(true);
    setError(null);

    const unsubscribe = subscribeThreadMessages(
      conversationId,
      (list) => {
        setMessages(list);
        setIsLoading(false);

        // CRITICAL: Status READ is updated ONLY when the recipient actually opens the thread
        const hasUnreadIncoming = list.some(
          (m) => m.sender_id !== currentUser.uid && m.status !== 'READ'
        );
        if (hasUnreadIncoming) {
          markThreadAsRead(conversationId, currentUser, list).catch(() => {
            // non-fatal
          });
        }
      },
      (err) => {
        setError(err.message || 'Gagal memuat percakapan.');
        setIsLoading(false);
      }
    );

    return () => {
      unsubscribe();
    };
  }, [conversationId, currentUser]);

  const getEmotion = (tagId: string) => EMOTIONS.find((e) => e.id === tagId);

  const formatDateTime = (isoString: string) => {
    try {
      const d = new Date(isoString);
      return (
        d.toLocaleDateString('id-ID', {
          weekday: 'short',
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

  const formatStatusBadge = (status: MessageStatus, readAt: string | null) => {
    if (status === 'READ') {
      return readAt ? `Dibaca · ${formatDateTime(readAt)}` : 'Dibaca';
    }
    if (status === 'DELIVERED') return 'Tersampaikan';
    return 'Terkirim';
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!conversationId || !currentUser || !replyContent.trim() || isReplying) return;

    setIsReplying(true);
    setReplyError(null);

    try {
      const lastMessage = messages[messages.length - 1];
      await replyToConversation({
        user: currentUser,
        conversationId,
        content: replyContent.trim(),
        replyToMessageId: lastMessage ? lastMessage.id : null,
        clientRequestId: clientRequestIdRef.current,
      });

      setReplyContent('');
      clientRequestIdRef.current =
        'reply_' + Math.random().toString(36).substring(2, 11) + '_' + Date.now().toString(36);
    } catch (err: unknown) {
      setReplyError(
        err instanceof Error ? err.message : 'Gagal mengirim balasan. Tulisanmu tetap aman di sini.'
      );
    } finally {
      setIsReplying(false);
    }
  };

  const handleToggleArchive = async () => {
    if (!conversation || !currentUser || isArchiving) return;
    setIsArchiving(true);
    try {
      const archived = isConversationArchivedByUser(conversation, currentUser);
      await toggleArchiveConversation(conversation.id, currentUser, !archived);
    } finally {
      setIsArchiving(false);
    }
  };

  const isArchived =
    conversation && currentUser
      ? isConversationArchivedByUser(conversation, currentUser)
      : false;
  const rootMessage = messages[0] || null;

  return (
    <GlassOverlay
      isOpen={Boolean(conversationId)}
      onClose={onClose}
      ariaLabel="Membaca rangkaian percakapan Ruang Aman"
      maxWidthClass="max-w-2xl"
    >
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-3 pb-4 mb-5 border-b border-[#EBDCD0]/75 dark:border-white/10">
        <motion.button
          type="button"
          whileTap={{ scale: 0.96 }}
          transition={SPRING_TACTILE}
          onClick={onClose}
          className="min-h-[40px] px-3.5 rounded-full bg-[#FFF9F2] dark:bg-white/8 hover:bg-[#F8DDE5]/70 dark:hover:bg-white/15 text-xs font-semibold text-[#493D45] dark:text-[#FAF0EC] flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>kembali</span>
        </motion.button>

        <div className="flex items-center gap-2">
          {conversation && (
            <motion.button
              type="button"
              disabled={isArchiving}
              whileTap={{ scale: 0.95 }}
              transition={SPRING_TACTILE}
              onClick={handleToggleArchive}
              className="min-h-[36px] px-3 rounded-full bg-[#FFF9F2] dark:bg-white/8 hover:bg-[#F8DDE5]/60 dark:hover:bg-white/15 text-xs font-medium text-[#7F7078] dark:text-[#B9A7B0] hover:text-[#493D45] dark:hover:text-[#FAF0EC] flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              {isArchived ? (
                <>
                  <ArchiveRestore className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Keluarkan dari Arsip</span>
                </>
              ) : (
                <>
                  <Archive className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Arsipkan</span>
                </>
              )}
            </motion.button>
          )}

          <span className="text-xs text-[#7F7078] dark:text-[#B9A7B0] flex items-center gap-1.5 whitespace-nowrap">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <span className="hidden sm:inline">Permanen</span>
          </span>
        </div>
      </div>

      {/* Smooth Skeleton Loading State */}
      {isLoading && (
        <div className="py-10 space-y-5 animate-pulse" aria-busy="true">
          <div className="flex flex-col items-center gap-2.5">
            <div className="w-12 h-12 rounded-full bg-[#F8DDE5]/70 dark:bg-white/10" />
            <div className="h-6 w-48 rounded-lg bg-[#EBDCD0]/70 dark:bg-white/10" />
            <div className="h-3.5 w-36 rounded-lg bg-[#EBDCD0]/50 dark:bg-white/5" />
          </div>
          <div className="space-y-3 pt-4">
            <div className="h-4 w-full rounded bg-[#EBDCD0]/60 dark:bg-white/8" />
            <div className="h-4 w-11/12 rounded bg-[#EBDCD0]/60 dark:bg-white/8" />
            <div className="h-4 w-4/5 rounded bg-[#EBDCD0]/60 dark:bg-white/8" />
          </div>
        </div>
      )}

      {/* Error State */}
      {error && !isLoading && (
        <div className="py-10 text-center space-y-4">
          <p className="text-sm text-rose-600 dark:text-rose-400 font-medium">{error}</p>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-5 rounded-2xl bg-[#F8DDE5] dark:bg-[#E99BB4]/20 text-xs font-semibold text-[#493D45] dark:text-[#FAF0EC] cursor-pointer"
          >
            Kembali
          </button>
        </div>
      )}

      {/* Full Thread View */}
      {!isLoading && !error && rootMessage && currentUser && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
          className="space-y-6"
        >
          {/* Thread Header */}
          <div className="text-center">
            <motion.div
              initial={{ scale: 0.85, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={SPRING_BOUNCE}
              className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-[#F8DDE5] dark:bg-[#E99BB4]/20 text-[#D97E9C] dark:text-[#F2AEC4] mb-2.5"
            >
              <Heart className="w-6 h-6 fill-current" />
            </motion.div>
            <h2 className="font-handwriting text-fluid-title font-bold text-[#493D45] dark:text-[#FAF0EC]">
              {conversation?.subject || 'rangkaian surat kalian ♡'}
            </h2>
            <p className="text-xs text-[#7F7078] dark:text-[#B9A7B0] mt-1 tabular-nums">
              {messages.length} pesan dalam percakapan ini · dimulai {formatDateTime(rootMessage.created_at)}
            </p>
          </div>

          {/* Emotion Metadata from Root Message */}
          {rootMessage.emotion_tags.length > 0 && (
            <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 text-xs text-[#7F7078] dark:text-[#B9A7B0] py-2 border-y border-[#EBDCD0]/60 dark:border-white/10">
              <span>perasaan awal:</span>
              {rootMessage.emotion_tags.map((tagId, idx) => {
                const em = getEmotion(tagId);
                return (
                  <React.Fragment key={tagId}>
                    {idx > 0 && <span aria-hidden="true">·</span>}
                    <span className="inline-flex items-center gap-1 font-medium text-[#493D45] dark:text-[#FAF0EC]">
                      <span>{em?.emoji || '♡'}</span>
                      <span>{em?.label || tagId}</span>
                    </span>
                  </React.Fragment>
                );
              })}
            </div>
          )}

          {/* Chronological Thread Messages (Primary Message + Replies) */}
          <div className="space-y-4">
            {messages.map((msg, index) => {
              const isMine = msg.sender_id === currentUser.uid || msg.sender_email === currentUser.email;
              const isRoot = index === 0;

              return (
                <div
                  key={msg.id}
                  className={`rounded-2xl border p-5 sm:p-6 transition-colors ${
                    isMine
                      ? 'bg-[#FFFDF9] dark:bg-[#231B22] border-[#E99BB4]/50 dark:border-[#E99BB4]/30'
                      : 'bg-[#FFFFFF] dark:bg-[#1E171D] border-[#EFE4D7] dark:border-white/10'
                  }`}
                >
                  {/* Message Meta Header */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-[#F1E5D8] dark:border-white/8 text-xs">
                    <div className="flex items-center gap-2">
                      {!isRoot && (
                        <CornerDownRight className="w-3.5 h-3.5 text-[#D97E9C] dark:text-[#F2AEC4]" />
                      )}
                      <span className="font-semibold text-[#493D45] dark:text-[#FAF0EC]">
                        {isMine ? 'Kamu' : msg.sender_name || currentUser.partnerName}
                      </span>
                      <span className="text-[11px] text-[#7F7078] dark:text-[#B9A7B0]">
                        {isRoot ? '· Pesan Utama' : `· Balasan #${index}`}
                      </span>
                    </div>

                    <span className="text-[11px] text-[#7F7078] dark:text-[#B9A7B0] tabular-nums">
                      {formatDateTime(msg.created_at)}
                    </span>
                  </div>

                  {/* Stationery Message Body */}
                  <div className="letter-ruled">
                    <p className="font-handwriting text-[23px] sm:text-[26px] text-[#493D45] dark:text-[#FAF0EC] whitespace-pre-wrap select-text leading-[32px]">
                      {msg.content}
                    </p>
                  </div>

                  {/* Status Footer */}
                  <div className="mt-4 pt-2.5 border-t border-[#F1E5D8]/70 dark:border-white/8 flex items-center justify-between text-[11px] text-[#7F7078] dark:text-[#B9A7B0]">
                    <span>
                      {isMine ? `Untuk ${currentUser.partnerName}` : `Dari ${msg.sender_name || currentUser.partnerName}`}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 font-medium ${
                        msg.status === 'READ'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-[#4783A1] dark:text-[#9FD3EA]'
                      }`}
                    >
                      {msg.status === 'READ' ? (
                        <CheckCheck className="w-3.5 h-3.5" />
                      ) : (
                        <Check className="w-3.5 h-3.5" />
                      )}
                      <span>{formatStatusBadge(msg.status, msg.read_at)}</span>
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Async Reply Composer (Calm, Optional, Connected to Thread) */}
          <form
            onSubmit={handleSendReply}
            className="rounded-2xl bg-[#FFFDF9] dark:bg-[#1C161B] border border-[#EBDCD0] dark:border-white/12 p-4 sm:p-5 space-y-3"
          >
            <div className="flex items-center justify-between text-xs text-[#7F7078] dark:text-[#B9A7B0]">
              <span className="font-semibold text-[#493D45] dark:text-[#FAF0EC]">
                Tulis balasan di percakapan ini
              </span>
              <span>balas kapan pun kamu siap ♡</span>
            </div>

            {replyError && (
              <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">
                {replyError}
              </p>
            )}

            <textarea
              value={replyContent}
              onChange={(e) => setReplyContent(e.target.value)}
              disabled={isReplying}
              rows={3}
              placeholder={`tulis balasanmu untuk ${currentUser.partnerName}...`}
              aria-label="Tulis balasan percakapan"
              className="w-full bg-transparent resize-none outline-none font-handwriting text-2xl text-[#493D45] dark:text-[#FAF0EC] placeholder:text-[#7F7078]/50 dark:placeholder:text-[#B9A7B0]/45 leading-relaxed min-h-[96px]"
            />

            <div className="flex items-center justify-between gap-3 pt-2 border-t border-[#EFE5DA] dark:border-white/8">
              <span className="text-[11px] text-[#7F7078] dark:text-[#B9A7B0] tabular-nums">
                {replyContent.length} karakter
              </span>

              <motion.button
                type="submit"
                disabled={!replyContent.trim() || isReplying}
                whileTap={!replyContent.trim() || isReplying ? undefined : { scale: 0.97 }}
                transition={SPRING_TACTILE}
                className={`min-h-[42px] px-5 rounded-2xl text-xs font-semibold flex items-center gap-2 transition-colors ${
                  replyContent.trim() && !isReplying
                    ? 'bg-[#D97E9C] hover:bg-[#CC6F8E] text-white cursor-pointer'
                    : 'bg-[#F8DDE5]/65 dark:bg-white/8 text-[#7F7078]/65 dark:text-[#B9A7B0]/45 cursor-not-allowed'
                }`}
              >
                <Send className="w-3.5 h-3.5" />
                <span>{isReplying ? 'Mengirim balasan...' : 'Kirim Balasan ♡'}</span>
              </motion.button>
            </div>
          </form>

          {/* Reassurance */}
          <p className="text-center text-xs text-[#7F7078] dark:text-[#B9A7B0]">
            seluruh rangkaian pesan tersimpan permanen dan dapat dibuka kembali kapan saja.
          </p>
        </motion.div>
      )}
    </GlassOverlay>
  );
};
