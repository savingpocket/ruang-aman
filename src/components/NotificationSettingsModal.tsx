import React, { useEffect, useState, useMemo } from 'react';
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
  Send,
} from 'lucide-react';
import { GlassOverlay } from './GlassOverlay.js';
import {
  detectDeviceEnvironment,
  getOrCreateDeviceId,
  enablePushNotificationsForDevice,
  sendTestPushToCurrentDevice,
  subscribeUserDevices,
  subscribeUserWebPushSubscriptions,
  subscribeNotificationPreferences,
  saveNotificationPreferences,
  setDeviceNotificationEnabled,
  removeRegisteredDevice,
  setWebPushSubscriptionActive,
  removeWebPushSubscription,
  DEFAULT_NOTIFICATION_PREFERENCES,
  type UserDeviceRecord,
  type WebPushSubscriptionRecord,
  type NotificationPreferences,
} from '../lib/pushNotifications.js';
import type { AppUser } from '../lib/conversationService.js';
import { SPRING_TACTILE } from '../lib/motion.js';

interface NotificationSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: AppUser | null;
}

interface UnifiedDeviceItem {
  device_id: string;
  label: string;
  platform: string;
  last_active_at: string;
  enabled: boolean;
  hasWebPush: boolean;
  hasFcm: boolean;
}

