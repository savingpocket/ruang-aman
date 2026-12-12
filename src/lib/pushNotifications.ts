import {
  collection,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  serverTimestamp,
  Timestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  getMessaging,
  getToken,
  onMessage,
  isSupported as isMessagingSupported,
  type MessagePayload,
} from 'firebase/messaging';
import { app, auth, db } from '../firebase.js';
import type { AppUser } from './conversationService.js';

export interface UserDeviceRecord {
  device_id: string;
  fcm_token: string;
  platform: string;
  browser: string;
  created_at: string;
  last_active_at: string;
  notification_enabled: boolean;
}

export interface NotificationPreferences {
  push_enabled: boolean;
  notify_new_message: boolean;
  notify_new_reply: boolean;
  notify_unread_reminder: boolean;
  updated_at?: string;
}

export interface DeviceEnvironmentInfo {
  platform: string;
  browser: string;
  isIOS: boolean;
  isAndroid: boolean;
  isStandalonePWA: boolean;
  isPushApiAvailable: boolean;
  permission: NotificationPermission | 'unsupported';
  vapidConfigured: boolean;
}

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  push_enabled: true,
  notify_new_message: true,
  notify_new_reply: true,
  notify_unread_reminder: false,
};

const DEVICE_ID_STORAGE_KEY = 'ruang_aman_device_id';
const env = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env ?? {};

function timestampToIso(value: unknown): string {
  if (!value) return new Date().toISOString();
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (
    typeof value === 'object' &&
    value !== null &&
    'toDate' in value &&
    typeof (value as { toDate: () => Date }).toDate === 'function'
  ) {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof value === 'string') return value;
  return new Date().toISOString();
}

/**
 * Generates or retrieves a stable, non-sensitive per-browser device identifier.
 */
export function getOrCreateDeviceId(): string {
  try {
    const existing = localStorage.getItem(DEVICE_ID_STORAGE_KEY);
    if (existing && existing.length >= 8) return existing;
    const generated =
      'dev_' +
      (typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
        : Math.random().toString(36).substring(2, 12) + Date.now().toString(36));
    localStorage.setItem(DEVICE_ID_STORAGE_KEY, generated);
    return generated;
  } catch {
    return 'dev_' + Date.now().toString(36);
  }
}

export function detectDeviceEnvironment(): DeviceEnvironmentInfo {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      platform: 'Desktop',
      browser: 'Unknown',
      isIOS: false,
      isAndroid: false,
      isStandalonePWA: false,
      isPushApiAvailable: false,
      permission: 'unsupported',
      vapidConfigured: Boolean(env.VITE_FIREBASE_VAPID_KEY),
    };
  }

  const ua = navigator.userAgent || '';
  const isIOS =
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);

  let platform = 'Desktop';
  if (isIOS) platform = 'iPhone / iPad (iOS)';
  else if (isAndroid) platform = 'Android';
  else if (/Mac/i.test(ua)) platform = 'macOS';
  else if (/Win/i.test(ua)) platform = 'Windows';
  else if (/Linux/i.test(ua)) platform = 'Linux';

  let browser = 'Browser';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) browser = 'Chrome';
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';

  const navStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  const isStandalonePWA =
    navStandalone ||
    (typeof window.matchMedia === 'function' &&
      window.matchMedia('(display-mode: standalone)').matches);

  const isPushApiAvailable =
    'Notification' in window &&
    'serviceWorker' in navigator &&
    'PushManager' in window;

  const permission: NotificationPermission | 'unsupported' =
    'Notification' in window ? Notification.permission : 'unsupported';

  return {
    platform,
    browser,
    isIOS,
    isAndroid,
    isStandalonePWA,
    isPushApiAvailable,
    permission,
    vapidConfigured: Boolean(env.VITE_FIREBASE_VAPID_KEY),
  };
}

/**
 * Ensures the unified Service Worker `/sw.js` is registered and ready for FCM.
 */
async function getReadyServiceWorkerRegistration(): Promise<ServiceWorkerRegistration> {
  if (!('serviceWorker' in navigator)) {
    throw new Error('Browser ini belum mendukung Service Worker untuk push notification.');
  }
  const existing = await navigator.serviceWorker.getRegistration('/sw.js');
  if (existing) {
    return existing;
  }
  return navigator.serviceWorker.register('/sw.js', { scope: '/' });
}

/**
 * Requests browser Notification permission (must be triggered by explicit user action),
 * obtains the FCM registration token via unified `/sw.js`, and saves it under
 * `users/{user_id}/devices/{device_id}` in Firestore.
 */
