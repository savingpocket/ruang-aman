import fs from 'node:fs';
import * as webPush from 'web-push';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { getFirebaseAdminApp, verifyFirebaseIdToken } from './fcm.js';

export interface StoredWebPushSubscription {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface WebPushSendOutcome {
  success: boolean;
  expired?: boolean;
  statusCode?: number;
  error?: string;
}

let vapidInitialized = false;

function getWebPushVapidPublicKey(): string {
  const fromEnv =
    process.env.WEB_PUSH_VAPID_PUBLIC_KEY || process.env.VITE_WEB_PUSH_VAPID_PUBLIC_KEY || '';
  if (fromEnv.trim().length > 0) return fromEnv.trim();

  try {
    if (fs.existsSync('./firebase-applet-config.json')) {
      const cfg = JSON.parse(fs.readFileSync('./firebase-applet-config.json', 'utf8'));
      if (typeof cfg.webPushVapidPublicKey === 'string' && cfg.webPushVapidPublicKey.trim()) {
        return cfg.webPushVapidPublicKey.trim();
      }
    }
  } catch {
    // ignore
  }
  return '';
}

function getWebPushVapidPrivateKey(): string {
  return (process.env.WEB_PUSH_VAPID_PRIVATE_KEY || '').trim();
}

function getWebPushVapidSubject(): string {
  return (process.env.WEB_PUSH_VAPID_SUBJECT || 'mailto:lulugeminks@gmail.com').trim();
}

export function isWebPushConfigured(): boolean {
  return Boolean(getWebPushVapidPublicKey() && getWebPushVapidPrivateKey());
}

export function isExpiredWebPushStatus(statusCode?: number): boolean {
  return statusCode === 404 || statusCode === 410;
}

function ensureVapidConfigured(): boolean {
  if (vapidInitialized) return true;
  const publicKey = getWebPushVapidPublicKey();
  const privateKey = getWebPushVapidPrivateKey();
  if (!publicKey || !privateKey) return false;

  webPush.setVapidDetails(getWebPushVapidSubject(), publicKey, privateKey);
  vapidInitialized = true;
  return true;
}

/**
 * Sends a standards-compliant RFC 8291 Web Push notification (works natively with Apple iOS 26 APNs Web Push,
 * Android Chrome, Firefox, Edge, and Desktop browsers).
 */
export async function sendStandardWebPush(
  subscription: StoredWebPushSubscription,
  payload: Record<string, unknown>
): Promise<WebPushSendOutcome> {
  if (!ensureVapidConfigured()) {
    return {
      success: false,
      error: 'WEB_PUSH_VAPID_PRIVATE_KEY belum dikonfigurasi di server.',
    };
  }

  try {
    const result = await webPush.sendNotification(
      {
        endpoint: subscription.endpoint,
        keys: {
          p256dh: subscription.p256dh,
          auth: subscription.auth,
        },
      },
      JSON.stringify(payload),
      {
        TTL: 86400,
        urgency: 'high',
      }
    );

    return {
      success: result.statusCode >= 200 && result.statusCode < 300,
      statusCode: result.statusCode,
    };
  } catch (err: unknown) {
    const statusCode =
      typeof err === 'object' && err !== null && 'statusCode' in err
        ? Number((err as { statusCode?: unknown }).statusCode)
        : undefined;
    const bodyText =
      typeof err === 'object' && err !== null && 'body' in err
        ? String((err as { body?: unknown }).body || '').slice(0, 140)
        : '';
    const baseMsg = err instanceof Error ? err.message : 'Web Push delivery failed';
    const message = statusCode
      ? `${baseMsg} (HTTP ${statusCode}${bodyText ? `: ${bodyText}` : ''})`
      : baseMsg;

    return {
      success: false,
      expired: isExpiredWebPushStatus(statusCode) || statusCode === 401 || statusCode === 403,
      statusCode,
      error: message,
    };
  }
}

/**
 * Saves or updates an authenticated user's Web Push subscription under:
 * `users/{user_id}/push_subscriptions/{device_id}`
 */
export async function saveVerifiedWebPushSubscription(params: {
  idToken: string;
  deviceId: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  platform: string;
  deviceName: string;
}): Promise<{ saved: boolean; userId: string; deviceId: string }> {
  const adminApp = getFirebaseAdminApp();
  if (!adminApp) {
    throw new Error('Firebase Admin SDK belum dikonfigurasi di server.');
  }

  const decoded = await verifyFirebaseIdToken(params.idToken);
  const uid = decoded.uid;

  const cleanDeviceId = params.deviceId.trim().slice(0, 128);
  const cleanEndpoint = params.endpoint.trim();
  const cleanP256dh = params.p256dh.trim();
  const cleanAuth = params.auth.trim();
  const cleanPlatform = (params.platform || 'web').trim().slice(0, 64);
  const cleanDeviceName = (params.deviceName || 'Perangkat Web').trim().slice(0, 128);

  if (!cleanDeviceId || !/^https:\/\/.+/.test(cleanEndpoint) || cleanP256dh.length < 16 || cleanAuth.length < 8) {
    throw new Error('Data Web Push subscription tidak valid.');
  }

  const dbAdmin = getFirestore(adminApp);
  const subRef = dbAdmin
    .collection('users')
    .doc(uid)
    .collection('push_subscriptions')
    .doc(cleanDeviceId);

  const existing = await subRef.get();
  if (existing.exists) {
    await subRef.update({
      endpoint: cleanEndpoint,
      p256dh: cleanP256dh,
      auth: cleanAuth,
      platform: cleanPlatform,
      device_name: cleanDeviceName,
      updated_at: FieldValue.serverTimestamp(),
      last_active_at: FieldValue.serverTimestamp(),
      is_active: true,
    });
  } else {
    await subRef.set({
      endpoint: cleanEndpoint,
      p256dh: cleanP256dh,
      auth: cleanAuth,
      platform: cleanPlatform,
      device_name: cleanDeviceName,
      created_at: FieldValue.serverTimestamp(),
      updated_at: FieldValue.serverTimestamp(),
      last_active_at: FieldValue.serverTimestamp(),
      is_active: true,
    });
  }

  // Ensure default notification settings exist
  const prefRef = dbAdmin.collection('users').doc(uid).collection('settings').doc('notifications');
  const prefSnap = await prefRef.get();
  if (!prefSnap.exists) {
    await prefRef.set({
      push_enabled: true,
      notify_new_message: true,
      notify_new_reply: true,
      notify_unread_reminder: false,
      updated_at: FieldValue.serverTimestamp(),
    });
  }

  return { saved: true, userId: uid, deviceId: cleanDeviceId };
}

/**
 * Deactivates ONLY the specified device's Web Push subscription on logout,
 * leaving all other devices registered to this account intact.
 */
export async function deactivateVerifiedWebPushSubscription(params: {
  idToken: string;
  deviceId: string;
}): Promise<{ deactivated: boolean }> {
  const adminApp = getFirebaseAdminApp();
  if (!adminApp) return { deactivated: false };

  const decoded = await verifyFirebaseIdToken(params.idToken);
  const dbAdmin = getFirestore(adminApp);
  const subRef = dbAdmin
    .collection('users')
    .doc(decoded.uid)
    .collection('push_subscriptions')
    .doc(params.deviceId.trim());

  const snap = await subRef.get();
  if (snap.exists) {
    await subRef.update({
      is_active: false,
      updated_at: FieldValue.serverTimestamp(),
      last_active_at: FieldValue.serverTimestamp(),
    });
  }
  return { deactivated: true };
}

/**
 * Sends a real Web Push test notification to the authenticated user's current device
 * to verify iOS 26 Home Screen Web App / browser delivery end-to-end.
 */
export async function sendVerifiedTestWebPush(params: {
  idToken: string;
  deviceId: string;
}): Promise<WebPushSendOutcome> {
  const adminApp = getFirebaseAdminApp();
  if (!adminApp) {
    throw new Error('Firebase Admin SDK belum dikonfigurasi di server.');
  }

  const decoded = await verifyFirebaseIdToken(params.idToken);
  const dbAdmin = getFirestore(adminApp);
  const subRef = dbAdmin
    .collection('users')
    .doc(decoded.uid)
    .collection('push_subscriptions')
    .doc(params.deviceId.trim());

  const snap = await subRef.get();
  if (!snap.exists) {
    throw new Error('Subscription Web Push untuk perangkat ini belum terdaftar.');
  }

  const data = snap.data() || {};
  const outcome = await sendStandardWebPush(
    {
      endpoint: String(data.endpoint || ''),
      p256dh: String(data.p256dh || ''),
      auth: String(data.auth || ''),
    },
    {
      title: 'Ruang Aman',
      body: 'Notifikasi Ruang Aman aktif di perangkat ini.',
      data: {
        type: 'TEST',
        notification_id: `test_${Date.now()}`,
        conversation_id: '',
        message_id: '',
        title: 'Ruang Aman',
        body: 'Notifikasi Ruang Aman aktif di perangkat ini.',
        url: '/',
      },
    }
  );

  if (outcome.expired) {
    await subRef.update({
      is_active: false,
      updated_at: FieldValue.serverTimestamp(),
    });
  }

  return outcome;
}
