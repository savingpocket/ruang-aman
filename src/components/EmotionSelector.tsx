import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check } from 'lucide-react';
import { naturalBounceVariants, SPRING_TACTILE } from '../lib/motion.js';

export interface EmotionOption {
  id: string;
  label: string;
  emoji: string;
  pastelBg: string;
  darkBg: string;
  borderColor: string;
  darkBorder: string;
}

export const EMOTIONS: EmotionOption[] = [
  {
    id: 'sedih',
    label: 'Sedih',
    emoji: '😔',
    pastelBg: '#DFF2FA',
    darkBg: 'rgba(162, 211, 234, 0.22)',
    borderColor: '#A2D3EA',
    darkBorder: 'rgba(162, 211, 234, 0.45)',
  },
  {
    id: 'kecewa',
    label: 'Kecewa',
    emoji: '😞',
    pastelBg: '#E9E5F2',
    darkBg: 'rgba(195, 185, 223, 0.22)',
    borderColor: '#C3B9DF',
    darkBorder: 'rgba(195, 185, 223, 0.45)',
  },
  {
    id: 'marah',
    label: 'Marah',
    emoji: '😡',
    pastelBg: '#FCE1E4',
    darkBg: 'rgba(245, 176, 183, 0.22)',
    borderColor: '#F5B0B7',
    darkBorder: 'rgba(245, 176, 183, 0.45)',
  },
  {
    id: 'nangis',
    label: 'Nangis',
    emoji: '😭',
    pastelBg: '#E1EDF7',
    darkBg: 'rgba(181, 211, 236, 0.22)',
    borderColor: '#B5D3EC',
    darkBorder: 'rgba(181, 211, 236, 0.45)',
  },
  {
    id: 'sakit_hati',
    label: 'Sakit hati',
    emoji: '💔',
    pastelBg: '#F8DDE5',
    darkBg: 'rgba(233, 155, 180, 0.24)',
    borderColor: '#E99BB4',
    darkBorder: 'rgba(233, 155, 180, 0.5)',
  },
  {
    id: 'kangen',
    label: 'Kangen',
    emoji: '🥺',
    pastelBg: '#FFF0B8',
    darkBg: 'rgba(255, 240, 184, 0.2)',
    borderColor: '#E6D080',
    darkBorder: 'rgba(255, 240, 184, 0.42)',
  },
  {
    id: 'cemas',
    label: 'Cemas',
    emoji: '🫤',
    pastelBg: '#F3E8DC',
    darkBg: 'rgba(217, 194, 170, 0.2)',
    borderColor: '#D9C2AA',
    darkBorder: 'rgba(217, 194, 170, 0.42)',
  },
  {
    id: 'bahagia',
    label: 'Bahagia',
    emoji: '🥰',
    pastelBg: '#E1F1E5',
    darkBg: 'rgba(175, 214, 183, 0.22)',
    borderColor: '#AFD6B7',
    darkBorder: 'rgba(175, 214, 183, 0.45)',
  },
];

interface EmotionSelectorProps {
  selectedEmotions: string[];
  onChange: (emotions: string[]) => void;
  disabled?: boolean;
  isDark?: boolean;
}

export const EmotionSelector: React.FC<EmotionSelectorProps> = ({
  selectedEmotions,
  onChange,
  disabled = false,
  isDark = false,
}) => {
  const toggleEmotion = (id: string) => {
    if (disabled) return;
    if (selectedEmotions.includes(id)) {
      onChange(selectedEmotions.filter((item) => item !== id));
    } else {
      onChange([...selectedEmotions, id]);
    }
  };

  return (
    <div className="w-full">
      <div className="flex items-center justify-between gap-2 mb-2.5 px-0.5">
        <div className="flex items-center gap-2 text-xs text-[#7F7078] dark:text-[#B9A7B0]">
          <span className="font-medium text-[#493D45] dark:text-[#FAF0EC]">perasaanmu saat ini</span>
          {selectedEmotions.length > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-semibold text-[#D97E9C] dark:text-[#F2AEC4] tabular-nums">
                {selectedEmotions.length} dipilih
              </span>
            </>
          )}
        </div>
        <span className="text-[11px] text-[#7F7078] dark:text-[#B9A7B0] whitespace-nowrap">
          bisa lebih dari satu
        </span>
      </div>

      {/* Compact tactile responsive grid: 4x2 on mobile/tablet, 8 across on wide desktop */}
      <div className="grid grid-cols-4 xl:grid-cols-8 gap-2">
        {EMOTIONS.map((emotion) => {
          const isSelected = selectedEmotions.includes(emotion.id);
          const bg = isSelected ? (isDark ? emotion.darkBg : emotion.pastelBg) : undefined;
          const border = isSelected ? (isDark ? emotion.darkBorder : emotion.borderColor) : undefined;

          return (
            <motion.button
              key={emotion.id}
              type="button"
              disabled={disabled}
              aria-pressed={isSelected}
              whileHover={disabled ? undefined : { y: -1.5 }}
              whileTap={disabled ? undefined : { scale: 0.94 }}
              transition={SPRING_TACTILE}
              onClick={() => toggleEmotion(emotion.id)}
              style={{
                backgroundColor: bg,
                borderColor: border,
              }}
              className={`group relative min-h-[62px] flex flex-col items-center justify-center px-1.5 py-2 rounded-2xl border transition-colors select-none touch-manipulation ${
                isSelected
                  ? 'shadow-xs'
                  : 'bg-[#FFFDF9] dark:bg-white/[0.04] border-[#EFE5DA] dark:border-white/10 hover:border-[#E99BB4]/60 dark:hover:border-[#E99BB4]/40'
              } ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
            >
              <span className="text-xl sm:text-2xl leading-none transition-transform duration-150 group-hover:scale-110">
                {emotion.emoji}
              </span>
              <span
                className={`mt-1.5 text-[11px] tracking-tight truncate w-full text-center ${
                  isSelected
                    ? 'font-semibold text-[#493D45] dark:text-[#FAF0EC]'
                    : 'font-normal text-[#7F7078] dark:text-[#B9A7B0]'
                }`}
              >
                {emotion.label}
              </span>

              <AnimatePresence>
                {isSelected && (
                  <motion.span
                    key={`${emotion.id}-check`}
                    variants={naturalBounceVariants}
                    initial="initial"
                    animate="animate"
                    exit="exit"
                    className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-[#493D45] dark:bg-[#E99BB4] text-white dark:text-[#1A1419] flex items-center justify-center shadow-xs"
                    aria-hidden="true"
                  >
                    <Check className="w-2.5 h-2.5 stroke-[3]" />
                  </motion.span>
                )}
              </AnimatePresence>
            </motion.button>
          );
        })}
      </div>
    </div>
  );
};
