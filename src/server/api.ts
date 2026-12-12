import { Router, type Request, type Response, type NextFunction } from 'express';
import { secureStore, INITIAL_USERS, type UserProfile } from './storage.ts';
import {
  dispatchVerifiedFcmPush,
  isFirebaseAdminConfigured,
  type PushNotificationType,
} from './fcm.ts';
import {
  isWebPushConfigured,
  saveVerifiedWebPushSubscription,
  deactivateVerifiedWebPushSubscription,
  sendVerifiedTestWebPush,
} from './webPush.ts';

export const apiRouter = Router();

export interface AuthenticatedRequest extends Request {
  user?: UserProfile;
}

export function authMiddleware(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader) {
    return res.status(401).json({ error: 'Sesi tidak ditemukan. Silakan masuk terlebih dahulu.' });
  }

  const token = authHeader.replace(/^Bearer\s+/i, '').trim();

  let user: UserProfile | undefined;
  if (
    token === 'sender-token' ||
    token === 'sender-user-id' ||
    token === 'lulugeminks@gmail.com'
  ) {
    user = INITIAL_USERS['sender-user-id'];
  } else if (
    token === 'alika-token' ||
    token === 'alika-user-id' ||
    token === 'alikahumairah04@gmail.com'
  ) {
    user = INITIAL_USERS['alika-user-id'];
  } else {
    user = secureStore.getUser(token);
  }

  if (!user) {
    return res
      .status(401)
      .json({ error: 'Identitas pengguna tidak valid atau tidak diizinkan di Ruang Aman.' });
  }

  req.user = user;
  next();
}

// 1. Health & Security Configuration Info
apiRouter.get('/health', (_req: Request, res: Response) => {
  res.json({
    status: 'healthy',
    app: 'Ruang Aman 💌',
    mode: 'two-way-async-messaging',
    encryption: 'AES-256-GCM',
    timestamp: new Date().toISOString(),
  });
});

// 2. Firebase Connection Status
apiRouter.get('/firebase/config', async (_req: Request, res: Response) => {
  let isConfigured = false;
  let projectId = process.env.VITE_FIREBASE_PROJECT_ID || 'ruang-aman-local';
  let databaseId = '(default)';

  if (process.env.VITE_FIREBASE_PROJECT_ID && process.env.VITE_FIREBASE_API_KEY) {
    isConfigured = true;
  } else {
    try {
      const fs = await import('node:fs');
      if (fs.existsSync('./firebase-applet-config.json')) {
        const cfg = JSON.parse(fs.readFileSync('./firebase-applet-config.json', 'utf8'));
        if (cfg.projectId && cfg.projectId !== 'remixed-project-id') {
          isConfigured = true;
          projectId = cfg.projectId;
          databaseId = cfg.firestoreDatabaseId || '(default)';
        }
      }
    } catch {
      // fallback
    }
  }

  res.json({
    connected: isConfigured,
    mode: isConfigured ? 'live-firebase' : 'self-contained-secure-vault',
    projectId,
    databaseId,
    notice: isConfigured
      ? `Terhubung dengan Firebase Cloud Firestore (${projectId} • ${databaseId}) & Firebase Auth (Remember Me aktif).`
      : 'Berjalan dengan penyimpanan lokal.',
  });
});

apiRouter.get('/auth/me', authMiddleware, (req: AuthenticatedRequest, res: Response) => {
  res.json({ user: req.user });
});

// 3. Create new conversation or send message (BOTH participants allowed equally)
apiRouter.post('/conversations', authMiddleware, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const user = req.user!;
    const { content, emotionTags, subject, clientRequestId } = req.body;

    if (!clientRequestId || typeof clientRequestId !== 'string') {
      return res.status(400).json({ error: 'Idempotency key (clientRequestId) diperlukan.' });
    }

    const result = await secureStore.sendMessage({
      senderId: user.uid,
      content,
      emotionTags,
      subject,
      clientRequestId,
    });

    return res.status(201).json({
      success: true,
      conversationId: result.conversationId,
      message: result,
    });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'Gagal mengirim pesan.';
    return res.status(400).json({ error: msg });
  }
});

