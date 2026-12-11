import type { Transition, Variants } from 'motion/react';

/**
 * Natural Motion & Spatial Interaction Engine
 * Shared physics & easing curves for consistent Apple-like spring motion (40/100 intensity).
 */
export const EASE_STANDARD: [number, number, number, number] = [0.2, 0.8, 0.2, 1];
export const EASE_ENTER: [number, number, number, number] = [0.16, 1, 0.3, 1];
export const EASE_EXIT: [number, number, number, number] = [0.4, 0, 1, 1];

export const SPRING_GENTLE: Transition = {
  type: 'spring',
  stiffness: 340,
  damping: 30,
  mass: 0.9,
};

export const SPRING_BOUNCE: Transition = {
  type: 'spring',
  stiffness: 420,
  damping: 26,
  mass: 0.85,
};

export const SPRING_TACTILE: Transition = {
  type: 'spring',
  stiffness: 500,
  damping: 32,
  mass: 0.75,
};

export const SPRING_SHEET: Transition = {
  type: 'spring',
  stiffness: 340,
  damping: 34,
  mass: 0.95,
};

/**
 * Natural Bounce Variant (small popups, icons, success badges, tooltips, floating triggers)
 */
export const naturalBounceVariants: Variants = {
  initial: { opacity: 0, scale: 0.93, y: 6 },
  animate: {
    opacity: 1,
    scale: 1,
    y: 0,
    transition: SPRING_BOUNCE,
  },
  exit: {
    opacity: 0,
    scale: 0.94,
    y: 4,
    transition: { duration: 0.18, ease: EASE_EXIT },
  },
};

/**
 * Full-Screen Spatial Page Transition Engine
 * custom: direction ('forward' = slide left, 'backward' = slide right, 'up' = slide up)
 */
export type NavDirection = 'forward' | 'backward' | 'up';

export const pageSpatialVariants: Variants = {
  initial: (direction: NavDirection = 'forward') => {
    if (direction === 'up') return { opacity: 0, y: 24, scale: 0.985 };
    return {
      opacity: 0,
      x: direction === 'forward' ? 32 : -32,
      scale: 0.99,
    };
  },
  animate: {
    opacity: 1,
    x: 0,
    y: 0,
    scale: 1,
    transition: {
      duration: 0.34,
      ease: EASE_ENTER,
    },
  },
  exit: (direction: NavDirection = 'forward') => {
    if (direction === 'up') {
      return {
        opacity: 0,
        y: 16,
        scale: 0.99,
        transition: { duration: 0.22, ease: EASE_EXIT },
      };
    }
    return {
      opacity: 0,
      x: direction === 'forward' ? -28 : 28,
      scale: 0.99,
      transition: { duration: 0.22, ease: EASE_EXIT },
    };
  },
};

/**
 * Glassmorphic Backdrop & Centered Modal Surface
 */
export const glassBackdropVariants: Variants = {
  initial: { opacity: 0 },
  animate: {
    opacity: 1,
    transition: { duration: 0.24, ease: EASE_STANDARD },
  },
  exit: {
    opacity: 0,
    transition: { duration: 0.2, ease: EASE_EXIT },
  },
};

export const glassModalVariants: Variants = {
  initial: { opacity: 0, scale: 0.95, y: 14 },
  animate: {
    opacity: 1,
    scale: 1,
    y: 0,
    transition: SPRING_GENTLE,
  },
  exit: {
    opacity: 0,
    scale: 0.96,
    y: 10,
    transition: { duration: 0.18, ease: EASE_EXIT },
  },
};

/**
 * Pan-to-Dismiss Spring Bottom Sheet (Mobile Overlays)
 */
export const bottomSheetVariants: Variants = {
  initial: { y: '100%', opacity: 0.6 },
  animate: {
    y: 0,
    opacity: 1,
    transition: SPRING_SHEET,
  },
  exit: {
    y: '100%',
    opacity: 0.4,
    transition: { duration: 0.26, ease: EASE_EXIT },
  },
};

/**
 * Toast Notification (slides from top edge with spring settling)
 */
export const toastVariants: Variants = {
  initial: { opacity: 0, y: -22, scale: 0.95 },
  animate: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: SPRING_BOUNCE,
  },
  exit: {
    opacity: 0,
    y: -16,
    scale: 0.96,
    transition: { duration: 0.2, ease: EASE_EXIT },
  },
};

/**
 * Subtle Stagger List Item Entrance
 */
export const listItemVariants: Variants = {
  initial: { opacity: 0, y: 10, scale: 0.985 },
  animate: (index: number = 0) => ({
    opacity: 1,
    y: 0,
    scale: 1,
    transition: {
      delay: Math.min(index * 0.04, 0.24),
      duration: 0.3,
      ease: EASE_ENTER,
    },
  }),
};
