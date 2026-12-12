import fs from 'node:fs';
import { initializeApp, getApps, cert, applicationDefault, type App } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';
import { sendStandardWebPush } from './webPush.js';

export type PushNotificationType = 'NEW_MESSAGE' | 'NEW_REPLY' | 'UNREAD_REMINDER';

export interface PrivacySafePushPayload {
  title: string;
  body: string;
  data: {
    type: PushNotificationType;
    notification_id: string;
    conversation_id: string;
    message_id: string;
    title: string;
    body: string;
    url: string;
  };
}

export interface PushDispatchResult {
  dispatched: boolean;
  configured: boolean;
  skipped?: boolean;
  reason?: string;
  notificationId?: string;
  targetDevices?: number;
  successCount?: number;
  failureCount?: number;
  cleanedInvalidTokens?: number;
}

const INVALID_TOKEN_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
  'messaging/mismatched-credential',
]);

let adminAppInstance: App | null = null;
let adminInitAttempted = false;

/**
 * Checks whether server-side Firebase Admin credentials are available.
 * NEVER exposes private keys or credentials to clients.
 */
export function isFirebaseAdminConfigured(): boolean {
  return Boolean(
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON ||
      process.env.GOOGLE_APPLICATION_CREDENTIALS
  );
}

export function getFirebaseAdminApp(): App | null {
  if (adminAppInstance) return adminAppInstance;
  if (adminInitAttempted) return null;
  adminInitAttempted = true;

  const existingApps = getApps();
  if (existingApps.length > 0) {
    adminAppInstance = existingApps[0]!;
    return adminAppInstance;
  }

  try {
    const rawJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    if (rawJson && rawJson.trim().length > 0) {
      const parsed = JSON.parse(rawJson);
      adminAppInstance = initializeApp({
        credential: cert(parsed),
        projectId: parsed.project_id || process.env.VITE_FIREBASE_PROJECT_ID || 'ruang-aman-1bc19',
      });
      return adminAppInstance;
    }

    if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
      adminAppInstance = initializeApp({
        credential: applicationDefault(),
        projectId: process.env.VITE_FIREBASE_PROJECT_ID || 'ruang-aman-1bc19',
      });
      return adminAppInstance;
    }
  } catch {
    adminAppInstance = null;
  }

  return null;
}

/**
 * Builds a strictly privacy-safe notification payload.
 * NEVER includes private message content or emotion tags.
 */
export function buildPrivacySafePushPayload(params: {
  type: PushNotificationType;
  conversationId: string;
  messageId: string;
  notificationId?: string;
}): PrivacySafePushPayload {
  const { type, conversationId, messageId } = params;
  const notificationId = params.notificationId || `notif_${messageId}`;
  const title = 'Ruang Aman';

  let body = 'Kamu menerima pesan baru.';
  if (type === 'NEW_REPLY') {
    body = 'Kamu mendapatkan balasan baru.';
  } else if (type === 'UNREAD_REMINDER') {
    body = 'Ada pesan yang belum sempat kamu baca.';
  }

  const url = `/?conversation=${encodeURIComponent(conversationId)}`;

  return {
    title,
    body,
    data: {
      type,
      notification_id: notificationId,
      conversation_id: conversationId,
      message_id: messageId,
      title,
      body,
      url,
    },
  };
}

/**
 * Identifies FCM error codes that indicate a stale or invalid device registration token.
 */
export function isInvalidFcmTokenError(code?: string): boolean {
  return Boolean(code && INVALID_TOKEN_CODES.has(code));
}

/**
 * Verifies a Firebase Auth ID token via Google's official Identity Toolkit REST API,
 * avoiding `firebase-admin/auth` -> `jwks-rsa` -> `jose` ERR_REQUIRE_ESM on Vercel.
 */