// Legacy alias preserved for backward compatibility
apiRouter.post('/messages/send', authMiddleware, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const user = req.user!;
    const { content, emotionTags, subject, threadId, replyToMessageId, clientRequestId } = req.body;

    if (!clientRequestId || typeof clientRequestId !== 'string') {
      return res.status(400).json({ error: 'Idempotency key (clientRequestId) diperlukan.' });
    }

    const result = await secureStore.sendMessage({
      senderId: user.uid,
      content,
      emotionTags,
      subject,
      threadId,
      replyToMessageId,
      clientRequestId,
    });

    return res.status(201).json({
      success: true,
      message: result,
    });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'Gagal mengirim pesan.';
    return res.status(400).json({ error: msg });
  }
});

// 4. Reply to an existing conversation thread (BOTH participants allowed equally)
apiRouter.post(
  '/conversations/:id/reply',
  authMiddleware,
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const user = req.user!;
      const { content, replyToMessageId, emotionTags, clientRequestId } = req.body;

      if (!clientRequestId || typeof clientRequestId !== 'string') {
        return res.status(400).json({ error: 'Idempotency key (clientRequestId) diperlukan.' });
      }

      const result = await secureStore.sendMessage({
        senderId: user.uid,
        content,
        emotionTags: emotionTags || [],
        threadId: req.params.id,
        replyToMessageId: replyToMessageId || null,
        clientRequestId,
      });

      return res.status(201).json({
        success: true,
        message: result,
      });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Gagal mengirim balasan.';
      return res.status(400).json({ error: msg });
    }
  }
);

// 5. List conversations for authenticated user (supports archived & search)
apiRouter.get('/conversations', authMiddleware, (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const onlyArchived = req.query.archived === 'true';
  const includeArchived = req.query.includeArchived === 'true';
  const search = typeof req.query.q === 'string' ? req.query.q : '';

  const conversations = secureStore.getConversationsForUser(user.uid, {
    onlyArchived,
    includeArchived,
    search,
  });

  res.json({ conversations });
});

// 6. Open conversation thread & mark incoming messages READ
apiRouter.get(
  '/conversations/:id',
  authMiddleware,
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const user = req.user!;
      const thread = await secureStore.openConversationThread(req.params.id, user.uid);
      res.json(thread);
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Percakapan tidak ditemukan.';
      const status = msg.includes('Akses ditolak') ? 403 : 404;
      res.status(status).json({ error: msg });
    }
  }
);

// 7. Archive / Unarchive conversation (hides from main view, NEVER deletes)
apiRouter.patch(
  '/conversations/:id/archive',
  authMiddleware,
  (req: AuthenticatedRequest, res: Response) => {
    try {
      const user = req.user!;
      const archive = Boolean(req.body.archive);
      const conversation = secureStore.setArchiveState(req.params.id, user.uid, archive);
      res.json({ success: true, conversation });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Gagal mengubah status arsip.';
      const status = msg.includes('Akses ditolak') ? 403 : 404;
      res.status(status).json({ error: msg });
    }
  }
);

