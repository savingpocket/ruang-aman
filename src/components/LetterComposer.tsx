import React, { useState, useRef, useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { EmotionSelector } from './EmotionSelector.js';
import { GlassOverlay } from './GlassOverlay.js';
import { Send, Heart, AlertCircle, X, CheckCircle2 } from 'lucide-react';
import {
  createConversationWithMessage,
  type AppUser,
} from '../lib/conversationService.js';
import { naturalBounceVariants, SPRING_BOUNCE, SPRING_TACTILE, toastVariants } from '../lib/motion.js';

interface LetterComposerProps {
  currentUser: AppUser;
  onMessageSent: (conversationId?: string) => void;
  isDark?: boolean;
}

export const LetterComposer: React.FC<LetterComposerProps> = ({
  currentUser,
  onMessageSent,
  isDark = false,
}) => {
  const [subject, setSubject] = useState<string>('');
  const [selectedEmotions, setSelectedEmotions] = useState<string[]>([]);
  const [content, setContent] = useState<string>('');
  const [isConfirming, setIsConfirming] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);

  // Per-draft stable idempotency key kept strictly in memory
  const clientRequestIdRef = useRef<string>(generateUUID());
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  function generateUUID(): string {
    return 'req_' + Math.random().toString(36).substring(2, 11) + '_' + Date.now().toString(36);
  }

  // Natural textarea resizing within comfortable bounds
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = `${Math.min(460, Math.max(176, textareaRef.current.scrollHeight))}px`;
    }
  }, [content]);

  const canSubmit = content.trim().length > 0 && selectedEmotions.length > 0 && !isSubmitting;

  const handleOpenConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    setErrorMessage(null);
    setIsConfirming(true);
  };

  const handleConfirmSend = async () => {
    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const result = await createConversationWithMessage({
        user: currentUser,
        content: content.trim(),
        emotionTags: selectedEmotions,
        subject: subject.trim(),
        clientRequestId: clientRequestIdRef.current,
      });

      // Clear draft ONLY after permanent Firestore persistence is confirmed
      setSubject('');
      setContent('');
      setSelectedEmotions([]);
      clientRequestIdRef.current = generateUUID();
      setIsConfirming(false);

      setSuccessNotice('suratmu sudah terkirim ♡');
      setTimeout(() => {
        setSuccessNotice(null);
      }, 5000);

      onMessageSent(result.conversationId);
    } catch (err: unknown) {
      // Preserve draft in memory so the user can retry without losing their letter
      const msg =
        err instanceof Error
          ? err.message
          : 'Koneksi terputus. Suratmu tetap aman di sini, silakan coba lagi.';
      setErrorMessage(msg);
      setIsConfirming(false);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="w-full">
      {/* Floating Spring Success Toast (Top Edge — never collides with mobile bottom navbar) */}
      <AnimatePresence>
        {successNotice && (
          <motion.div
            key="letter-success-toast"
            variants={toastVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            role="status"
            aria-live="polite"
            className="fixed top-4 left-1/2 -translate-x-1/2 z-40 w-[calc(100vw-28px)] max-w-md rounded-2xl glass-surface bg-[#E1F1E5]/94 dark:bg-[#1E3125]/92 border border-[#AFD6B7] dark:border-emerald-500/30 px-4 py-3.5 flex items-center justify-between gap-3"
          >
            <div className="flex items-center gap-3 min-w-0">
              <CheckCircle2 className="w-5 h-5 text-emerald-700 dark:text-emerald-300 shrink-0" />
              <div className="min-w-0">
                <p className="font-handwriting text-2xl font-bold text-[#274631] dark:text-emerald-100 leading-none">
                  {successNotice}
                </p>
                <p className="text-[11px] text-[#34593E] dark:text-emerald-200/80 mt-0.5 truncate">
                  tersimpan permanen di ruang percakapan kalian
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSuccessNotice(null)}
              aria-label="Tutup notifikasi"
              className="w-8 h-8 rounded-full flex items-center justify-center text-[#34593E] dark:text-emerald-200 hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Network / submission error banner (draft preserved in memory) */}
      <AnimatePresence>
        {errorMessage && (
          <motion.div
            key="composer-error"
            variants={naturalBounceVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            role="alert"
            className="mb-4 p-4 rounded-2xl bg-[#FFF0B8]/90 dark:bg-amber-950/50 border border-[#E6D080] dark:border-amber-700/40 text-[#5C4D1D] dark:text-amber-200 flex items-start gap-3"
          >
            <AlertCircle className="w-5 h-5 shrink-0 text-[#C99A2C] dark:text-amber-400 mt-0.5" />
            <div className="flex-1 text-xs leading-relaxed">
              <p className="font-semibold text-sm">Belum terkirim</p>
              <p className="mt-0.5">{errorMessage}</p>
              <p className="mt-1 opacity-80">
                Tulisanmu masih aman di kertas ini. Periksa koneksi lalu coba kirim lagi.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setErrorMessage(null)}
              aria-label="Tutup pesan kesalahan"
              className="w-7 h-7 rounded-full flex items-center justify-center hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Single-Elevation Stationery Paper Card */}
      <form
        onSubmit={handleOpenConfirm}
        className="rounded-[28px] paper-card p-5 sm:p-7 space-y-6"
      >
        {/* 1. Emotional Expression Selector */}
        <EmotionSelector
          selectedEmotions={selectedEmotions}
          onChange={setSelectedEmotions}
          disabled={isSubmitting}
          isDark={isDark}
        />

        {/* Hairline Separator */}
        <div className="flex items-center gap-3">
          <div className="h-px flex-1 bg-[#EBDCD0]/80 dark:bg-white/10" />
          <span className="font-handwriting text-lg text-[#D97E9C] dark:text-[#F2AEC4] select-none">
            isi hatimu ♡
          </span>
          <div className="h-px flex-1 bg-[#EBDCD0]/80 dark:bg-white/10" />
        </div>

        {/* 2. Stationery Letter Writing Area (separated cleanly by soft surface tint) */}
        <div className="rounded-2xl bg-[#FFFDF9] dark:bg-[#1C161B] p-4 sm:p-5 transition-colors space-y-3">
          <input
            type="text"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            disabled={isSubmitting}
            maxLength={120}
            placeholder="judul surat (opsional)..."
            aria-label="Judul surat opsional"
            className="w-full bg-transparent outline-none text-sm font-medium text-[#493D45] dark:text-[#FAF0EC] placeholder:text-[#7F7078]/50 dark:placeholder:text-[#B9A7B0]/45 pb-2.5 border-b border-[#EFE5DA] dark:border-white/8"
          />

          <textarea
            ref={textareaRef}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            disabled={isSubmitting}
            placeholder="tulis aja semuanya di sini..."
            aria-label={`Tulis pesan untuk ${currentUser.partnerName}`}
            rows={5}
            className="w-full bg-transparent resize-none outline-none font-handwriting text-2xl sm:text-[27px] text-[#493D45] dark:text-[#FAF0EC] placeholder:text-[#7F7078]/50 dark:placeholder:text-[#B9A7B0]/45 leading-relaxed min-h-[176px]"
          />

          <div className="mt-3 pt-3 border-t border-[#EFE5DA] dark:border-white/8 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs text-[#7F7078] dark:text-[#B9A7B0]">
            <span>nggak harus sempurna. cukup jujur sama apa yang kamu rasain.</span>
            <span className="tabular-nums text-[11px] opacity-80 sm:text-right whitespace-nowrap">
              {content.length} karakter
            </span>
          </div>
        </div>

        {/* 3. Primary Send Action */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-1">
          <p className="text-xs text-[#7F7078] dark:text-[#B9A7B0] order-2 sm:order-1 text-center sm:text-left">
            privat & tersimpan permanen · dapat dibalas kapan saja
          </p>

          <motion.button
            type="submit"
            disabled={!canSubmit}
            whileHover={canSubmit ? { scale: 1.015 } : undefined}
            whileTap={canSubmit ? { scale: 0.97 } : undefined}
            transition={SPRING_TACTILE}
            className={`w-full sm:w-auto min-h-[48px] order-1 sm:order-2 px-7 py-3 rounded-2xl font-semibold text-sm flex items-center justify-center gap-2.5 transition-colors touch-manipulation whitespace-nowrap ${
              canSubmit
                ? 'bg-[#D97E9C] hover:bg-[#CC6F8E] text-white shadow-md cursor-pointer'
                : 'bg-[#F8DDE5]/65 dark:bg-white/8 text-[#7F7078]/65 dark:text-[#B9A7B0]/45 cursor-not-allowed'
            }`}
          >
            <Send className="w-4 h-4" />
            <span>kirim ke {currentUser.partnerName.toLowerCase()}</span>
          </motion.button>
        </div>
      </form>

      {/* Critical Confirmation Glass Overlay */}
      <GlassOverlay
        isOpen={isConfirming}
        onClose={() => {
          if (!isSubmitting) setIsConfirming(false);
        }}
        dismissible={false}
        sheetOnMobile={true}
        maxWidthClass="max-w-sm"
        ariaLabel="Konfirmasi pengiriman surat"
      >
        <div className="text-center py-1">
          <motion.div
            initial={{ scale: 0.85, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={SPRING_BOUNCE}
            className="w-14 h-14 mx-auto rounded-full bg-[#F8DDE5] dark:bg-[#E99BB4]/20 border border-[#E99BB4]/60 flex items-center justify-center text-[#D97E9C] dark:text-[#F2AEC4] mb-3.5"
          >
            <Heart className="w-7 h-7 fill-current" />
          </motion.div>

          <h3 className="font-handwriting text-3xl font-bold text-[#493D45] dark:text-[#FAF0EC] mb-2">
            yakin mau kirim surat ini?
          </h3>

          <p className="text-xs sm:text-sm text-[#7F7078] dark:text-[#B9A7B0] leading-relaxed mb-6">
            surat ini akan tersimpan permanen di percakapan kalian dan bisa dibaca serta dibalas oleh {currentUser.partnerName} kapan saja.
          </p>

          <div className="flex flex-col gap-2.5">
            <motion.button
              type="button"
              disabled={isSubmitting}
              whileTap={isSubmitting ? undefined : { scale: 0.97 }}
              transition={SPRING_TACTILE}
              onClick={handleConfirmSend}
              className="w-full min-h-[48px] rounded-2xl bg-[#D97E9C] hover:bg-[#CC6F8E] text-white font-semibold text-sm transition-colors shadow-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-65"
            >
              {isSubmitting ? <span>menyimpan & mengirim...</span> : <span>kirim sekarang ♡</span>}
            </motion.button>

            <motion.button
              type="button"
              disabled={isSubmitting}
              whileTap={isSubmitting ? undefined : { scale: 0.97 }}
              transition={SPRING_TACTILE}
              onClick={() => setIsConfirming(false)}
              className="w-full min-h-[44px] rounded-2xl bg-transparent hover:bg-[#F8DDE5]/50 dark:hover:bg-white/8 text-[#7F7078] dark:text-[#B9A7B0] text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
            >
              masih mau edit
            </motion.button>
          </div>
        </div>
      </GlassOverlay>
    </div>
  );
};