export async function verifyFirebaseIdToken(
  idToken: string
): Promise<{ uid: string; email: string }> {
  let apiKey = process.env.VITE_FIREBASE_API_KEY || '';
  if (!apiKey) {
    try {
      if (fs.existsSync('./firebase-applet-config.json')) {
        const cfg = JSON.parse(fs.readFileSync('./firebase-applet-config.json', 'utf8'));
        apiKey = cfg.apiKey || '';
      }
    } catch {
      // ignore
    }
  }
  if (!apiKey) {
    throw new Error('Firebase API key tidak ditemukan di server.');
  }

  const res = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
    }
  );

  if (!res.ok) {
    throw new Error('Token autentikasi Firebase tidak valid atau sudah kedaluwarsa.');
  }

  const data = (await res.json()) as {
    users?: Array<{ localId?: string; email?: string }>;
  };
  const user = data.users?.[0];
  if (!user?.localId) {
    throw new Error('Identitas pengguna Firebase tidak ditemukan.');
  }

  return {
    uid: user.localId,
    email: (user.email || '').trim().toLowerCase(),
  };
}

/**
 * Verifies the caller's Firebase ID Token, validates conversation & message ownership in Firestore,
 * enforces idempotency per message_id, checks recipient notification preferences,
 * sends real FCM push notifications to all active recipient devices, and cleans invalid tokens.
 */
