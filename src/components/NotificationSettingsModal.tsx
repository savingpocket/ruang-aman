import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  Bell,
  BellOff,
  Smartphone,
  Laptop,
  Trash2,
  X,
  CheckCircle2,
  AlertCircle,
  Info,
} from 'lucide-react';
import { GlassOverlay } from './GlassOverlay.js';
import {
  detectDeviceEnvironment,
  getOrCreateDeviceId,
  enablePushNotificationsForDevice,
  subscribeUserDevices,
  subscribeNotificationPreferences,
  saveNotificationPreferences,
  setDeviceNotificationEnabled,
  removeRegisteredDevice,
  DEFAULT_NOTIFICATION_PREFERENCES,
  type UserDeviceRecord,
  type NotificationPreferences,
} from '../lib/pushNotifications.js';
import type { AppUser } from '../lib/conversationService.js';
import { SPRING_TACTILE } from '../lib/motion.js';

interface NotificationSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: AppUser | null;
}

export const NotificationSettingsModal: React.FC<NotificationSettingsModalProps> = ({
  isOpen,
  onClose,
  currentUser,
}) => {
  const [devices, setDevices] = useState<UserDeviceRecord[]>([]);
  const [prefs, setPrefs] = useState<NotificationPreferences>(DEFAULT_NOTIFICATION_PREFERENCES);
  const [isEnabling, setIsEnabling] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [serverPushConfigured, setServerPushConfigured] = useState<boolean | null>(null);

  const envInfo = detectDeviceEnvironment();
  const currentDeviceId = getOrCreateDeviceId();

  useEffect(() => {
    if (!isOpen || !currentUser) return;

    const unsubDevices = subscribeUserDevices(currentUser, setDevices);
    const unsubPrefs = subscribeNotificationPreferences(currentUser, setPrefs);

    fetch('/api/push/status')
      .then((res) => res.json())
      .then((data) => setServerPushConfigured(Boolean(data.fcmAdminConfigured)))
      .catch(() => setServerPushConfigured(null));

    return () => {
      unsubDevices();
      unsubPrefs();
    };
  }, [isOpen, currentUser]);

  const currentDeviceRecord = devices.find((d) => d.device_id === currentDeviceId);
  const isCurrentDeviceActive =
    envInfo.permission === 'granted' &&
    Boolean(currentDeviceRecord?.notification_enabled);

  const handleEnableThisDevice = async () => {
    if (!currentUser || isEnabling) return;
    setIsEnabling(true);
    setFeedback(null);
    try {
      await enablePushNotificationsForDevice(currentUser);
      setFeedback({
        type: 'success',
        text: 'Push notification aktif untuk perangkat ini. Kamu akan menerima pemberitahuan pesan baru dan balasan secara langsung.',
      });
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal mengaktifkan notifikasi.',
      });
    } finally {
      setIsEnabling(false);
    }
  };

  const handleTogglePref = async (key: keyof Omit<NotificationPreferences, 'updated_at'>) => {
    if (!currentUser) return;
    const nextPrefs: NotificationPreferences = {
      ...prefs,
      [key]: !prefs[key],
    };
    setPrefs(nextPrefs);
    try {
      await saveNotificationPreferences(currentUser, nextPrefs);
    } catch {
      setPrefs(prefs);
    }
  };

  const handleToggleDevice = async (device: UserDeviceRecord) => {
    if (!currentUser) return;
    try {
      await setDeviceNotificationEnabled(
        currentUser,
        device.device_id,
        !device.notification_enabled
      );
    } catch {
      // ignore
    }
  };

  const handleRemoveDevice = async (deviceId: string) => {
    if (!currentUser) return;
    try {
      await removeRegisteredDevice(currentUser, deviceId);
    } catch {
      // ignore
    }
  };

  const formatLastActive = (iso: string) => {
    try {
      const d = new Date(iso);
      return (
        d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' }) +
        ' · ' +
        d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
      );
    } catch {
      return '';
    }
  };

  return (
    <GlassOverlay
      isOpen={isOpen}
      onClose={onClose}
      ariaLabel="Pengaturan Notifikasi Push Ruang Aman"
      maxWidthClass="max-w-lg"
    >
      <div className="relative">
        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup pengaturan notifikasi"
          className="absolute top-0 right-0 w-9 h-9 rounded-full flex items-center justify-center hover:bg-[#F8DDE5]/60 dark:hover:bg-white/10 text-[#7F7078] dark:text-[#B9A7B0] transition-colors cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Header */}
        <div className="flex items-center gap-3 pr-10 mb-5">
          <div className="w-10 h-10 rounded-2xl bg-[#F8DDE5] dark:bg-[#E99BB4]/20 flex items-center justify-center text-[#D97E9C] dark:text-[#F2AEC4] shrink-0">
            <Bell className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-handwriting text-3xl font-bold text-[#493D45] dark:text-[#FAF0EC] leading-tight">
              pengaturan notifikasi ♡
            </h3>
            <p className="text-xs text-[#7F7078] dark:text-[#B9A7B0]">
              Terima pemberitahuan pesan baru & balasan meski aplikasi ditutup
            </p>
          </div>
        </div>

        <div className="divide-y divide-[#EBDCD0]/75 dark:divide-white/10">
          {/* 1. Activation & Permission Status for Current Device */}
          <section className="pb-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#493D45] dark:text-[#FAF0EC]">
                Perangkat Ini ({envInfo.platform} · {envInfo.browser})
              </span>
              <span
                className={`text-xs font-medium ${
                  isCurrentDeviceActive
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-[#7F7078] dark:text-[#B9A7B0]'
                }`}
              >
                {isCurrentDeviceActive ? 'Aktif' : 'Belum Aktif'}
              </span>
            </div>

            <p className="text-xs text-[#7F7078] dark:text-[#B9A7B0] leading-relaxed">
              Notifikasi hanya menampilkan pemberitahuan generik tanpa isi pesan pribadimu. Mematikan notifikasi tidak menghapus pesan atau memengaruhi percakapan.
            </p>

            {/* iOS PWA Requirement Notice */}
            {envInfo.isIOS && !envInfo.isStandalonePWA && (
              <div className="p-3 rounded-2xl bg-[#DFF2FA]/70 dark:bg-[#5E7C94]/20 text-xs text-[#375B70] dark:text-[#C5E3F2] flex items-start gap-2 leading-relaxed">
                <Info className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  Khusus iPhone/iPad (iOS 16.4+): ketuk tombol <strong>Share</strong> di Safari lalu pilih <strong>Add to Home Screen</strong> terlebih dahulu agar Web Push Notification bisa diaktifkan.
                </span>
              </div>
            )}

            {/* Denied Permission Calm Guide */}
            {envInfo.permission === 'denied' && (
              <div className="p-3 rounded-2xl bg-[#FFF0B8]/85 dark:bg-amber-950/45 border border-[#E6D080] dark:border-amber-700/40 text-xs text-[#5C4D1D] dark:text-amber-200 flex items-start gap-2 leading-relaxed">
                <BellOff className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  Izin notifikasi saat ini diblokir di browser. Untuk mengaktifkannya kembali, buka <strong>Pengaturan Situs / Izin Notifikasi</strong> pada browser atau perangkatmu lalu izinkan Ruang Aman. Semua fitur surat tetap berjalan normal.
                </span>
              </div>
            )}

            {feedback && (
              <div
                role="status"
                className={`p-3 rounded-2xl text-xs flex items-start gap-2 leading-relaxed ${
                  feedback.type === 'success'
                    ? 'bg-[#E1F1E5]/90 dark:bg-emerald-950/50 text-[#274631] dark:text-emerald-200'
                    : 'bg-[#FFF0B8]/90 dark:bg-amber-950/50 text-[#5C4D1D] dark:text-amber-200'
                }`}
              >
                {feedback.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                )}
                <span>{feedback.text}</span>
              </div>
            )}

            {envInfo.permission !== 'denied' && (
              <motion.button
                type="button"
                disabled={isEnabling}
                whileTap={isEnabling ? undefined : { scale: 0.97 }}
                transition={SPRING_TACTILE}
                onClick={handleEnableThisDevice}
                className="w-full min-h-[44px] px-4 rounded-2xl bg-[#D97E9C] hover:bg-[#CC6F8E] text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
              >
                <Bell className="w-4 h-4" />
                <span>
                  {isEnabling
                    ? 'Mendaftarkan perangkat...'
                    : isCurrentDeviceActive
                      ? 'Perbarui Token Perangkat Ini'
                      : 'Aktifkan Push Notification di Perangkat Ini'}
                </span>
              </motion.button>
            )}

            {serverPushConfigured === false && (
              <p className="text-[11px] text-[#7F7078] dark:text-[#B9A7B0]">
                Catatan server: <span className="font-mono">FIREBASE_SERVICE_ACCOUNT_JSON</span> belum terpasang di environment server untuk pengiriman FCM background.
              </p>
            )}
          </section>

          {/* 2. Per-Account Notification Preferences */}
          <section className="py-4 space-y-2.5">
            <h4 className="text-xs font-semibold text-[#493D45] dark:text-[#FAF0EC]">
              Preferensi Akun ({currentUser?.displayName})
            </h4>

            {(
              [
                {
                  key: 'push_enabled',
                  label: 'Aktifkan Push Notification',
                  desc: 'Saklar utama notifikasi push untuk akunmu',
                },
                {
                  key: 'notify_new_message',
                  label: 'Notifikasi Pesan Baru',
                  desc: 'Beritahu saat pasanganmu mengirim surat baru',
                },
                {
                  key: 'notify_new_reply',
                  label: 'Notifikasi Balasan',
                  desc: 'Beritahu saat ada balasan baru di percakapan',
                },
                {
                  key: 'notify_unread_reminder',
                  label: 'Pengingat Pesan Belum Dibaca (Opsional)',
                  desc: 'Pengingat lembut sesekali jika ada pesan yang belum terbaca',
                },
              ] as const
            ).map((item) => (
              <label
                key={item.key}
                className="flex items-center justify-between gap-3 py-1.5 cursor-pointer select-none"
              >
                <div className="min-w-0">
                  <p className="text-xs font-medium text-[#493D45] dark:text-[#FAF0EC]">
                    {item.label}
                  </p>
                  <p className="text-[11px] text-[#7F7078] dark:text-[#B9A7B0]">
                    {item.desc}
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={prefs[item.key]}
                  onChange={() => handleTogglePref(item.key)}
                  className="w-4 h-4 accent-[#D97E9C] cursor-pointer shrink-0"
                />
              </label>
            ))}
          </section>

          {/* 3. Multi-Device Management */}
          <section className="pt-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-semibold text-[#493D45] dark:text-[#FAF0EC]">
                Perangkat Terdaftar ({devices.length})
              </h4>
            </div>

            {devices.length === 0 ? (
              <p className="text-xs text-[#7F7078] dark:text-[#B9A7B0] py-2">
                Belum ada perangkat yang terdaftar untuk push notification.
              </p>
            ) : (
              <div className="space-y-2">
                {devices.map((device) => {
                  const isThisDevice = device.device_id === currentDeviceId;
                  const isMobile =
                    device.platform.includes('Android') || device.platform.includes('iPhone');
                  return (
                    <div
                      key={device.device_id}
                      className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-[#FFFDF9] dark:bg-[#1B151A] border border-[#EFE5DA] dark:border-white/10"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-8 h-8 rounded-xl bg-[#F8DDE5]/70 dark:bg-[#E99BB4]/15 text-[#D97E9C] dark:text-[#F2AEC4] flex items-center justify-center shrink-0">
                          {isMobile ? (
                            <Smartphone className="w-4 h-4" />
                          ) : (
                            <Laptop className="w-4 h-4" />
                          )}
                        </span>
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-[#493D45] dark:text-[#FAF0EC] truncate">
                            {device.platform} · {device.browser}
                            {isThisDevice && (
                              <span className="ml-1.5 text-[10px] font-semibold text-[#D97E9C] dark:text-[#F2AEC4]">
                                (Perangkat ini)
                              </span>
                            )}
                          </p>
                          <p className="text-[11px] text-[#7F7078] dark:text-[#B9A7B0] tabular-nums">
                            Aktif {formatLastActive(device.last_active_at)}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <input
                          type="checkbox"
                          checked={device.notification_enabled}
                          onChange={() => handleToggleDevice(device)}
                          aria-label={`Aktifkan notifikasi untuk ${device.platform} ${device.browser}`}
                          className="w-4 h-4 accent-[#D97E9C] cursor-pointer"
                        />
                        <button
                          type="button"
                          onClick={() => handleRemoveDevice(device.device_id)}
                          aria-label={`Hapus perangkat ${device.platform}`}
                          className="w-7 h-7 rounded-full flex items-center justify-center text-[#7F7078] hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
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
            Selesai
          </motion.button>
        </div>
      </div>
    </GlassOverlay>
  );
};
