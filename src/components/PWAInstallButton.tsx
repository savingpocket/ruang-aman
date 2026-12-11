import React, { useState } from 'react';
import { motion } from 'motion/react';
import { usePWAInstall } from '../hooks/usePWAInstall.js';
import { Download, Smartphone, X } from 'lucide-react';
import { GlassOverlay } from './GlassOverlay.js';
import { SPRING_TACTILE } from '../lib/motion.js';

interface PWAInstallButtonProps {
  fullWidth?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ fullWidth = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  return (
    <>
      {isInstallable && (
        <motion.button
          type="button"
          whileTap={{ scale: 0.95 }}
          transition={SPRING_TACTILE}
          onClick={install}
          title="Pasang aplikasi Ruang Alika di perangkat"
          className={`${
            fullWidth ? 'w-full justify-center py-2.5' : 'px-3.5 py-2'
          } min-h-[40px] flex items-center gap-1.5 text-xs font-semibold text-[#493D45] dark:text-[#FAF0EC] bg-[#F8DDE5]/85 dark:bg-[#E99BB4]/20 hover:bg-[#F3CAD6] dark:hover:bg-[#E99BB4]/30 border border-[#E99BB4]/50 rounded-full transition-colors cursor-pointer whitespace-nowrap`}
        >
          <Download className="w-3.5 h-3.5 text-[#D97E9C] dark:text-[#F2AEC4]" />
          <span>Pasang App</span>
        </motion.button>
      )}

      {isIOS && !isInstallable && (
        <motion.button
          type="button"
          whileTap={{ scale: 0.95 }}
          transition={SPRING_TACTILE}
          onClick={() => setShowIOSGuide(true)}
          title="Petunjuk pasang di iPhone"
          className={`${
            fullWidth ? 'w-full justify-center py-2.5' : 'px-3.5 py-2'
          } min-h-[40px] flex items-center gap-1.5 text-xs font-semibold text-[#493D45] dark:text-[#FAF0EC] bg-[#DFF2FA]/85 dark:bg-[#A2D3EA]/20 hover:bg-[#CDE9F7] dark:hover:bg-[#A2D3EA]/30 border border-[#A8D3E6]/60 dark:border-[#A2D3EA]/30 rounded-full transition-colors cursor-pointer whitespace-nowrap`}
        >
          <Smartphone className="w-3.5 h-3.5" />
          <span>Pasang iOS</span>
        </motion.button>
      )}

      <GlassOverlay
        isOpen={showIOSGuide}
        onClose={() => setShowIOSGuide(false)}
        ariaLabel="Petunjuk pemasangan di iPhone"
        maxWidthClass="max-w-sm"
      >
        <div className="relative">
          <button
            type="button"
            onClick={() => setShowIOSGuide(false)}
            aria-label="Tutup panduan"
            className="absolute top-0 right-0 w-9 h-9 rounded-full flex items-center justify-center hover:bg-[#F8DDE5]/60 dark:hover:bg-white/10 text-[#7F7078] dark:text-[#B9A7B0] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="text-center mb-4 pt-1">
            <h3 className="font-handwriting text-3xl font-bold text-[#493D45] dark:text-[#FAF0EC]">
              pasang ruang alika di iphone
            </h3>
            <p className="text-xs text-[#7F7078] dark:text-[#B9A7B0] mt-1">
              tambahkan ke layar utama agar terasa seperti aplikasi asli
            </p>
          </div>

          <ol className="space-y-3 text-xs text-[#493D45] dark:text-[#FAF0EC] divide-y divide-[#EBDCD0]/60 dark:divide-white/10">
            <li className="flex items-start gap-3 pt-1">
              <span className="w-6 h-6 rounded-full bg-[#F8DDE5] dark:bg-[#E99BB4]/25 text-[#493D45] dark:text-[#FAF0EC] font-semibold flex items-center justify-center text-[11px] shrink-0">
                1
              </span>
              <p className="leading-relaxed">
                Buka <strong>Safari</strong>, lalu ketuk tombol <strong>Share</strong> (ikon kotak dengan panah ke atas) di bagian bawah layar.
              </p>
            </li>
            <li className="flex items-start gap-3 pt-3">
              <span className="w-6 h-6 rounded-full bg-[#DFF2FA] dark:bg-[#A2D3EA]/20 text-[#493D45] dark:text-[#FAF0EC] font-semibold flex items-center justify-center text-[11px] shrink-0">
                2
              </span>
              <p className="leading-relaxed">
                Gulir ke bawah dan pilih <strong>&ldquo;Add to Home Screen&rdquo;</strong>.
              </p>
            </li>
            <li className="flex items-start gap-3 pt-3">
              <span className="w-6 h-6 rounded-full bg-[#FFF0B8] dark:bg-[#FFF0B8]/20 text-[#493D45] dark:text-[#FAF0EC] font-semibold flex items-center justify-center text-[11px] shrink-0">
                3
              </span>
              <p className="leading-relaxed">
                Ketuk <strong>Add</strong> di pojok kanan atas. Ruang Alika siap dibuka kapan saja ♡
              </p>
            </li>
          </ol>

          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            onClick={() => setShowIOSGuide(false)}
            className="mt-6 w-full min-h-[44px] rounded-2xl bg-[#D97E9C] hover:bg-[#CC6F8E] text-white text-sm font-semibold transition-colors cursor-pointer"
          >
            mengerti ♡
          </motion.button>
        </div>
      </GlassOverlay>
    </>
  );
};
