import { Router, type Request, type Response, type NextFunction } from 'express';
import { secureStore, INITIAL_USERS, type UserProfile } from './storage.ts';

export const apiRouter = Router();

// Middleware: Extract user identity from Authorization header or session cookie
export interface AuthenticatedRequest extends Request {
  user?: UserProfile;
}

export function authMiddleware(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader) {
    return res.status(401).json({ error: 'Sesi tidak ditemukan. Silakan masuk terlebih dahulu.' });
  }

  // Format: "Bearer <token_or_uid>"
  const token = authHeader.replace(/^Bearer\s+/i, '').trim();

  // Find user by UID, email, or token alias
  let user: UserProfile | undefined;
  if (token === 'sender-token' || token === 'sender-user-id' || token === 'lulugeminks@gmail.com' || token === 'kamu@ruangalika.love') {
    user = INITIAL_USERS['sender-user-id'];
  } else if (token === 'alika-token' || token === 'alika-user-id' || token === 'alikahumairah04@gmail.com' || token === 'alika@ruangalika.love') {
    user = INITIAL_USERS['alika-user-id'];
  } else {
    user = secureStore.getUser(token);
  }

  if (!user) {
    return res.status(401).json({ error: 'Identitas pengguna tidak valid atau tidak diizinkan di Ruang Alika.' });
  }

  req.user = user;
  next();
}

// 1. Health & Security Configuration Info
apiRouter.get('/health', (_req: Request, res: Response) => {
  res.json({
    status: 'healthy',
    app: 'Ruang Alika 💌',
    encryption: 'AES-256-GCM',
    keyManagement: 'Server-side separated key with unique 96-bit nonces',
    e2eeStatus: 'Server-side authenticated encryption (not client-side E2EE)',
    timestamp: new Date().toISOString()
  });
});

// 2. Firebase Connection Status (honest report per requirement)
apiRouter.get('/firebase/config', async (_req: Request, res: Response) => {
  let isConfigured = false;
  let projectId = process.env.VITE_FIREBASE_PROJECT_ID || 'ruang-alika-local';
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
      ? `Terhubung dengan Firebase Cloud Firestore (${projectId} • ${databaseId}) & Firebase Auth (Email/Password).`
      : 'Berjalan dengan Engine Brankas Terenkripsi AES-256-GCM lokal.'
  });
});

// 3. Authentication for the designated couple
apiRouter.post('/auth/session', (req: Request, res: Response) => {
  const { role, email, password } = req.body;

  // Support direct email/password login
  if (email) {
    const cleanEmail = String(email).trim().toLowerCase();
    if (cleanEmail === 'lulugeminks@gmail.com' && password === 'ninjasaga1990') {
      return res.json({
        token: 'sender-token',
        user: INITIAL_USERS['sender-user-id']
      });
    } else if (cleanEmail === 'alikahumairah04@gmail.com' && password === '270408aLi') {
      return res.json({
        token: 'alika-token',
        user: INITIAL_USERS['alika-user-id']
      });
    } else {
      return res.status(401).json({ error: 'Email atau kata sandi tidak cocok untuk akun Ruang Alika.' });
    }
  }

  // Ruang Alika has only two authorized roles
  if (role === 'sender') {
    const user = INITIAL_USERS['sender-user-id'];
    return res.json({
      token: 'sender-token',
      user
    });
  } else if (role === 'recipient') {
    const user = INITIAL_USERS['alika-user-id'];
    return res.json({
      token: 'alika-token',
      user
    });
  }

  return res.status(400).json({ error: 'Pilihan peran tidak valid. Hanya Pengirim dan Alika yang diizinkan.' });
});

apiRouter.get('/auth/me', authMiddleware, (req: AuthenticatedRequest, res: Response) => {
  res.json({ user: req.user });
});

// 4. Send Message (Sender only)
apiRouter.post('/messages/send', authMiddleware, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const user = req.user!;
    if (user.role !== 'sender') {
      return res.status(403).json({ error: 'Akses ditolak: Hanya pengirim yang diizinkan menulis surat.' });
    }

    const { content, emotionTags, clientRequestId } = req.body;

    if (!clientRequestId || typeof clientRequestId !== 'string') {
      return res.status(400).json({ error: 'Idempotency key (clientRequestId) diperlukan.' });
    }

    const recipientId = secureStore.getAuthorizedRecipientId();

    const result = await secureStore.sendMessage({
      senderId: user.uid,
      recipientId,
      content,
      emotionTags,
      clientRequestId
    });

    // CRITICAL REQUIREMENT: Never return message plaintext to sender!
    return res.status(201).json({
      success: true,
      message: {
        messageId: result.messageId,
        status: result.status,
        createdAt: result.createdAt,
        emotionTags: result.emotionTags,
        readAt: result.readAt,
        isDuplicate: result.isDuplicate
      }
    });
  } catch (error: any) {
    // Avoid logging or echoing message bodies
    return res.status(400).json({ error: error.message || 'Gagal mengirim pesan.' });
  }
});

// 5. Sender Message Delivery & Read Status (Metadata only)
apiRouter.get('/messages/status', authMiddleware, (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  if (user.role !== 'sender') {
    return res.status(403).json({ error: 'Akses ditolak.' });
  }

  const statuses = secureStore.getSenderMessageStatus(user.uid);
  res.json({ statuses });
});

// 6. Recipient Inbox (Alika only, headers only)
apiRouter.get('/messages/inbox', authMiddleware, (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  if (user.role !== 'recipient') {
    return res.status(403).json({ error: 'Akses ditolak: Hanya Alika yang memiliki kotak surat penerima.' });
  }

  const inbox = secureStore.getRecipientInbox(user.uid);
  res.json({ letters: inbox });
});

// 7. Read Message Content (Alika only)
apiRouter.get('/messages/:id/read', authMiddleware, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const user = req.user!;
    if (user.role !== 'recipient') {
      return res.status(403).json({
        error: 'Akses ditolak: Pengirim tidak diizinkan membuka atau membaca kembali isi surat setelah terkirim.'
      });
    }

    const letter = await secureStore.readMessageAsRecipient(req.params.id, user.uid);
    res.json({ letter });
  } catch (error: any) {
    res.status(404).json({ error: error.message || 'Surat tidak ditemukan.' });
  }
});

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
    createdAt: new Date().toISOString()
  });

  res.json({ success: true, message: 'Langganan notifikasi berhasil didaftarkan.' });
});

apiRouter.get('/push/notifications', authMiddleware, (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const notifications = secureStore.getNotificationsForUser(user.uid);
  res.json({ notifications });
});
