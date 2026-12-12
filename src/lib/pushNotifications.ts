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
import { app, auth, db, firebaseVapidKey, webPushVapidPublicKey } from '../firebase.js';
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

export interface WebPushSubscriptionRecord {
  device_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  platform: string;
  device_name: string;
  created_at: string;
  updated_at: string;
  last_active_at: string;
  is_active: boolean;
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
  deviceName: string;
  isIOS: boolean;
  isAndroid: boolean;
  isStandalonePWA: boolean;
  isPushApiAvailable: boolean;
  permission: NotificationPermission | 'unsupported';
  vapidConfigured: boolean;
  webPushVapidConfigured: boolean;
}

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  push_enabled: true,
  notify_new_message: true,
  notify_new_reply: true,
  notify_unread_reminder: false,
};

const DEVICE_ID_STORAGE_KEY = 'ruang_aman_device_id';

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

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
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
      deviceName: 'Desktop Browser',
      isIOS: false,
      isAndroid: false,
      isStandalonePWA: false,
      isPushApiAvailable: false,
      permission: 'unsupported',
      vapidConfigured: Boolean(firebaseVapidKey),
      webPushVapidConfigured: Boolean(webPushVapidPublicKey),
    };
  }

  const ua = navigator.userAgent || '';
  const isIOS =
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);

  let platform = 'desktop';
  if (isIOS) platform = 'ios';
  else if (isAndroid) platform = 'android';
  else if (/Mac/i.test(ua)) platform = 'macos';
  else if (/Win/i.test(ua)) platform = 'windows';
  else if (/Linux/i.test(ua)) platform = 'linux';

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

  const deviceName = isIOS
    ? isStandalonePWA
      ? 'iPhone (Home Screen Web App)'
      : 'iPhone (Safari)'
    : isAndroid
      ? isStandalonePWA
        ? `Android PWA (${browser})`
        : `Android (${browser})`
      : `${platform.toUpperCase()} (${browser})`;

  const isPushApiAvailable =
    'Notification' in window &&
    'serviceWorker' in navigator &&
    'PushManager' in window;

  const permission: NotificationPermission | 'unsupported' =
    'Notification' in window ? Notification.permission : 'unsupported';

  return {
    platform: isIOS && isStandalonePWA ? 'ios-pwa' : platform,
    browser,
    deviceName,
    isIOS,
    isAndroid,
    isStandalonePWA,
    isPushApiAvailable,
    permission,
    vapidConfigured: Boolean(firebaseVapidKey),
    webPushVapidConfigured: Boolean(webPushVapidPublicKey),
  };
}

/**
 * Ensures the unified Service Worker `/sw.js` is registered and active.
 */
async function getReadyServiceWorkerRegistration(): Promise<ServiceWorkerRegistration> {
  if (!('serviceWorker' in navigator)) {
    throw new Error('Browser ini belum mendukung Service Worker untuk push notification.');
  }
  const existing = await navigator.serviceWorker.getRegistration('/sw.js');
  if (!existing) {
    await navigator.serviceWorker.register('/sw.js', { scope: '/' });
  }
  return navigator.serviceWorker.ready;
}

function uint8ArraysEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

/**
 * Subscribes the current browser/PWA using the standard Web Push API (RFC 8291 + VAPID)
 * and saves the subscription directly to Firestore `users/{user_id}/push_subscriptions/{device_id}`.
 * Automatically replaces any stale subscription bound to a different VAPID key (fixes 403 VapidPkHashMismatch).
 */
