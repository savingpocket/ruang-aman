import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { ArrowLeft, Heart, ShieldCheck } from 'lucide-react';
import { EMOTIONS } from './EmotionSelector.js';
import { GlassOverlay } from './GlassOverlay.js';
import { SPRING_BOUNCE, SPRING_TACTILE } from '../lib/motion.js';

interface LetterDetail {
  id: string;
  createdAt: string;
  readAt: string;
  emotionTags: string[];
  content: string;
}

interface LetterReaderModalProps {
  messageId: string | null;
  onClose: () => void;
}

export const LetterReaderModal: React.FC<LetterReaderModalProps> = ({ messageId, onClose }) => {
  const [letter, setLetter] = useState<LetterDetail | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!messageId) {
      setLetter(null);
      setError(null);
      return;
    }

    let isMounted = true;

    async function loadLetter() {
      try {
        setIsLoading(true);
        setError(null);
        const res = await fetch(`/api/messages/${messageId}/read`, {
          headers: {
            Authorization: 'Bearer alika-token',
          },
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Gagal membuka surat.');
        }
        if (isMounted) {
          setLetter(data.letter);
        }
      } catch (err: any) {
        if (isMounted) setError(err.message);
      } finally {
        if (isMounted) setIsLoading(false);
      }
    }

    loadLetter();

    return () => {
      isMounted = false;
    };
  }, [messageId]);

  const getEmotion = (tagId: string) => EMOTIONS.find((e) => e.id === tagId);

  const formatDateTime = (isoString: string) => {
    try {
      const d = new Date(isoString);
      return (
        d.toLocaleDateString('id-ID', {
          weekday: 'long',
          day: 'numeric',
          month: 'long',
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

  return (
    <GlassOverlay
      isOpen={Boolean(messageId)}
      onClose={onClose}
      ariaLabel="Membaca surat untuk Alika"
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
          <span>kembali ke kotak surat</span>
        </motion.button>

        <span className="text-xs text-[#7F7078] dark:text-[#B9A7B0] flex items-center gap-1.5 whitespace-nowrap">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
          <span>AES-256-GCM</span>
        </span>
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

      {/* Decrypted Letter View */}
      {letter && !isLoading && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
          className="space-y-6"
        >
          {/* Letter Header */}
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
              sepucuk surat untukmu ♡
            </h2>
            <p className="text-xs text-[#7F7078] dark:text-[#B9A7B0] mt-1 tabular-nums">
              {formatDateTime(letter.createdAt)}
            </p>
          </div>

          {/* Emotion Metadata (clean inline expression strip) */}
          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 text-xs text-[#7F7078] dark:text-[#B9A7B0] py-2 border-y border-[#EBDCD0]/60 dark:border-white/10">
            <span>perasaan:</span>
            {letter.emotionTags.map((tagId, idx) => {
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

          {/* Stationery Paper Body */}
          <div className="rounded-2xl bg-[#FFFFFF] dark:bg-[#1E171D] border border-[#EFE4D7] dark:border-white/10 p-5 sm:p-7">
            <div className="letter-ruled">
              <p className="font-handwriting text-[25px] sm:text-[28px] text-[#493D45] dark:text-[#FAF0EC] whitespace-pre-wrap select-text leading-[32px]">
                {letter.content}
              </p>
            </div>

            <div className="mt-7 pt-3.5 border-t border-[#F1E5D8] dark:border-white/10 text-right">
              <span className="font-handwriting text-2xl text-[#D97E9C] dark:text-[#F2AEC4] font-bold">
                dengan sepenuh hati ♡
              </span>
            </div>
          </div>

          {/* Reassurance & Close */}
          <div className="text-center space-y-3 pt-1">
            <p className="text-xs text-[#7F7078] dark:text-[#B9A7B0]">
              surat ini tetap tersimpan di kotak suratmu dan dapat dibuka kembali kapan saja.
            </p>
            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              transition={SPRING_TACTILE}
              onClick={onClose}
              className="w-full sm:w-auto min-h-[44px] px-7 rounded-2xl bg-[#D97E9C] hover:bg-[#CC6F8E] text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              tutup surat ♡
            </motion.button>
          </div>
        </motion.div>
      )}
    </GlassOverlay>
  );
};
