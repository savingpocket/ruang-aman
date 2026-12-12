import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Heart, Lock, Mail, KeyRound, Eye, EyeOff, ShieldCheck } from 'lucide-react';
import {
  loginWithEmail,
  getRememberMePreference,
  getFirebaseAuthErrorMessage,
} from '../lib/firebaseAuth.js';
import { naturalBounceVariants, SPRING_BOUNCE, SPRING_TACTILE } from '../lib/motion.js';

interface LoginPageProps {
  onOpenFirebaseModal: () => void;
}

export const LoginPage: React.FC<LoginPageProps> = ({ onOpenFirebaseModal }) => {
  const [email, setEmail] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [rememberMe, setRememberMe] = useState<boolean>(() => getRememberMePreference());
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setIsLoading(true);

    try {
      await loginWithEmail(email, password, rememberMe);
      // Session state & profile sync are handled automatically by Firebase onAuthStateChanged in App.tsx
    } catch (err: unknown) {
      setErrorMessage(getFirebaseAuthErrorMessage(err));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="w-full max-w-4xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center py-2 sm:py-6">
      {/* Left Editorial Column (Desktop showcase; compact centered header on mobile) */}
      <div className="lg:col-span-6 text-center lg:text-left space-y-4">
        <motion.div
          initial={{ scale: 0.9, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={SPRING_BOUNCE}
          className="inline-flex items-center justify-center w-14 h-14 sm:w-16 sm:h-16 rounded-[22px] bg-[#F8DDE5] dark:bg-[#E99BB4]/20 border border-[#E99BB4]/60 text-[#D97E9C] dark:text-[#F2AEC4] shadow-sm"
        >
          <Heart className="w-7 h-7 sm:w-8 sm:h-8 fill-current" />
        </motion.div>

        <div className="space-y-2">
          <h1 className="font-handwriting text-fluid-display font-bold text-[#493D45] dark:text-[#FAF0EC]">
            ruang aman ♡
          </h1>
          <p className="text-sm sm:text-base text-[#7F7078] dark:text-[#B9A7B0] max-w-md mx-auto lg:mx-0 leading-relaxed">
            ruang surat pribadi dua arah untuk menyampaikan pikiran, perasaan, dan cerita dengan tenang tanpa tekanan membalas cepat.
          </p>
        </div>

        {/* Desktop-only calm stationery note */}
        <div className="hidden lg:block pt-4 border-t border-[#EBDCD0]/70 dark:border-white/10 max-w-md space-y-3 text-xs text-[#7F7078] dark:text-[#B9A7B0]">
          <p className="leading-relaxed">
            <strong className="text-[#493D45] dark:text-[#FAF0EC] font-semibold">Dua arah & tersimpan permanen:</strong>{' '}
            keduanya bisa saling menulis, membaca, dan membalas dalam rangkaian percakapan kapan pun merasa siap.
          </p>
          <button
            type="button"
            onClick={onOpenFirebaseModal}
            className="inline-flex items-center gap-1.5 font-medium text-[#D97E9C] dark:text-[#F2AEC4] hover:underline cursor-pointer"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Lihat detail keamanan & penyimpanan Firebase</span>
          </button>
        </div>
      </div>

      {/* Right Column: Direct-Typing Glassmorphic Login Surface */}
      <div className="lg:col-span-6 w-full max-w-sm lg:max-w-md mx-auto">
        <div className="rounded-[28px] glass-surface bg-[#FFFFFF]/88 dark:bg-[#251E24]/86 p-6 sm:p-8">
          <div className="flex items-center justify-between gap-2 pb-4 mb-5 border-b border-[#EBDCD0]/70 dark:border-white/10">
            <span className="text-sm font-semibold text-[#493D45] dark:text-[#FAF0EC] flex items-center gap-2">
              <Lock className="w-4 h-4 text-[#D97E9C] dark:text-[#F2AEC4]" />
              Masuk Akun
            </span>
            <button
              type="button"
              onClick={onOpenFirebaseModal}
              className="text-xs font-medium text-[#7F7078] dark:text-[#B9A7B0] hover:text-[#D97E9C] dark:hover:text-[#F2AEC4] flex items-center gap-1 transition-colors cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Firebase Auth</span>
            </button>
          </div>

          <AnimatePresence>
            {errorMessage && (
              <motion.div
                key="login-error"
                variants={naturalBounceVariants}
                initial="initial"
                animate="animate"
                exit="exit"
                role="alert"
                className="mb-4 p-3.5 rounded-2xl bg-[#FFF0B8]/90 dark:bg-amber-950/50 border border-[#E6D080] dark:border-amber-700/40 text-[#5C4D1D] dark:text-amber-200 text-xs leading-relaxed"
              >
                {errorMessage}
              </motion.div>
            )}
          </AnimatePresence>

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label
                htmlFor="login-email"
                className="text-xs font-medium text-[#493D45] dark:text-[#FAF0EC] block mb-1.5"
              >
                Alamat Email
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#7F7078] dark:text-[#B9A7B0] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="login-email"
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="nama@gmail.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full min-h-[48px] text-sm pl-10 pr-4 py-3 rounded-2xl border border-[#E8D9CC] dark:border-white/12 bg-[#FFFDF9] dark:bg-[#1B151A] text-[#493D45] dark:text-[#FAF0EC] placeholder:text-[#7F7078]/60 dark:placeholder:text-[#B9A7B0]/50 outline-none focus:border-[#E99BB4] focus:ring-2 focus:ring-[#E99BB4]/20 transition-all"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="text-xs font-medium text-[#493D45] dark:text-[#FAF0EC] block mb-1.5"
              >
                Kata Sandi
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-[#7F7078] dark:text-[#B9A7B0] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  placeholder="masukkan kata sandi"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full min-h-[48px] text-sm pl-10 pr-12 py-3 rounded-2xl border border-[#E8D9CC] dark:border-white/12 bg-[#FFFDF9] dark:bg-[#1B151A] text-[#493D45] dark:text-[#FAF0EC] placeholder:text-[#7F7078]/60 dark:placeholder:text-[#B9A7B0]/50 outline-none focus:border-[#E99BB4] focus:ring-2 focus:ring-[#E99BB4]/20 transition-all"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? 'Sembunyikan sandi' : 'Tampilkan sandi'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-9 h-9 rounded-xl flex items-center justify-center text-[#7F7078] dark:text-[#B9A7B0] hover:text-[#493D45] dark:hover:text-[#FAF0EC] transition-colors cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Real Firebase Persistence Remember Me Toggle */}
            <label
              htmlFor="remember-me"
              className="flex items-center gap-2.5 pt-0.5 text-xs text-[#7F7078] dark:text-[#B9A7B0] cursor-pointer select-none"
            >
              <input
                id="remember-me"
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="w-4 h-4 rounded border-[#E8D9CC] dark:border-white/20 accent-[#D97E9C] cursor-pointer"
              />
              <span>Ingat saya di perangkat ini (tetap masuk saat browser ditutup)</span>
            </label>

            <motion.button
              type="submit"
              disabled={isLoading}
              whileHover={isLoading ? undefined : { scale: 1.01 }}
              whileTap={isLoading ? undefined : { scale: 0.975 }}
              transition={SPRING_TACTILE}
              className="w-full min-h-[48px] py-3 rounded-2xl bg-[#D97E9C] hover:bg-[#CC6F8E] text-white font-semibold text-sm transition-colors shadow-md cursor-pointer flex items-center justify-center gap-2 mt-2 touch-manipulation disabled:opacity-65"
            >
              {isLoading ? (
                <span>Memverifikasi akun...</span>
              ) : (
                <span>Masuk Sekarang ♡</span>
              )}
            </motion.button>
          </form>
        </div>

        <p className="mt-4 text-center text-xs text-[#7F7078] dark:text-[#B9A7B0] px-2 leading-relaxed">
          Masuk dengan akun pribadimu untuk membaca, mengirim, dan membalas pesan di Ruang Aman.
        </p>
      </div>
    </div>
  );
};