async function subscribeStandardWebPush(
  user: AppUser,
  swRegistration: ServiceWorkerRegistration,
  envInfo: DeviceEnvironmentInfo
): Promise<{ subscribed: boolean; deviceId: string }> {
  if (!webPushVapidPublicKey) {
    throw new Error('VAPID Public Key Web Push belum dikonfigurasi.');
  }

  const expectedKey = urlBase64ToUint8Array(webPushVapidPublicKey);
  let subscription = await swRegistration.pushManager.getSubscription();

  if (subscription) {
    const existingKeyBuf = subscription.options?.applicationServerKey;
    const keyMatches =
      existingKeyBuf instanceof ArrayBuffer &&
      uint8ArraysEqual(new Uint8Array(existingKeyBuf), expectedKey);

    if (!keyMatches) {
      await subscription.unsubscribe().catch(() => {});
      subscription = null;
    }
  }

  if (!subscription) {
    subscription = await swRegistration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: expectedKey,
    });
  }

  const json = subscription.toJSON();
  const endpoint = json.endpoint || subscription.endpoint;
  const p256dh = json.keys?.p256dh || '';
  const authSecret = json.keys?.auth || '';

  if (!endpoint || !p256dh || !authSecret) {
    throw new Error('Gagal membaca endpoint dan encryption keys dari Push Subscription.');
  }

  const deviceId = getOrCreateDeviceId();
  const subRef = doc(db, 'users', user.uid, 'push_subscriptions', deviceId);
  const existing = await getDoc(subRef);

  if (existing.exists()) {
    await updateDoc(subRef, {
      endpoint,
      p256dh,
      auth: authSecret,
      platform: envInfo.platform.slice(0, 64),
      device_name: envInfo.deviceName.slice(0, 128),
      updated_at: serverTimestamp(),
      last_active_at: serverTimestamp(),
      is_active: true,
    });
  } else {
    await setDoc(subRef, {
      endpoint,
      p256dh,
      auth: authSecret,
      platform: envInfo.platform.slice(0, 64),
      device_name: envInfo.deviceName.slice(0, 128),
      created_at: serverTimestamp(),
      updated_at: serverTimestamp(),
      last_active_at: serverTimestamp(),
      is_active: true,
    });
  }

  return { subscribed: true, deviceId };
}

/**
 * Requests Notification permission via explicit user button interaction,
 * registers standard Web Push subscription (prioritized for iPhone iOS 26 Home Screen Web App),
 * keeps Android/Desktop FCM token registration working, and dispatches a real test notification.
 */