export async function enablePushNotificationsForDevice(
  user: AppUser
): Promise<{ deviceId: string; permission: NotificationPermission }> {
  const envInfo = detectDeviceEnvironment();

  if (envInfo.isIOS && !envInfo.isStandalonePWA) {
    throw new Error(
      'Di iPhone/iPad (iOS 16.4+), instal Ruang Aman ke Home Screen terlebih dahulu melalui tombol Share → Add to Home Screen, lalu aktifkan notifikasi dari aplikasi Home Screen.'
    );
  }

  if (!envInfo.isPushApiAvailable) {
    throw new Error('Browser atau perangkat ini belum mendukung Web Push Notification.');
  }

  const supported = await isMessagingSupported().catch(() => false);
  if (!supported) {
    throw new Error('Firebase Cloud Messaging tidak didukung pada konteks browser ini (pastikan menggunakan HTTPS).');
  }

  const vapidKey = env.VITE_FIREBASE_VAPID_KEY;
  if (!vapidKey) {
    throw new Error(
      'VITE_FIREBASE_VAPID_KEY belum dikonfigurasi. Tambahkan Web Push certificate key dari Firebase Console → Cloud Messaging.'
    );
  }

  const permission =
    Notification.permission === 'granted'
      ? 'granted'
      : await Notification.requestPermission();

  if (permission !== 'granted') {
    throw new Error(
      permission === 'denied'
        ? 'Izin notifikasi ditolak. Kamu bisa mengaktifkannya kembali kapan saja lewat pengaturan situs di browser atau perangkat.'
        : 'Izin notifikasi belum diberikan.'
    );
  }

  const swRegistration = await getReadyServiceWorkerRegistration();
  const messaging = getMessaging(app);
  const fcmToken = await getToken(messaging, {
    vapidKey,
    serviceWorkerRegistration: swRegistration,
  });

  if (!fcmToken) {
    throw new Error('Gagal mendapatkan FCM registration token dari perangkat ini.');
  }

  const deviceId = getOrCreateDeviceId();
  const deviceRef = doc(db, 'users', user.uid, 'devices', deviceId);
  const existingSnap = await getDoc(deviceRef);

  if (existingSnap.exists()) {
    await updateDoc(deviceRef, {
      fcm_token: fcmToken,
      platform: envInfo.platform,
      browser: envInfo.browser,
      last_active_at: serverTimestamp(),
      notification_enabled: true,
    });
  } else {
    await setDoc(deviceRef, {
      device_id: deviceId,
      fcm_token: fcmToken,
      platform: envInfo.platform,
      browser: envInfo.browser,
      created_at: serverTimestamp(),
      last_active_at: serverTimestamp(),
      notification_enabled: true,
    });
  }

  // Ensure notification preferences document exists for this user
  const prefRef = doc(db, 'users', user.uid, 'settings', 'notifications');
  const prefSnap = await getDoc(prefRef);
  if (!prefSnap.exists()) {
    await setDoc(prefRef, {
      ...DEFAULT_NOTIFICATION_PREFERENCES,
      updated_at: serverTimestamp(),
    });
  } else if (prefSnap.data().push_enabled === false) {
    await updateDoc(prefRef, {
      push_enabled: true,
      updated_at: serverTimestamp(),
    });
  }

  return { deviceId, permission };
}

/**
 * Silently refreshes the current device's FCM token & `last_active_at` on app start
 * if notification permission is already granted and this device was previously registered.
 */
export async function refreshCurrentDevicePushRegistration(user: AppUser): Promise<void> {
  const envInfo = detectDeviceEnvironment();
  if (!envInfo.isPushApiAvailable || envInfo.permission !== 'granted' || !envInfo.vapidConfigured) {
    return;
  }

  try {
    const deviceId = getOrCreateDeviceId();
    const deviceRef = doc(db, 'users', user.uid, 'devices', deviceId);
    const snap = await getDoc(deviceRef);
    if (!snap.exists() || snap.data().notification_enabled === false) {
      return;
    }

    const supported = await isMessagingSupported().catch(() => false);
    if (!supported) return;

    const swRegistration = await getReadyServiceWorkerRegistration();
    const messaging = getMessaging(app);
    const token = await getToken(messaging, {
      vapidKey: env.VITE_FIREBASE_VAPID_KEY,
      serviceWorkerRegistration: swRegistration,
    });

    if (token) {
      await updateDoc(deviceRef, {
        fcm_token: token,
        platform: envInfo.platform,
        browser: envInfo.browser,
        last_active_at: serverTimestamp(),
      });
    }
  } catch {
    // Non-fatal background refresh
  }
}

/**
 * On logout: disables push notification registration for ONLY the current device,
 * leaving all other devices registered to this account untouched.
 */