// 8. Push notification registration & notifications query
apiRouter.post('/push/subscribe', authMiddleware, (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const { endpoint, publicKey, authSecret } = req.body;

  if (!endpoint) {
    return res.status(400).json({ error: 'Endpoint push diperlukan.' });
  }

  secureStore.savePushSubscription({
    id: `sub_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    userId: user.uid,
    endpoint,
    publicKey,
    authSecret,
    createdAt: new Date().toISOString(),
  });

  res.json({ success: true, message: 'Langganan notifikasi berhasil didaftarkan.' });
});

apiRouter.get('/push/notifications', authMiddleware, (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const notifications = secureStore.getNotificationsForUser(user.uid);
  res.json({ notifications });
});

// 9. Server-side FCM Push Configuration Status (safe metadata only, never exposes secrets)
apiRouter.get('/push/status', async (_req: Request, res: Response) => {
  let vapidConfigured = Boolean(process.env.VITE_FIREBASE_VAPID_KEY);
  if (!vapidConfigured) {
    try {
      const fs = await import('node:fs');
      if (fs.existsSync('./firebase-applet-config.json')) {
        const cfg = JSON.parse(fs.readFileSync('./firebase-applet-config.json', 'utf8'));
        vapidConfigured = Boolean(cfg.vapidKey);
      }
    } catch {
      // ignore
    }
  }
  res.json({
    fcmAdminConfigured: isFirebaseAdminConfigured(),
    webPushConfigured: isWebPushConfigured(),
    vapidConfigured,
  });
});

// 9b. Register authenticated Web Push Subscription (iOS 26 Home Screen Web App & standard Push API)
apiRouter.post('/push/web-subscribe', async (req: Request, res: Response) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !/^Bearer\s+/i.test(authHeader)) {
    return res.status(401).json({ error: 'Firebase ID token diperlukan.' });
  }
  const idToken = authHeader.replace(/^Bearer\s+/i, '').trim();
  const { deviceId, endpoint, p256dh, auth, platform, deviceName } = req.body || {};

  try {
    const result = await saveVerifiedWebPushSubscription({
      idToken,
      deviceId: String(deviceId || ''),
      endpoint: String(endpoint || ''),
      p256dh: String(p256dh || ''),
      auth: String(auth || ''),
      platform: String(platform || 'web'),
      deviceName: String(deviceName || 'Perangkat Web'),
    });
    return res.status(201).json(result);
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'Gagal menyimpan Web Push subscription.';
    return res.status(400).json({ error: msg });
  }
});

// 9c. Deactivate ONLY current device's Web Push Subscription on logout
apiRouter.post('/push/web-unsubscribe', async (req: Request, res: Response) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !/^Bearer\s+/i.test(authHeader)) {
    return res.status(401).json({ error: 'Firebase ID token diperlukan.' });
  }
  const idToken = authHeader.replace(/^Bearer\s+/i, '').trim();
  const { deviceId } = req.body || {};
  if (!deviceId || typeof deviceId !== 'string') {
    return res.status(400).json({ error: 'deviceId diperlukan.' });
  }

  try {
    const result = await deactivateVerifiedWebPushSubscription({ idToken, deviceId });
    return res.json(result);
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'Gagal menonaktifkan Web Push subscription.';
    return res.status(400).json({ error: msg });
  }
});

// 9d. Send real Web Push test notification to current authenticated device
apiRouter.post('/push/test', async (req: Request, res: Response) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !/^Bearer\s+/i.test(authHeader)) {
    return res.status(401).json({ error: 'Firebase ID token diperlukan.' });
  }
  const idToken = authHeader.replace(/^Bearer\s+/i, '').trim();
  const { deviceId } = req.body || {};
  if (!deviceId || typeof deviceId !== 'string') {
    return res.status(400).json({ error: 'deviceId diperlukan.' });
  }

  try {
    const result = await sendVerifiedTestWebPush({ idToken, deviceId });
    return res.json(result);
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'Gagal mengirim notifikasi percobaan.';
    return res.status(400).json({ error: msg });
  }
});

// 10. Verified Server-side FCM Push Dispatch (verifies Firebase ID token, Firestore membership, idempotency)
apiRouter.post('/push/notify', async (req: Request, res: Response) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !/^Bearer\s+/i.test(authHeader)) {
    return res.status(401).json({ error: 'Firebase ID token diperlukan untuk mengirim push notification.' });
  }

  const idToken = authHeader.replace(/^Bearer\s+/i, '').trim();
  const { conversationId, messageId, type, senderDeviceId } = req.body || {};

  if (!conversationId || typeof conversationId !== 'string' || !messageId || typeof messageId !== 'string') {
    return res.status(400).json({ error: 'conversationId dan messageId wajib diisi.' });
  }

  const allowedTypes: PushNotificationType[] = ['NEW_MESSAGE', 'NEW_REPLY', 'UNREAD_REMINDER'];
  const resolvedType: PushNotificationType = allowedTypes.includes(type) ? type : 'NEW_MESSAGE';

  try {
    const result = await dispatchVerifiedFcmPush({
      idToken,
      conversationId,
      messageId,
      type: resolvedType,
      senderDeviceId: typeof senderDeviceId === 'string' ? senderDeviceId : undefined,
    });
    return res.json(result);
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'Gagal memproses push notification.';
    const status = msg.includes('Akses ditolak') ? 403 : 400;
    return res.status(status).json({ error: msg });
  }
});
