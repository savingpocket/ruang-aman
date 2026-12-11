import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useOnlineStatus } from '../hooks/useOnlineStatus.js';
import { WifiOff } from 'lucide-react';
import { toastVariants } from '../lib/motion.js';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  return (
    <AnimatePresence>
      {!isOnline && (
        <motion.div
          key="offline-toast"
          variants={toastVariants}
          initial="initial"
          animate="animate"
          exit="exit"
          role="status"
          aria-live="polite"
          className="fixed top-4 left-1/2 -translate-x-1/2 z-40 flex items-center gap-2.5 rounded-full glass-nav bg-[#FFF0B8]/92 dark:bg-[#3A2E1A]/90 border border-[#E8D999] dark:border-[#FFF0B8]/25 px-4 py-2 text-xs font-medium text-[#493D45] dark:text-[#FAF0EC] whitespace-nowrap max-w-[calc(100vw-24px)]"
        >
          <WifiOff className="w-3.5 h-3.5 text-[#D97E9C] shrink-0" />
          <span className="truncate">koneksi terputus — tulisanmu tetap aman di memori ♡</span>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
