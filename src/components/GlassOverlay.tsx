import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, type PanInfo } from 'motion/react';
import {
  bottomSheetVariants,
  glassBackdropVariants,
  glassModalVariants,
  SPRING_SHEET,
} from '../lib/motion.js';

interface GlassOverlayProps {
  isOpen: boolean;
  onClose: () => void;
  /** Disable outside-click / drag-to-dismiss for critical confirmation dialogs */
  dismissible?: boolean;
  /** Prefer pan-to-dismiss bottom sheet on mobile viewports (< 768px) */
  sheetOnMobile?: boolean;
  maxWidthClass?: string;
  ariaLabel: string;
  children: React.ReactNode;
}

export const GlassOverlay: React.FC<GlassOverlayProps> = ({
  isOpen,
  onClose,
  dismissible = true,
  sheetOnMobile = true,
  maxWidthClass = 'max-w-lg',
  ariaLabel,
  children,
}) => {
  const [isMobile, setIsMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const media = window.matchMedia('(max-width: 767px)');
    const update = () => setIsMobile(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  // Scroll lock, Escape key handling, and focus restoration
  useEffect(() => {
    if (!isOpen) return;

    previousFocusRef.current = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    // Move focus into dialog container for keyboard navigation
    requestAnimationFrame(() => {
      dialogRef.current?.focus();
    });

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && dismissible) {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
      previousFocusRef.current?.focus?.();
    };
  }, [isOpen, dismissible, onClose]);

  const useSheet = sheetOnMobile && isMobile;

  const handleDragEnd = (_: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (!dismissible) return;
    if (info.offset.y > 110 || info.velocity.y > 500) {
      onClose();
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className={`fixed inset-0 z-50 flex ${
            useSheet ? 'items-end justify-center' : 'items-center justify-center p-4 sm:p-6'
          }`}
          role="dialog"
          aria-modal="true"
          aria-label={ariaLabel}
        >
          {/* Blurred & Dimmed Translucent Backdrop */}
          <motion.div
            key="glass-backdrop"
            variants={glassBackdropVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            onClick={dismissible ? onClose : undefined}
            className="fixed inset-0 bg-[#1B1218]/40 dark:bg-black/62 backdrop-blur-md"
          />

          {/* Overlay Surface */}
          {useSheet ? (
            <motion.div
              key="spring-bottom-sheet"
              ref={dialogRef}
              tabIndex={-1}
              variants={bottomSheetVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              drag={dismissible ? 'y' : false}
              dragConstraints={{ top: 0, bottom: 0 }}
              dragElastic={{ top: 0.06, bottom: 0.45 }}
              onDragEnd={handleDragEnd}
              transition={SPRING_SHEET}
              className="relative z-10 w-full max-h-[90dvh] flex flex-col rounded-t-[28px] glass-surface bg-[#FFFDF9]/95 dark:bg-[#231B22]/94 border-t border-x border-white/75 dark:border-white/12 shadow-2xl outline-none overflow-hidden pb-[env(safe-area-inset-bottom,0px)]"
            >
              {/* Tactile Top Drag Handle Pill */}
              {dismissible && (
                <div className="pt-3 pb-2 flex justify-center cursor-grab active:cursor-grabbing shrink-0 touch-none">
                  <div className="w-11 h-1.5 rounded-full bg-[#493D45]/20 dark:bg-white/25" />
                </div>
              )}
              <div className="overflow-y-auto overscroll-contain px-5 pb-6 pt-1">
                {children}
              </div>
            </motion.div>
          ) : (
            <motion.div
              key="glass-modal-surface"
              ref={dialogRef}
              tabIndex={-1}
              variants={glassModalVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              className={`relative z-10 w-full ${maxWidthClass} max-h-[88dvh] overflow-y-auto overscroll-contain rounded-[28px] glass-surface bg-[#FFFDF9]/94 dark:bg-[#241C23]/92 border border-white/80 dark:border-white/14 p-6 sm:p-7 shadow-2xl outline-none`}
            >
              {children}
            </motion.div>
          )}
        </div>
      )}
    </AnimatePresence>
  );
};