export const NotificationSettingsModal: React.FC<NotificationSettingsModalProps> = ({
  isOpen,
  onClose,
  currentUser,
}) => {
  const [devices, setDevices] = useState<UserDeviceRecord[]>([]);
  const [webSubs, setWebSubs] = useState<WebPushSubscriptionRecord[]>([]);
  const [prefs, setPrefs] = useState<NotificationPreferences>(DEFAULT_NOTIFICATION_PREFERENCES);
  const [isEnabling, setIsEnabling] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const envInfo = detectDeviceEnvironment();
  const currentDeviceId = getOrCreateDeviceId();

  useEffect(() => {
    if (!isOpen || !currentUser) return;

    const unsubDevices = subscribeUserDevices(currentUser, setDevices);
    const unsubWebSubs = subscribeUserWebPushSubscriptions(currentUser, setWebSubs);
    const unsubPrefs = subscribeNotificationPreferences(currentUser, setPrefs);

    return () => {
      unsubDevices();
      unsubWebSubs();
      unsubPrefs();
    };
  }, [isOpen, currentUser]);

  // Merge Web Push subscriptions and FCM devices per device_id so each physical device appears once
  const unifiedDevices = useMemo<UnifiedDeviceItem[]>(() => {
    const map = new Map<string, UnifiedDeviceItem>();

    for (const sub of webSubs) {
      map.set(sub.device_id, {
        device_id: sub.device_id,
        label: sub.device_name,
        platform: sub.platform,
        last_active_at: sub.last_active_at,
        enabled: sub.is_active,
        hasWebPush: true,
        hasFcm: false,
      });
    }

    for (const dev of devices) {
      const existing = map.get(dev.device_id);
      if (existing) {
        existing.hasFcm = true;
        existing.enabled = existing.enabled || dev.notification_enabled;
      } else {
        map.set(dev.device_id, {
          device_id: dev.device_id,
          label: `${dev.platform} · ${dev.browser}`,
          platform: dev.platform,
          last_active_at: dev.last_active_at,
          enabled: dev.notification_enabled,
          hasWebPush: false,
          hasFcm: true,
        });
      }
    }

    return Array.from(map.values()).sort(
      (a, b) => new Date(b.last_active_at).getTime() - new Date(a.last_active_at).getTime()
    );
  }, [devices, webSubs]);

  const currentDeviceRecord = unifiedDevices.find((d) => d.device_id === currentDeviceId);
  const isCurrentDeviceActive =
    envInfo.permission === 'granted' && Boolean(currentDeviceRecord?.enabled);

  const handleEnableThisDevice = async () => {
    if (!currentUser || isEnabling) return;
    setIsEnabling(true);
    setFeedback(null);
    try {
      const res = await enablePushNotificationsForDevice(currentUser);
      setFeedback({
        type: 'success',
        text: res.testPushSent
          ? 'Notifikasi aktif! Notifikasi percobaan sudah dikirim ke perangkat ini.'
          : 'Notifikasi aktif untuk perangkat ini. Kamu akan menerima pemberitahuan pesan baru dan balasan secara langsung.',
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

  const handleSendTestPush = async () => {
    if (isTesting) return;
    setIsTesting(true);
    setFeedback(null);
    try {
      const res = await sendTestPushToCurrentDevice();
      if (res.success) {
        setFeedback({
          type: 'success',
          text: 'Notifikasi percobaan terkirim! Cek banner atau Lock Screen perangkatmu.',
        });
      } else {
        setFeedback({
          type: 'error',
          text: res.error || 'Notifikasi percobaan belum terkirim.',
        });
      }
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal mengirim notifikasi percobaan.',
      });
    } finally {
      setIsTesting(false);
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

  const handleToggleDevice = async (device: UnifiedDeviceItem) => {
    if (!currentUser) return;
    const nextState = !device.enabled;
    try {
      if (device.hasWebPush) {
        await setWebPushSubscriptionActive(currentUser, device.device_id, nextState);
      }
      if (device.hasFcm) {
        await setDeviceNotificationEnabled(currentUser, device.device_id, nextState);
      }
    } catch {
      // ignore
    }
  };

  const handleRemoveDevice = async (device: UnifiedDeviceItem) => {
    if (!currentUser) return;
    try {
      if (device.hasWebPush) {
        await removeWebPushSubscription(currentUser, device.device_id);
      }
      if (device.hasFcm) {
        await removeRegisteredDevice(currentUser, device.device_id);
      }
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
          {/* 1. Activation & iOS 26 Home Screen Web App Onboarding */}
          <section className="pb-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#493D45] dark:text-[#FAF0EC]">
                Perangkat Ini ({envInfo.deviceName})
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
              Notifikasi Lock Screen hanya menampilkan pemberitahuan privat tanpa isi pesan aslimu. Mematikan notifikasi tidak menghapus pesan atau memengaruhi percakapan.
            </p>

            {/* iOS 26 Safari Onboarding (Shown ONLY when in regular Safari, NEVER when already Home Screen Web App) */}
            {envInfo.isIOS && !envInfo.isStandalonePWA && (
              <div className="p-3.5 rounded-2xl bg-[#DFF2FA]/75 dark:bg-[#5E7C94]/20 text-xs text-[#375B70] dark:text-[#C5E3F2] space-y-2 leading-relaxed">
                <div className="flex items-start gap-2 font-semibold">
                  <Info className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>Pasang ke Home Screen agar Notifikasi iPhone (iOS 26) Berjalan</span>
                </div>
                <ol className="list-decimal list-inside space-y-1 pl-1">
                  <li>Ketuk tombol <strong>Share</strong> di bar bawah Safari.</li>
                  <li>Pilih <strong>Add to Home Screen</strong>.</li>
                  <li>Pastikan opsi <strong>Open as Web App</strong> tetap <strong>aktif</strong>.</li>
                  <li>Ketuk <strong>Add</strong>, lalu buka Ruang Aman dari ikon <strong>Home Screen</strong>.</li>
                  <li>Buka menu ini lagi lalu tekan <strong>Aktifkan Notifikasi</strong> dan izinkan saat iOS meminta.</li>
                </ol>
              </div>
            )}

            {/* Denied Permission Calm Guide */}
            {envInfo.permission === 'denied' && (
              <div className="p-3 rounded-2xl bg-[#FFF0B8]/85 dark:bg-amber-950/45 border border-[#E6D080] dark:border-amber-700/40 text-xs text-[#5C4D1D] dark:text-amber-200 flex items-start gap-2 leading-relaxed">
                <BellOff className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  Izin notifikasi saat ini diblokir. Untuk mengaktifkannya kembali, buka <strong>Settings → Notifications → Ruang Aman</strong> (di iPhone) atau pengaturan situs browser, lalu izinkan notifikasi. Semua fitur surat tetap berjalan normal.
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

            {envInfo.permission !== 'denied' && !(envInfo.isIOS && !envInfo.isStandalonePWA) && (
              <div className="flex flex-col sm:flex-row gap-2">
                <motion.button
                  type="button"
                  disabled={isEnabling}
                  whileTap={isEnabling ? undefined : { scale: 0.97 }}
                  transition={SPRING_TACTILE}
                  onClick={handleEnableThisDevice}
                  className="flex-1 min-h-[44px] px-4 rounded-2xl bg-[#D97E9C] hover:bg-[#CC6F8E] text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
                >
                  <Bell className="w-4 h-4" />
                  <span>
                    {isEnabling
                      ? 'Mendaftarkan perangkat...'
                      : isCurrentDeviceActive
                        ? 'Perbarui Registrasi'
                        : 'Aktifkan Notifikasi'}
                  </span>
                </motion.button>

                {isCurrentDeviceActive && currentDeviceRecord?.hasWebPush && (
                  <motion.button
                    type="button"
                    disabled={isTesting}
                    whileTap={isTesting ? undefined : { scale: 0.97 }}
                    transition={SPRING_TACTILE}
                    onClick={handleSendTestPush}
                    className="min-h-[44px] px-4 rounded-2xl bg-[#F8DDE5] dark:bg-[#E99BB4]/20 text-[#493D45] dark:text-[#FAF0EC] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{isTesting ? 'Mengirim...' : 'Uji Notifikasi'}</span>
                  </motion.button>
                )}
              </div>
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
            <h4 className="text-xs font-semibold text-[#493D45] dark:text-[#FAF0EC]">
              Perangkat Terdaftar ({unifiedDevices.length})
            </h4>

            {unifiedDevices.length === 0 ? (
              <p className="text-xs text-[#7F7078] dark:text-[#B9A7B0] py-2">
                Belum ada perangkat yang terdaftar untuk push notification.
              </p>
            ) : (
              <div className="space-y-2">
                {unifiedDevices.map((device) => {
                  const isThisDevice = device.device_id === currentDeviceId;
                  const isMobile =
                    device.platform.toLowerCase().includes('ios') ||
                    device.platform.toLowerCase().includes('android');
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
                            {device.label}
                            {isThisDevice && (
                              <span className="ml-1.5 text-[10px] font-semibold text-[#D97E9C] dark:text-[#F2AEC4]">
                                (Perangkat ini)
                              </span>
                            )}
                          </p>
                          <p className="text-[11px] text-[#7F7078] dark:text-[#B9A7B0] tabular-nums">
                            {device.hasWebPush ? 'Web Push' : 'FCM'} · Aktif{' '}
                            {formatLastActive(device.last_active_at)}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <input
                          type="checkbox"
                          checked={device.enabled}
                          onChange={() => handleToggleDevice(device)}
                          aria-label={`Aktifkan notifikasi untuk ${device.label}`}
                          className="w-4 h-4 accent-[#D97E9C] cursor-pointer"
                        />
                        <button
                          type="button"
                          onClick={() => handleRemoveDevice(device)}
                          aria-label={`Hapus perangkat ${device.label}`}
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
