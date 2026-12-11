import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Check, CheckCheck, Lock } from 'lucide-react';
import { EMOTIONS } from './EmotionSelector.js';
import { listItemVariants } from '../lib/motion.js';

interface MessageStatusItem {
  id: string;
  createdAt: string;
  readAt: string | null;
  emotionTags: string[];
  deliveryStatus: 'delivered' | 'read';
}

interface SenderStatusProps {
  refreshTrigger: number;
  /** 'compact' for subtle inline receipt under composer; 'panel' for desktop side panel or mobile Status tab */
  variant?: 'compact' | 'panel';
}

export const SenderStatus: React.FC<SenderStatusProps> = ({
  refreshTrigger,
  variant = 'compact',
}) => {
  const [statuses, setStatuses] = useState<MessageStatusItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  useEffect(() => {
    let isMounted = true;

    async function fetchStatus() {
      try {
        const response = await fetch('/api/messages/status', {
          headers: {
            Authorization: 'Bearer sender-token',
          },
        });
        if (!response.ok) return;
        const data = await response.json();
        if (isMounted) {
          setStatuses(data.statuses || []);
        }
      } catch {
        // Silent fail on background poll
      } finally {
        if (isMounted) setIsLoading(false);
      }
    }

    fetchStatus();
    const interval = setInterval(fetchStatus, 10000);
    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, [refreshTrigger]);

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

  if (variant === 'compact') {
    if (isLoading || statuses.length === 0) return null;
    const latest = statuses[0];
    const isLatestRead = latest.deliveryStatus === 'read';

    return (
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
        className="mt-5 rounded-2xl glass-surface bg-white/75 dark:bg-[#251E24]/75 px-4 py-3.5 flex items-center gap-3 text-xs"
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
            <span>{isLatestRead ? 'alika sudah membacanya ♡' : 'pesanmu sudah sampai ♡'}</span>
            <span className="inline-flex items-center gap-0.5 ml-0.5">
              {latest.emotionTags.map((tag) => (
                <span key={tag} className="text-sm">
                  {getEmoji(tag)}
                </span>
              ))}
            </span>
          </div>
          <p className="text-[11px] text-[#7F7078] dark:text-[#B9A7B0] tabular-nums mt-0.5">
            {isLatestRead
              ? `dibaca · ${latest.readAt ? formatTime(latest.readAt) : ''}`
              : `terkirim · ${formatTime(latest.createdAt)}`}
          </p>
        </div>
      </motion.div>
    );
  }

  // Panel view (Desktop Right Spatial Panel & Mobile "Tanda Terima" Tab)
  return (
    <div className="rounded-[26px] glass-surface bg-white/80 dark:bg-[#251E24]/82 p-5 sm:p-6">
      <div className="flex items-center justify-between gap-2 pb-3.5 mb-4 border-b border-[#EBDCD0]/75 dark:border-white/10">
        <div>
          <h3 className="font-handwriting text-2xl font-bold text-[#493D45] dark:text-[#FAF0EC] leading-none">
            tanda terima surat
          </h3>
          <p className="text-[11px] text-[#7F7078] dark:text-[#B9A7B0] mt-1">
            metadata pengiriman saja · isi surat tidak pernah tersimpan di sini
          </p>
        </div>
      </div>

      {isLoading ? (
        <div className="space-y-3 animate-pulse py-2">
          <div className="h-12 rounded-xl bg-[#EBDCD0]/50 dark:bg-white/8" />
          <div className="h-12 rounded-xl bg-[#EBDCD0]/40 dark:bg-white/5" />
        </div>
      ) : statuses.length === 0 ? (
        <div className="py-8 text-center space-y-2">
          <p className="font-handwriting text-2xl text-[#493D45] dark:text-[#FAF0EC]">
            belum ada surat terkirim
          </p>
          <p className="text-xs text-[#7F7078] dark:text-[#B9A7B0] max-w-xs mx-auto leading-relaxed">
            setelah kamu mengirim surat, tanda terima pengiriman dan status baca dari Alika akan muncul di sini.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-[#EBDCD0]/65 dark:divide-white/8">
          {statuses.map((item, idx) => {
            const isRead = Boolean(item.readAt);
            return (
              <motion.div
                key={item.id}
                custom={idx}
                variants={listItemVariants}
                initial="initial"
                animate="animate"
                className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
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
                    <div className="text-xs font-medium text-[#493D45] dark:text-[#FAF0EC] flex items-center gap-1.5">
                      <span>{isRead ? 'alika sudah membacanya ♡' : 'pesanmu sudah sampai ♡'}</span>
                    </div>
                    <div className="text-[11px] text-[#7F7078] dark:text-[#B9A7B0] flex items-center gap-1.5 mt-0.5 tabular-nums">
                      <span>{formatDate(item.createdAt)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatTime(item.createdAt)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex gap-0.5">
                        {item.emotionTags.map((tag) => (
                          <span key={tag}>{getEmoji(tag)}</span>
                        ))}
                      </span>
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
                  {isRead ? 'Dibaca' : 'Terkirim'}
                </span>
              </motion.div>
            );
          })}
        </div>
      )}

      {/* Privacy assurance footer */}
      <div className="mt-5 pt-3.5 border-t border-[#EBDCD0]/70 dark:border-white/10 flex items-start gap-2 text-[11px] text-[#7F7078] dark:text-[#B9A7B0] leading-relaxed">
        <Lock className="w-3.5 h-3.5 text-[#D97E9C] dark:text-[#F2AEC4] shrink-0 mt-0.5" />
        <span>
          Sesuai prinsip satu arah Ruang Alika, isi surat tidak pernah dapat dibuka kembali dari akun pengirim.
        </span>
      </div>
    </div>
  );
};