export async function dispatchVerifiedFcmPush(params: {
  idToken: string;
  conversationId: string;
  messageId: string;
  type: PushNotificationType;
  senderDeviceId?: string;
}): Promise<PushDispatchResult> {
  const adminApp = getFirebaseAdminApp();
  if (!adminApp) {
    return {
      dispatched: false,
      configured: false,
      skipped: true,
      reason: 'FIREBASE_SERVICE_ACCOUNT_JSON belum dikonfigurasi di server.',
    };
  }

  const dbAdmin = getFirestore(adminApp);
  const messagingAdmin = getMessaging(adminApp);

  // 1. Verify Firebase Auth ID token
  const decoded = await verifyFirebaseIdToken(params.idToken);
  const callerUid = decoded.uid;
  const callerEmail = decoded.email;

  // 2. Validate conversation membership
  const convRef = dbAdmin.collection('conversations').doc(params.conversationId);
  const convSnap = await convRef.get();
  if (!convSnap.exists) {
    throw new Error('Percakapan tidak ditemukan.');
  }

  const convData = convSnap.data() || {};
  const participantIds: string[] = Array.isArray(convData.participant_ids)
    ? convData.participant_ids
    : [];
  const participantEmails: string[] = Array.isArray(convData.participant_emails)
    ? convData.participant_emails.map((e: unknown) => String(e).toLowerCase())
    : [];

  const isCallerParticipant =
    participantIds.includes(callerUid) ||
    (callerEmail.length > 0 && participantEmails.includes(callerEmail));

  if (!isCallerParticipant) {
    throw new Error('Akses ditolak: Pengirim bukan peserta percakapan ini.');
  }

  // 3. Validate message exists, belongs to caller, and is not already READ
  const msgRef = convRef.collection('messages').doc(params.messageId);
  const msgSnap = await msgRef.get();
  if (!msgSnap.exists) {
    throw new Error('Pesan tidak ditemukan di percakapan ini.');
  }

  const msgData = msgSnap.data() || {};
  if (msgData.sender_id !== callerUid) {
    throw new Error('Akses ditolak: Pengirim tidak cocok dengan pemilik pesan.');
  }
  if (msgData.status === 'READ' || msgData.read_at != null) {
    return {
      dispatched: false,
      configured: true,
      skipped: true,
      reason: 'already_read',
    };
  }

  // 4. Resolve recipient UID (must be the other participant of the same conversation)
  let recipientUid = participantIds.find((uid) => uid !== callerUid) || '';
  const recipientEmail =
    participantEmails.find((email) => email !== callerEmail) ||
    String(msgData.recipient_email || '').toLowerCase();

  if (!recipientUid && recipientEmail) {
    const userQuery = await dbAdmin
      .collection('users')
      .where('email', '==', recipientEmail)
      .limit(1)
      .get();
    if (!userQuery.empty) {
      recipientUid = userQuery.docs[0].id;
    }
  }

  if (!recipientUid || recipientUid === callerUid) {
    return {
      dispatched: false,
      configured: true,
      skipped: true,
      reason: 'recipient_not_registered_yet',
    };
  }

  // 5. Idempotency guard per message_id (+ type) via pushDeliveries collection
  const deliveryKey =
    params.type === 'UNREAD_REMINDER'
      ? `reminder_${params.messageId}`
      : `msg_${params.messageId}`;
  const deliveryRef = dbAdmin.collection('pushDeliveries').doc(deliveryKey);

  const claimed = await dbAdmin.runTransaction(async (tx) => {
    const existing = await tx.get(deliveryRef);
    if (existing.exists) {
      return false;
    }
    tx.set(deliveryRef, {
      delivery_key: deliveryKey,
      message_id: params.messageId,
      conversation_id: params.conversationId,
      sender_id: callerUid,
      recipient_id: recipientUid,
      type: params.type,
      status: 'PROCESSING',
      created_at: FieldValue.serverTimestamp(),
    });
    return true;
  });

  if (!claimed) {
    return {
      dispatched: false,
      configured: true,
      skipped: true,
      reason: 'duplicate_prevented',
    };
  }

  // 6. Check recipient notification preferences
  const prefSnap = await dbAdmin
    .collection('users')
    .doc(recipientUid)
    .collection('settings')
    .doc('notifications')
    .get();

  const prefs = prefSnap.exists
    ? prefSnap.data() || {}
    : {
        push_enabled: true,
        notify_new_message: true,
        notify_new_reply: true,
        notify_unread_reminder: false,
      };

  const isAllowedByPrefs =
    prefs.push_enabled !== false &&
    ((params.type === 'NEW_MESSAGE' && prefs.notify_new_message !== false) ||
      (params.type === 'NEW_REPLY' && prefs.notify_new_reply !== false) ||
      (params.type === 'UNREAD_REMINDER' && prefs.notify_unread_reminder === true));

  if (!isAllowedByPrefs) {
    await deliveryRef.update({
      status: 'SKIPPED_PREFS',
      updated_at: FieldValue.serverTimestamp(),
    });
    return {
      dispatched: false,
      configured: true,
      skipped: true,
      reason: 'disabled_by_recipient_preferences',
    };
  }

  // 7. Build strictly privacy-safe payload (shared by Standard Web Push & FCM)
  const payload = buildPrivacySafePushPayload({
    type: params.type,
    conversationId: params.conversationId,
    messageId: params.messageId,
  });

  // 8A. Standard Web Push Protocol delivery (Prioritized for iPhone iOS 26 Home Screen Web App & Web Push subscribers)
  const webSubsSnap = await dbAdmin
    .collection('users')
    .doc(recipientUid)
    .collection('push_subscriptions')
    .where('is_active', '==', true)
    .get();

  const notifiedDeviceIds = new Set<string>();
  let webPushSuccessCount = 0;
  let webPushFailureCount = 0;
  let cleanedInvalidTokens = 0;

  for (const subDoc of webSubsSnap.docs) {
    if (params.senderDeviceId && subDoc.id === params.senderDeviceId) continue;
    const subData = subDoc.data();
    const endpoint = typeof subData.endpoint === 'string' ? subData.endpoint.trim() : '';
    const p256dh = typeof subData.p256dh === 'string' ? subData.p256dh.trim() : '';
    const authKey = typeof subData.auth === 'string' ? subData.auth.trim() : '';
    if (!endpoint || !p256dh || !authKey) continue;

    const outcome = await sendStandardWebPush(
      { endpoint, p256dh, auth: authKey },
      {
        title: payload.title,
        body: payload.body,
        data: payload.data,
      }
    );

    if (outcome.success) {
      webPushSuccessCount++;
      notifiedDeviceIds.add(subDoc.id);
    } else {
      webPushFailureCount++;
      if (outcome.expired) {
        await subDoc.ref.update({
          is_active: false,
          updated_at: FieldValue.serverTimestamp(),
        });
        cleanedInvalidTokens++;
      }
    }
  }

  // 8B. FCM Multicast delivery for Android/Desktop devices not already notified via Web Push
  const devicesSnap = await dbAdmin
    .collection('users')
    .doc(recipientUid)
    .collection('devices')
    .where('notification_enabled', '==', true)
    .get();

  const tokenEntries: Array<{ deviceId: string; token: string }> = [];
  const seenTokens = new Set<string>();

  devicesSnap.forEach((deviceDoc) => {
    const d = deviceDoc.data();
    const token = typeof d.fcm_token === 'string' ? d.fcm_token.trim() : '';
    if (!token || seenTokens.has(token)) return;
    if (params.senderDeviceId && deviceDoc.id === params.senderDeviceId) return;
    if (notifiedDeviceIds.has(deviceDoc.id)) return;
    seenTokens.add(token);
    tokenEntries.push({ deviceId: deviceDoc.id, token });
  });

  const totalTargetDevices = webPushSuccessCount + webPushFailureCount + tokenEntries.length;

  if (totalTargetDevices === 0) {
    await deliveryRef.update({
      status: 'NO_ACTIVE_DEVICES',
      updated_at: FieldValue.serverTimestamp(),
    });
    return {
      dispatched: false,
      configured: true,
      skipped: true,
      reason: 'no_active_recipient_devices',
      targetDevices: 0,
    };
  }

  let fcmSuccessCount = 0;
  let fcmFailureCount = 0;

  if (tokenEntries.length > 0) {
    const multicastResponse = await messagingAdmin.sendEachForMulticast({
      tokens: tokenEntries.map((e) => e.token),
      data: payload.data,
      webpush: {
        headers: {
          Urgency: 'high',
          TTL: '86400',
        },
        fcmOptions: {
          link: payload.data.url,
        },
      },
    });

    fcmSuccessCount = multicastResponse.successCount;
    fcmFailureCount = multicastResponse.failureCount;

    // 9. Clean up invalid / unregistered FCM tokens automatically
    const cleanupBatch = dbAdmin.batch();
    let fcmCleaned = 0;

    multicastResponse.responses.forEach((resp, idx) => {
      if (!resp.success && isInvalidFcmTokenError(resp.error?.code)) {
        const stale = tokenEntries[idx];
        if (stale) {
          const staleRef = dbAdmin
            .collection('users')
            .doc(recipientUid)
            .collection('devices')
            .doc(stale.deviceId);
          cleanupBatch.delete(staleRef);
          fcmCleaned++;
          cleanedInvalidTokens++;
        }
      }
    });

    if (fcmCleaned > 0) {
      await cleanupBatch.commit();
    }
  }

  const totalSuccess = webPushSuccessCount + fcmSuccessCount;
  const totalFailure = webPushFailureCount + fcmFailureCount;

  await deliveryRef.update({
    status: 'SENT',
    notification_id: payload.data.notification_id,
    target_devices: totalTargetDevices,
    success_count: totalSuccess,
    failure_count: totalFailure,
    web_push_success_count: webPushSuccessCount,
    fcm_success_count: fcmSuccessCount,
    cleaned_invalid_tokens: cleanedInvalidTokens,
    updated_at: FieldValue.serverTimestamp(),
  });

  return {
    dispatched: totalSuccess > 0,
    configured: true,
    notificationId: payload.data.notification_id,
    targetDevices: totalTargetDevices,
    successCount: totalSuccess,
    failureCount: totalFailure,
    cleanedInvalidTokens,
  };
}