export async function enablePushNotificationsForDevice(
  user: AppUser
): Promise<{ deviceId: string; permission: NotificationPermission; testPushSent: boolean }> {
  const envInfo = detectDeviceEnvironment();

  if (envInfo.isIOS && !envInfo.isStandalonePWA) {
    throw new Error(
      'Di iPhone (iOS 26), tambahkan Ruang Aman ke Home Screen terlebih dahulu lewat Safari → Share → Add to Home Screen dengan opsi "Open as Web App" aktif, lalu buka dari ikon Home Screen.'
    );
  }

  if (!envInfo.isPushApiAvailable) {
    throw new Error('Browser atau perangkat ini belum mendukung Web Push Notification.');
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
  const deviceId = getOrCreateDeviceId();

  // 1. Standard Web Push Protocol subscription (works natively on iOS 26 PWA, Android Chrome, and Desktop)
  // NOTE: Do NOT call Firebase getToken() with a different VAPID key on the same /sw.js registration,
  // as a Service Worker can only hold one PushSubscription bound to one VAPID applicationServerKey.
  let webPushSubscribed = false;
  if (webPushVapidPublicKey) {
    await subscribeStandardWebPush(user, swRegistration, envInfo);
    webPushSubscribed = true;
  } else if (!envInfo.isIOS && firebaseVapidKey) {
    // Fallback to FCM only when standard Web Push VAPID key is not configured
    const supported = await isMessagingSupported().catch(() => false);
    if (supported) {
      const messaging = getMessaging(app);
      const fcmToken = await getToken(messaging, {
        vapidKey: firebaseVapidKey,
        serviceWorkerRegistration: swRegistration,
      });

      if (fcmToken) {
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
      }
    }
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

  // 3. Send real Web Push test notification so user immediately confirms it works
  let testPushSent = false;
  if (webPushSubscribed) {
    try {
      const testRes = await sendTestPushToCurrentDevice();
      testPushSent = testRes.success;
    } catch {
      testPushSent = false;
    }
  }

  return { deviceId, permission, testPushSent };
}

/**
 * Sends a real Web Push test notification to the current device via `/api/push/test`.
 */
export async function sendTestPushToCurrentDevice(): Promise<{ success: boolean; error?: string }> {
  const firebaseUser = auth.currentUser;
  if (!firebaseUser) {
    throw new Error('Sesi autentikasi tidak ditemukan.');
  }
  const idToken = await firebaseUser.getIdToken();
  const deviceId = getOrCreateDeviceId();

  const res = await fetch('/api/push/test', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ deviceId }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Gagal mengirim notifikasi percobaan.');
  }
  return { success: Boolean(data.success), error: data.error };
}

/**
 * Silently refreshes the current device's Web Push subscription & FCM token on app start
 * (or when Service Worker reports `PUSH_SUBSCRIPTION_CHANGED`) if permission is already granted.
 */
export async function refreshCurrentDevicePushRegistration(user: AppUser): Promise<void> {
  const envInfo = detectDeviceEnvironment();
  if (!envInfo.isPushApiAvailable || envInfo.permission !== 'granted') {
    return;
  }

  try {
    const swRegistration = await getReadyServiceWorkerRegistration();
    const deviceId = getOrCreateDeviceId();

    // Refresh Standard Web Push subscription if already subscribed (re-subscribes if VAPID key changed)
    if (webPushVapidPublicKey) {
      const existingSub = await swRegistration.pushManager.getSubscription();
      if (existingSub) {
        await subscribeStandardWebPush(user, swRegistration, envInfo).catch(() => {});
      }
    } else if (!envInfo.isIOS && firebaseVapidKey) {
      const deviceRef = doc(db, 'users', user.uid, 'devices', deviceId);
      const snap = await getDoc(deviceRef);
      if (snap.exists() && snap.data().notification_enabled !== false) {
        const supported = await isMessagingSupported().catch(() => false);
        if (supported) {
          const messaging = getMessaging(app);
          const token = await getToken(messaging, {
            vapidKey: firebaseVapidKey,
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
        }
      }
    }
  } catch {
    // Non-fatal background refresh
  }
}

/**
 * On logout: deactivates ONLY the current device's Web Push subscription and FCM device record,
 * leaving all other devices registered to this account untouched.
 */
export async function deactivateCurrentDeviceOnLogout(user: AppUser | null): Promise<void> {
  if (!user) return;
  const deviceId = getOrCreateDeviceId();

  try {
    const firebaseUser = auth.currentUser;
    if (firebaseUser) {
      const idToken = await firebaseUser.getIdToken();
      await fetch('/api/push/web-unsubscribe', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ deviceId }),
      }).catch(() => {});
    }
  } catch {
    // Never block logout
  }

  try {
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

export async function setWebPushSubscriptionActive(
  user: AppUser,
  deviceId: string,
  isActive: boolean
): Promise<void> {
  const subRef = doc(db, 'users', user.uid, 'push_subscriptions', deviceId);
  await updateDoc(subRef, {
    is_active: isActive,
    updated_at: serverTimestamp(),
    last_active_at: serverTimestamp(),
  });
}

export async function removeWebPushSubscription(
  user: AppUser,
  deviceId: string
): Promise<void> {
  const subRef = doc(db, 'users', user.uid, 'push_subscriptions', deviceId);
  await deleteDoc(subRef);
}

export function subscribeUserWebPushSubscriptions(
  user: AppUser,
  onUpdate: (subs: WebPushSubscriptionRecord[]) => void
): Unsubscribe {
  return onSnapshot(
    collection(db, 'users', user.uid, 'push_subscriptions'),
    (snapshot) => {
      const subs: WebPushSubscriptionRecord[] = snapshot.docs
        .map((d) => {
          const data = d.data();
          return {
            device_id: d.id,
            endpoint: String(data.endpoint || ''),
            p256dh: String(data.p256dh || ''),
            auth: String(data.auth || ''),
            platform: String(data.platform || 'web'),
            device_name: String(data.device_name || 'Perangkat Web'),
            created_at: timestampToIso(data.created_at),
            updated_at: timestampToIso(data.updated_at || data.created_at),
            last_active_at: timestampToIso(data.last_active_at || data.updated_at || data.created_at),
            is_active: data.is_active !== false,
          };
        })
        .sort(
          (a, b) =>
            new Date(b.last_active_at).getTime() - new Date(a.last_active_at).getTime()
        );
      onUpdate(subs);
    },
    () => {
      onUpdate([]);
    }
  );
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
 * and dispatch real Web Push (iOS 26) + FCM push notifications to all active devices of the recipient.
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