export async function deactivateCurrentDeviceOnLogout(user: AppUser | null): Promise<void> {
  if (!user) return;
  try {
    const deviceId = getOrCreateDeviceId();
    const deviceRef = doc(db, 'users', user.uid, 'devices', deviceId);
    const snap = await getDoc(deviceRef);
    if (snap.exists()) {
      await updateDoc(deviceRef, {
        notification_enabled: false,
        last_active_at: serverTimestamp(),
      });
    }
  } catch {
    // Never block logout
  }
}

export async function setDeviceNotificationEnabled(
  user: AppUser,
  deviceId: string,
  enabled: boolean
): Promise<void> {
  const deviceRef = doc(db, 'users', user.uid, 'devices', deviceId);
  await updateDoc(deviceRef, {
    notification_enabled: enabled,
    last_active_at: serverTimestamp(),
  });
}

export async function removeRegisteredDevice(
  user: AppUser,
  deviceId: string
): Promise<void> {
  const deviceRef = doc(db, 'users', user.uid, 'devices', deviceId);
  await deleteDoc(deviceRef);
}

export function subscribeUserDevices(
  user: AppUser,
  onUpdate: (devices: UserDeviceRecord[]) => void
): Unsubscribe {
  return onSnapshot(
    collection(db, 'users', user.uid, 'devices'),
    (snapshot) => {
      const devices: UserDeviceRecord[] = snapshot.docs
        .map((d) => {
          const data = d.data();
          return {
            device_id: String(data.device_id || d.id),
            fcm_token: String(data.fcm_token || ''),
            platform: String(data.platform || 'Perangkat'),
            browser: String(data.browser || 'Browser'),
            created_at: timestampToIso(data.created_at),
            last_active_at: timestampToIso(data.last_active_at || data.created_at),
            notification_enabled: data.notification_enabled !== false,
          };
        })
        .sort(
          (a, b) =>
            new Date(b.last_active_at).getTime() - new Date(a.last_active_at).getTime()
        );
      onUpdate(devices);
    },
    () => {
      onUpdate([]);
    }
  );
}

export function subscribeNotificationPreferences(
  user: AppUser,
  onUpdate: (prefs: NotificationPreferences) => void
): Unsubscribe {
  const prefRef = doc(db, 'users', user.uid, 'settings', 'notifications');
  return onSnapshot(
    prefRef,
    (snap) => {
      if (!snap.exists()) {
        onUpdate(DEFAULT_NOTIFICATION_PREFERENCES);
        return;
      }
      const data = snap.data();
      onUpdate({
        push_enabled: data.push_enabled !== false,
        notify_new_message: data.notify_new_message !== false,
        notify_new_reply: data.notify_new_reply !== false,
        notify_unread_reminder: data.notify_unread_reminder === true,
        updated_at: data.updated_at ? timestampToIso(data.updated_at) : undefined,
      });
    },
    () => {
      onUpdate(DEFAULT_NOTIFICATION_PREFERENCES);
    }
  );
}

export async function saveNotificationPreferences(
  user: AppUser,
  prefs: NotificationPreferences
): Promise<void> {
  const prefRef = doc(db, 'users', user.uid, 'settings', 'notifications');
  await setDoc(prefRef, {
    push_enabled: Boolean(prefs.push_enabled),
    notify_new_message: Boolean(prefs.notify_new_message),
    notify_new_reply: Boolean(prefs.notify_new_reply),
    notify_unread_reminder: Boolean(prefs.notify_unread_reminder),
    updated_at: serverTimestamp(),
  });
}

/**
 * Triggers the trusted backend server to validate Firestore membership & message ownership
 * and dispatch real FCM push notifications to all active devices of the recipient.
 */
export async function triggerServerPushNotification(params: {
  conversationId: string;
  messageId: string;
  type: 'NEW_MESSAGE' | 'NEW_REPLY' | 'UNREAD_REMINDER';
}): Promise<void> {
  try {
    const firebaseUser = auth.currentUser;
    if (!firebaseUser) return;
    const idToken = await firebaseUser.getIdToken();
    const senderDeviceId = getOrCreateDeviceId();

    await fetch('/api/push/notify', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        conversationId: params.conversationId,
        messageId: params.messageId,
        type: params.type,
        senderDeviceId,
      }),
    });
  } catch {
    // Non-fatal: message is already permanently saved in Firestore
  }
}

/**
 * Subscribes to foreground FCM messages when supported by the browser.
 */
export async function subscribeForegroundFcm(
  callback: (payload: MessagePayload) => void
): Promise<Unsubscribe> {
  try {
    const supported = await isMessagingSupported();
    if (!supported) return () => {};
    const messaging = getMessaging(app);
    return onMessage(messaging, callback);
  } catch {
    return () => {};
  }
}
