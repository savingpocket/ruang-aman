import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Database, KeyRound, Lock, X, CheckCircle2, AlertCircle, Copy, Check } from 'lucide-react';
import { GlassOverlay } from './GlassOverlay.js';
import { SPRING_TACTILE } from '../lib/motion.js';

interface FirebaseConfigStatus {
  connected: boolean;
  mode: string;
  projectId: string;
  notice: string;
}

export const FirebaseStatusModal: React.FC<{ isOpen: boolean; onClose: () => void }> = ({
  isOpen,
  onClose,
}) => {
  const [status, setStatus] = useState<FirebaseConfigStatus | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    fetch('/api/firebase/config')
      .then((res) => res.json())
      .then((data) => setStatus(data))
      .catch(() => {
        setStatus({
          connected: false,
          mode: 'self-contained-secure-vault',
          projectId: 'ruang-alika-local',
          notice: 'Berjalan dengan Engine Terenkripsi AES-256-GCM lokal.',
        });
      });
  }, [isOpen]);

  const copyEnvSnippet = () => {
    const text = `# Ruang Alika Firebase & Encryption Configuration (Vercel)
MESSAGE_ENCRYPTION_KEY="your-32-byte-secret-hex-key"
VITE_FIREBASE_API_KEY="AIzaSy..."
VITE_FIREBASE_AUTH_DOMAIN="ruang-aman-1bc19.firebaseapp.com"
VITE_FIREBASE_PROJECT_ID="ruang-aman-1bc19"
VITE_FIREBASE_STORAGE_BUCKET="ruang-aman-1bc19.firebasestorage.app"
VITE_FIREBASE_MESSAGING_SENDER_ID="1085915549622"
VITE_FIREBASE_APP_ID="1:1085915549622:web:..."
VITE_FIREBASE_MEASUREMENT_ID="G-..."`;
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <GlassOverlay
      isOpen={isOpen}
      onClose={onClose}
      ariaLabel="Status Firebase dan Keamanan Surat"
      maxWidthClass="max-w-lg"
    >
      <div className="relative">
        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup dialog"
          className="absolute top-0 right-0 w-9 h-9 rounded-full flex items-center justify-center hover:bg-[#F8DDE5]/60 dark:hover:bg-white/10 text-[#7F7078] dark:text-[#B9A7B0] transition-colors cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Header */}
        <div className="flex items-center gap-3 pr-10 mb-5">
          <div className="w-10 h-10 rounded-2xl bg-[#F8DDE5] dark:bg-[#E99BB4]/20 flex items-center justify-center text-[#D97E9C] dark:text-[#F2AEC4] shrink-0">
            <Database className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-handwriting text-3xl font-bold text-[#493D45] dark:text-[#FAF0EC] leading-tight">
              keamanan & penyimpanan ♡
            </h3>
            <p className="text-xs text-[#7F7078] dark:text-[#B9A7B0]">
              Transparansi enkripsi surat dan status Firebase
            </p>
          </div>
        </div>

        {/* Sections separated cleanly by hairline dividers (no nested cards-within-cards) */}
        <div className="divide-y divide-[#EBDCD0]/75 dark:divide-white/10">
          {/* Connection status */}
          <section className="pb-4">
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <span className="text-xs font-semibold text-[#493D45] dark:text-[#FAF0EC] flex items-center gap-1.5">
                {status?.connected ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                )}
                Status Database
              </span>
              <span
                className={`text-xs font-medium ${
                  status?.connected
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-amber-700 dark:text-amber-300'
                }`}
              >
                {status ? (status.connected ? 'Firebase Cloud Live' : 'Brankas Mandiri Aktif') : 'Memeriksa...'}
              </span>
            </div>
            <p className="text-xs text-[#7F7078] dark:text-[#B9A7B0] leading-relaxed">
              {status?.notice || 'Memuat status koneksi database...'}
            </p>
          </section>

          {/* Cryptography details */}
          <section className="py-4">
            <h4 className="text-xs font-semibold text-[#493D45] dark:text-[#FAF0EC] flex items-center gap-1.5 mb-2.5">
              <Lock className="w-3.5 h-3.5 text-[#D97E9C] dark:text-[#F2AEC4]" />
              Spesifikasi Enkripsi Surat
            </h4>
            <ul className="text-xs text-[#7F7078] dark:text-[#B9A7B0] space-y-1.5 leading-relaxed">
              <li>
                <strong className="text-[#493D45] dark:text-[#FAF0EC]">Algoritma:</strong> AES-256-GCM (enkripsi terautentikasi sisi server, bukan E2EE sisi klien).
              </li>
              <li>
                <strong className="text-[#493D45] dark:text-[#FAF0EC]">Nonce Unik:</strong> 96-bit acak kriptografis terpisah untuk setiap surat.
              </li>
              <li>
                <strong className="text-[#493D45] dark:text-[#FAF0EC]">Integritas:</strong> GCM Auth Tag diverifikasi ketat sebelum konten didekripsi.
              </li>
              <li>
                <strong className="text-[#493D45] dark:text-[#FAF0EC]">Akses Dua Arah Terproteksi:</strong> Hanya dua akun peserta percakapan yang dapat membaca, mengirim, dan membalas pesan.
              </li>
            </ul>
          </section>

          {/* Setup reference */}
          <section className="pt-4">
            <div className="flex items-center justify-between gap-2 mb-2">
              <h4 className="text-xs font-semibold text-[#493D45] dark:text-[#FAF0EC] flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5 text-[#D97E9C] dark:text-[#F2AEC4]" />
                Konfigurasi Lingkungan
              </h4>
              <motion.button
                type="button"
                whileTap={{ scale: 0.94 }}
                transition={SPRING_TACTILE}
                onClick={copyEnvSnippet}
                className="text-xs font-medium flex items-center gap-1 text-[#D97E9C] dark:text-[#F2AEC4] hover:underline cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Tersalin' : 'Salin .env'}</span>
              </motion.button>
            </div>
            <p className="text-xs text-[#7F7078] dark:text-[#B9A7B0] leading-relaxed">
              Skema koleksi <span className="font-mono text-[11px] text-[#493D45] dark:text-[#FAF0EC]">users</span>, <span className="font-mono text-[11px] text-[#493D45] dark:text-[#FAF0EC]">conversations</span>, <span className="font-mono text-[11px] text-[#493D45] dark:text-[#FAF0EC]">messages</span>, dan <span className="font-mono text-[11px] text-[#493D45] dark:text-[#FAF0EC]">notifications</span> diamankan oleh <span className="font-mono text-[11px] text-[#493D45] dark:text-[#FAF0EC]">firestore.rules</span> berbasis <span className="font-mono text-[11px] text-[#493D45] dark:text-[#FAF0EC]">participant_ids</span> dan Firebase Auth.
            </p>
          </section>
        </div>

        <div className="mt-6 flex justify-end">
          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            transition={SPRING_TACTILE}
            onClick={onClose}
            className="w-full sm:w-auto min-h-[44px] px-6 rounded-2xl bg-[#D97E9C] hover:bg-[#CC6F8E] text-white text-sm font-semibold transition-colors cursor-pointer"
          >
            Tutup
          </motion.button>
        </div>
      </div>
    </GlassOverlay>
  );
};
