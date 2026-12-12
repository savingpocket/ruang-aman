import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  PenLine,
  CheckCheck,
  Mail,
  ShieldCheck,
  Sun,
  Moon,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Heart,
  Bell,
} from 'lucide-react';
import type { AppUser } from '../lib/conversationService.js';
import type { ThemeMode } from '../hooks/useTheme.js';
import { PWAInstallButton } from './PWAInstallButton.js';
import { SPRING_BOUNCE, SPRING_GENTLE, SPRING_TACTILE } from '../lib/motion.js';

export type ActiveTab = 'inbox' | 'compose' | 'status';

interface AdaptiveNavProps {
  currentUser: AppUser | null;
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  unreadCount: number;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onOpenSecurityModal: () => void;
  onOpenNotificationSettings: () => void;
  onLogout: () => void;
  isSidebarCollapsed: boolean;
  onToggleSidebar: () => void;
}

interface NavDestination {
  id: string;
  label: string;
  icon: React.ReactNode;
  active?: boolean;
  badgeCount?: number;
  onClick: () => void;
  danger?: boolean;
}

export const AdaptiveNav: React.FC<AdaptiveNavProps> = ({
  currentUser,
  activeTab,
  onSelectTab,
  unreadCount,
  theme,
  onToggleTheme,
  onOpenSecurityModal,
  onOpenNotificationSettings,
  onLogout,
  isSidebarCollapsed,
  onToggleSidebar,
}) => {
  // Equal destinations for BOTH authenticated users — zero role-based restrictions
  const destinations: NavDestination[] = currentUser
    ? [
        {
          id: 'inbox',
          label: 'Kotak Surat',
          icon: <Mail className="w-[19px] h-[19px]" />,
          active: activeTab === 'inbox',
          badgeCount: unreadCount,
          onClick: () => onSelectTab('inbox'),
        },
        {
          id: 'compose',
          label: 'Tulis Surat',
          icon: <PenLine className="w-[19px] h-[19px]" />,
          active: activeTab === 'compose',
          onClick: () => onSelectTab('compose'),
        },
        {
          id: 'status',
          label: 'Riwayat',
          icon: <CheckCheck className="w-[19px] h-[19px]" />,
          active: activeTab === 'status',
          onClick: () => onSelectTab('status'),
        },
        {
          id: 'logout',
          label: 'Keluar',
          icon: <LogOut className="w-[19px] h-[19px]" />,
          active: false,
          onClick: onLogout,
          danger: true,
        },
      ]
    : [];

  return (
    <>
      {/* 1. COMPACT TOP GLASS BAR (Always shown on Login; shown only on Mobile/Tablet < lg when logged in) */}
      <header
        className={`w-full px-4 pt-3 pb-2 z-20 ${
          currentUser ? 'lg:hidden' : 'max-w-5xl mx-auto pt-4'
        }`}
      >
        <div className="max-w-2xl lg:max-w-5xl mx-auto flex items-center justify-between gap-3 px-4 py-2.5 rounded-[22px] glass-nav">
          {/* Brand Wordmark */}
          <div className="flex items-center gap-2 select-none min-w-0">
            <span
              className="w-8 h-8 rounded-xl bg-[#F8DDE5] dark:bg-[#E99BB4]/20 flex items-center justify-center text-[#D97E9C] dark:text-[#F2AEC4] shrink-0"
              aria-hidden="true"
            >
              <Heart className="w-4 h-4 fill-current" />
            </span>
            <span className="font-handwriting text-2xl sm:text-[26px] font-bold text-[#493D45] dark:text-[#FAF0EC] leading-none whitespace-nowrap">
              ruang aman ♡
            </span>
          </div>

          {/* Right Utility Controls */}
          <div className="flex items-center gap-1.5 shrink-0">
            <PWAInstallButton />

            {currentUser && (
              <motion.button
                type="button"
                whileTap={{ scale: 0.93 }}
                transition={SPRING_TACTILE}
                onClick={onOpenNotificationSettings}
                aria-label="Pengaturan Notifikasi"
                title="Pengaturan Notifikasi"
                className="min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center text-[#7F7078] dark:text-[#B9A7B0] hover:text-[#D97E9C] dark:hover:text-[#F2AEC4] hover:bg-[#F8DDE5]/50 dark:hover:bg-white/10 transition-colors cursor-pointer"
              >
                <Bell className="w-[18px] h-[18px]" />
              </motion.button>
            )}

            <motion.button
              type="button"
              whileTap={{ scale: 0.93 }}
              transition={SPRING_TACTILE}
              onClick={onOpenSecurityModal}
              aria-label="Status Keamanan dan Firebase"
              title="Status Keamanan & Firebase"
              className="min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center text-[#7F7078] dark:text-[#B9A7B0] hover:text-[#D97E9C] dark:hover:text-[#F2AEC4] hover:bg-[#F8DDE5]/50 dark:hover:bg-white/10 transition-colors cursor-pointer"
            >
              <ShieldCheck className="w-[18px] h-[18px]" />
            </motion.button>

            <motion.button
              type="button"
              whileTap={{ scale: 0.92 }}
              transition={SPRING_TACTILE}
              onClick={onToggleTheme}
              aria-label={theme === 'dark' ? 'Aktifkan mode terang' : 'Aktifkan mode malam'}
              title={theme === 'dark' ? 'Mode Terang' : 'Mode Malam'}
              className="min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center text-[#7F7078] dark:text-[#B9A7B0] hover:text-[#493D45] dark:hover:text-[#FAF0EC] hover:bg-[#F8DDE5]/50 dark:hover:bg-white/10 transition-colors cursor-pointer"
            >
              <AnimatePresence mode="wait" initial={false}>
                <motion.span
                  key={theme}
                  initial={{ rotate: -25, opacity: 0, scale: 0.8 }}
                  animate={{ rotate: 0, opacity: 1, scale: 1 }}
                  exit={{ rotate: 25, opacity: 0, scale: 0.8 }}
                  transition={{ duration: 0.18 }}
                  className="flex items-center justify-center"
                >
                  {theme === 'dark' ? (
                    <Sun className="w-[18px] h-[18px] text-[#FFF0B8]" />
                  ) : (
                    <Moon className="w-[18px] h-[18px]" />
                  )}
                </motion.span>
              </AnimatePresence>
            </motion.button>
          </div>
        </div>
      </header>

      {/* 2. MOBILE / TABLET FLOATING SMOKY GLASS CAPSULE BOTTOM NAVIGATION (< 1024px, Authenticated Only) */}
      {currentUser && (
        <nav
          aria-label="Navigasi Utama"
          className="lg:hidden fixed left-1/2 -translate-x-1/2 z-30 w-max max-w-[calc(100vw-24px)]"
          style={{ bottom: 'max(14px, env(safe-area-inset-bottom, 14px))' }}
        >
          <motion.div
            initial={{ y: 28, opacity: 0, scale: 0.94 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            transition={SPRING_BOUNCE}
            className="glass-nav rounded-full p-1.5 flex items-center gap-1"
          >
            {destinations.map((item) => {
              const isActive = Boolean(item.active);
              return (
                <motion.button
                  key={item.id}
                  type="button"
                  whileTap={{ scale: 0.94 }}
                  transition={SPRING_TACTILE}
                  onClick={item.onClick}
                  aria-label={item.label}
                  aria-current={isActive ? 'page' : undefined}
                  className={`relative min-h-[44px] min-w-[44px] px-3.5 py-2 rounded-full flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                    isActive
                      ? 'text-[#493D45] dark:text-[#1A1419]'
                      : item.danger
                        ? 'text-[#8A7C83] dark:text-[#B9A7B0] hover:text-rose-600 dark:hover:text-rose-400'
                        : 'text-[#7F7078] dark:text-[#B9A7B0] hover:text-[#493D45] dark:hover:text-[#FAF0EC]'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="mobile-nav-pill"
                      transition={SPRING_GENTLE}
                      className="absolute inset-0 rounded-full bg-[#F8DDE5] dark:bg-[#E99BB4] shadow-xs"
                    />
                  )}

                  <span className="relative z-10 flex items-center justify-center">
                    {item.icon}
                    {typeof item.badgeCount === 'number' && item.badgeCount > 0 && (
                      <span className="absolute -top-1.5 -right-2 min-w-[16px] h-[16px] px-1 rounded-full bg-[#D97E9C] dark:bg-[#1A1419] text-white dark:text-[#F2AEC4] text-[10px] font-semibold flex items-center justify-center tabular-nums">
                        {item.badgeCount}
                      </span>
                    )}
                  </span>

                  <AnimatePresence initial={false}>
                    {isActive && (
                      <motion.span
                        key={`${item.id}-label`}
                        initial={{ opacity: 0, width: 0 }}
                        animate={{ opacity: 1, width: 'auto' }}
                        exit={{ opacity: 0, width: 0 }}
                        transition={{ duration: 0.22, ease: [0.2, 0.8, 0.2, 1] }}
                        className="relative z-10 text-xs font-semibold tracking-tight overflow-hidden whitespace-nowrap"
                      >
                        {item.label}
                      </motion.span>
                    )}
                  </AnimatePresence>
                </motion.button>
              );
            })}
          </motion.div>
        </nav>
      )}

      {/* 3. DESKTOP FLOATING SMOKY GLASS LEFT SIDEBAR (>= 1024px, Authenticated Only) */}
      {currentUser && (
        <motion.aside
          aria-label="Navigasi Desktop"
          initial={false}
          animate={{ width: isSidebarCollapsed ? 78 : 268 }}
          transition={SPRING_GENTLE}
          className="hidden lg:flex fixed left-5 top-5 bottom-5 z-30 flex-col justify-between glass-nav rounded-[28px] p-3 overflow-visible"
        >
          {/* Top Brand + Collapse/Expand Toggle */}
          <div className="flex flex-col gap-6">
            <div
              className={`flex items-center ${
                isSidebarCollapsed ? 'justify-center' : 'justify-between gap-3 px-1.5'
              } pt-1`}
            >
              {isSidebarCollapsed ? (
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.92 }}
                  transition={SPRING_TACTILE}
                  onClick={onToggleSidebar}
                  aria-label="Perluas sidebar"
                  title="Perluas sidebar"
                  className="group relative w-10 h-10 rounded-2xl bg-[#F8DDE5] dark:bg-[#E99BB4]/20 hover:bg-[#F3CCD8] dark:hover:bg-[#E99BB4]/30 flex items-center justify-center text-[#D97E9C] dark:text-[#F2AEC4] shrink-0 shadow-xs transition-colors cursor-pointer"
                >
                  <Heart className="w-5 h-5 fill-current transition-all duration-200 group-hover:opacity-0 group-hover:scale-75" />
                  <PanelLeftOpen className="w-[19px] h-[19px] absolute transition-all duration-200 opacity-0 scale-75 group-hover:opacity-100 group-hover:scale-100 text-[#493D45] dark:text-[#FAF0EC]" />
                  <span className="pointer-events-none opacity-0 group-hover:opacity-100 translate-x-1 group-hover:translate-x-2 transition-all duration-150 absolute left-full ml-2 px-3 py-1.5 rounded-xl glass-surface text-xs font-medium text-[#493D45] dark:text-[#FAF0EC] whitespace-nowrap z-40">
                    Perluas sidebar
                  </span>
                </motion.button>
              ) : (
                <>
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-10 h-10 rounded-2xl bg-[#F8DDE5] dark:bg-[#E99BB4]/20 flex items-center justify-center text-[#D97E9C] dark:text-[#F2AEC4] shrink-0 shadow-xs">
                      <Heart className="w-5 h-5 fill-current" />
                    </span>
                    <AnimatePresence initial={false}>
                      <motion.span
                        key="sidebar-brand"
                        initial={{ opacity: 0, x: -8 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={{ opacity: 0, x: -8 }}
                        transition={{ duration: 0.2 }}
                        className="font-handwriting text-[25px] font-bold text-[#493D45] dark:text-[#FAF0EC] leading-none whitespace-nowrap"
                      >
                        ruang aman ♡
                      </motion.span>
                    </AnimatePresence>
                  </div>

                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.92 }}
                    onClick={onToggleSidebar}
                    aria-label="Ciutkan sidebar"
                    title="Ciutkan sidebar"
                    className="w-9 h-9 rounded-xl flex items-center justify-center text-[#7F7078] dark:text-[#B9A7B0] hover:text-[#493D45] dark:hover:text-[#FAF0EC] hover:bg-[#F8DDE5]/45 dark:hover:bg-white/10 transition-colors cursor-pointer shrink-0"
                  >
                    <PanelLeftClose className="w-[18px] h-[18px]" />
                  </motion.button>
                </>
              )}
            </div>

            {/* Primary Navigation Links */}
            <nav className="flex flex-col gap-1.5">
              {destinations
                .filter((d) => d.id !== 'logout')
                .map((item) => {
                  const isActive = Boolean(item.active);
                  return (
                    <motion.button
                      key={item.id}
                      type="button"
                      whileTap={{ scale: 0.97 }}
                      transition={SPRING_TACTILE}
                      onClick={item.onClick}
                      aria-label={item.label}
                      aria-current={isActive ? 'page' : undefined}
                      title={isSidebarCollapsed ? item.label : undefined}
                      className={`group relative h-11 rounded-2xl flex items-center ${
                        isSidebarCollapsed ? 'justify-center px-0' : 'px-3.5 gap-3'
                      } transition-colors cursor-pointer ${
                        isActive
                          ? 'text-[#493D45] dark:text-[#1A1419]'
                          : 'text-[#7F7078] dark:text-[#B9A7B0] hover:text-[#493D45] dark:hover:text-[#FAF0EC] hover:bg-[#F8DDE5]/35 dark:hover:bg-white/8'
                      }`}
                    >
                      {isActive && (
                        <motion.span
                          layoutId="desktop-nav-pill"
                          transition={SPRING_GENTLE}
                          className="absolute inset-0 rounded-2xl bg-[#F8DDE5] dark:bg-[#E99BB4] shadow-xs"
                        />
                      )}

                      <span className="relative z-10 flex items-center justify-center shrink-0">
                        {item.icon}
                      </span>

                      <AnimatePresence initial={false}>
                        {!isSidebarCollapsed && (
                          <motion.span
                            key={`${item.id}-desktop-label`}
                            initial={{ opacity: 0, x: -6 }}
                            animate={{ opacity: 1, x: 0 }}
                            exit={{ opacity: 0, x: -6 }}
                            transition={{ duration: 0.18 }}
                            className="relative z-10 text-sm font-medium whitespace-nowrap flex-1 text-left"
                          >
                            {item.label}
                          </motion.span>
                        )}
                      </AnimatePresence>

                      {typeof item.badgeCount === 'number' && item.badgeCount > 0 && (
                        <span
                          className={`relative z-10 min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-semibold flex items-center justify-center tabular-nums ${
                            isSidebarCollapsed
                              ? 'absolute -top-0.5 right-1 bg-[#D97E9C] text-white'
                              : isActive
                                ? 'bg-[#493D45] text-[#FFF9F2] dark:bg-[#1A1419] dark:text-[#FAF0EC]'
                                : 'bg-[#F8DDE5] text-[#493D45] dark:bg-[#E99BB4]/25 dark:text-[#F2AEC4]'
                          }`}
                        >
                          {item.badgeCount}
                        </span>
                      )}

                      {/* Hover Tooltip when Collapsed */}
                      {isSidebarCollapsed && (
                        <span className="pointer-events-none opacity-0 group-hover:opacity-100 translate-x-1 group-hover:translate-x-2 transition-all duration-150 absolute left-full ml-2 px-3 py-1.5 rounded-xl glass-surface text-xs font-medium text-[#493D45] dark:text-[#FAF0EC] whitespace-nowrap z-40">
                          {item.label}
                        </span>
                      )}
                    </motion.button>
                  );
                })}
            </nav>
          </div>

          {/* Bottom User Profile, Theme Toggle, PWA & Logout */}
          <div className="flex flex-col gap-2 pt-3 border-t border-[#EBDCD0]/60 dark:border-white/10">
            {!isSidebarCollapsed && (
              <div className="px-2.5 py-1.5">
                <p className="text-xs font-semibold text-[#493D45] dark:text-[#FAF0EC] truncate">
                  {currentUser.displayName}
                </p>
                <p className="text-[11px] text-[#7F7078] dark:text-[#B9A7B0] truncate">
                  {currentUser.email}
                </p>
              </div>
            )}

            <div className="flex flex-col gap-1">
              {!isSidebarCollapsed && (
                <div className="px-1">
                  <PWAInstallButton fullWidth />
                </div>
              )}

              <motion.button
                type="button"
                whileTap={{ scale: 0.96 }}
                onClick={onOpenNotificationSettings}
                aria-label="Notifikasi"
                title={isSidebarCollapsed ? 'Notifikasi' : undefined}
                className={`group relative h-10 rounded-2xl flex items-center ${
                  isSidebarCollapsed ? 'justify-center' : 'px-3.5 gap-3'
                } text-[#7F7078] dark:text-[#B9A7B0] hover:text-[#D97E9C] dark:hover:text-[#F2AEC4] hover:bg-[#F8DDE5]/35 dark:hover:bg-white/8 transition-colors cursor-pointer`}
              >
                <Bell className="w-[18px] h-[18px] shrink-0" />
                {!isSidebarCollapsed && (
                  <span className="text-xs font-medium whitespace-nowrap">Notifikasi</span>
                )}
                {isSidebarCollapsed && (
                  <span className="pointer-events-none opacity-0 group-hover:opacity-100 translate-x-1 group-hover:translate-x-2 transition-all duration-150 absolute left-full ml-2 px-3 py-1.5 rounded-xl glass-surface text-xs font-medium text-[#493D45] dark:text-[#FAF0EC] whitespace-nowrap z-40">
                    Notifikasi
                  </span>
                )}
              </motion.button>

              <motion.button
                type="button"
                whileTap={{ scale: 0.96 }}
                onClick={onOpenSecurityModal}
                aria-label="Keamanan"
                title={isSidebarCollapsed ? 'Keamanan' : undefined}
                className={`group relative h-10 rounded-2xl flex items-center ${
                  isSidebarCollapsed ? 'justify-center' : 'px-3.5 gap-3'
                } text-[#7F7078] dark:text-[#B9A7B0] hover:text-[#D97E9C] dark:hover:text-[#F2AEC4] hover:bg-[#F8DDE5]/35 dark:hover:bg-white/8 transition-colors cursor-pointer`}
              >
                <ShieldCheck className="w-[18px] h-[18px] shrink-0" />
                {!isSidebarCollapsed && (
                  <span className="text-xs font-medium whitespace-nowrap">Keamanan</span>
                )}
                {isSidebarCollapsed && (
                  <span className="pointer-events-none opacity-0 group-hover:opacity-100 translate-x-1 group-hover:translate-x-2 transition-all duration-150 absolute left-full ml-2 px-3 py-1.5 rounded-xl glass-surface text-xs font-medium text-[#493D45] dark:text-[#FAF0EC] whitespace-nowrap z-40">
                    Keamanan
                  </span>
                )}
              </motion.button>

              <motion.button
                type="button"
                whileTap={{ scale: 0.96 }}
                onClick={onToggleTheme}
                aria-label={theme === 'dark' ? 'Mode Terang' : 'Mode Malam'}
                title={
                  isSidebarCollapsed ? (theme === 'dark' ? 'Mode Terang' : 'Mode Malam') : undefined
                }
                className={`group relative h-10 rounded-2xl flex items-center ${
                  isSidebarCollapsed ? 'justify-center' : 'px-3.5 gap-3'
                } text-[#7F7078] dark:text-[#B9A7B0] hover:text-[#493D45] dark:hover:text-[#FAF0EC] hover:bg-[#F8DDE5]/35 dark:hover:bg-white/8 transition-colors cursor-pointer`}
              >
                {theme === 'dark' ? (
                  <Sun className="w-[18px] h-[18px] text-[#FFF0B8] shrink-0" />
                ) : (
                  <Moon className="w-[18px] h-[18px] shrink-0" />
                )}
                {!isSidebarCollapsed && (
                  <span className="text-xs font-medium whitespace-nowrap">
                    {theme === 'dark' ? 'Mode Terang' : 'Mode Malam'}
                  </span>
                )}
                {isSidebarCollapsed && (
                  <span className="pointer-events-none opacity-0 group-hover:opacity-100 translate-x-1 group-hover:translate-x-2 transition-all duration-150 absolute left-full ml-2 px-3 py-1.5 rounded-xl glass-surface text-xs font-medium text-[#493D45] dark:text-[#FAF0EC] whitespace-nowrap z-40">
                    {theme === 'dark' ? 'Mode Terang' : 'Mode Malam'}
                  </span>
                )}
              </motion.button>

              <motion.button
                type="button"
                whileTap={{ scale: 0.96 }}
                onClick={onLogout}
                aria-label="Keluar"
                title={isSidebarCollapsed ? 'Keluar' : undefined}
                className={`group relative h-10 rounded-2xl flex items-center ${
                  isSidebarCollapsed ? 'justify-center' : 'px-3.5 gap-3'
                } text-[#7F7078] dark:text-[#B9A7B0] hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer`}
              >
                <LogOut className="w-[18px] h-[18px] shrink-0" />
                {!isSidebarCollapsed && (
                  <span className="text-xs font-medium whitespace-nowrap">Keluar</span>
                )}
                {isSidebarCollapsed && (
                  <span className="pointer-events-none opacity-0 group-hover:opacity-100 translate-x-1 group-hover:translate-x-2 transition-all duration-150 absolute left-full ml-2 px-3 py-1.5 rounded-xl glass-surface text-xs font-medium text-[#493D45] dark:text-[#FAF0EC] whitespace-nowrap z-40">
                    Keluar
                  </span>
                )}
              </motion.button>
            </div>
          </div>
        </motion.aside>
      )}
    </>
  );
};
