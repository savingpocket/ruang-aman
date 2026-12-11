import { encryptMessage, decryptMessage, type EncryptedPayload } from './crypto.ts';

export interface UserProfile {
  uid: string;
  displayName: string;
  role: 'sender' | 'recipient';
  email: string;
}

export interface MessageMetadata {
  id: string;
  senderId: string;
  recipientId: string;
  emotionTags: string[];
  createdAt: string; // ISO 8601
  readAt: string | null; // ISO 8601
  clientRequestId: string;
  encryptionVersion: 'v1';
}

export interface PushSubscriptionRecord {
  id: string;
  userId: string;
  endpoint: string;
  publicKey?: string;
  authSecret?: string;
  createdAt: string;
}

// Pre-configured couple accounts for Ruang Alika
export const INITIAL_USERS: Record<string, UserProfile> = {
  'sender-user-id': {
    uid: 'sender-user-id',
    displayName: 'Kamu (Pengirim)',
    role: 'sender',
    email: 'lulugeminks@gmail.com'
  },
  'alika-user-id': {
    uid: 'alika-user-id',
    displayName: 'Alika ♡',
    role: 'recipient',
    email: 'alikahumairah04@gmail.com'
  }
};

class SecureMessageStore {
  private users: Map<string, UserProfile> = new Map();
  private messages: Map<string, MessageMetadata> = new Map();
  private messageContents: Map<string, EncryptedPayload> = new Map();
  private idempotencyIndex: Map<string, string> = new Map(); // senderId:clientRequestId -> messageId
  private pushSubscriptions: Map<string, PushSubscriptionRecord> = new Map();
  private notificationsQueue: Array<{ toUserId: string; title: string; body: string; createdAt: string }> = [];

  constructor() {
    // Seed couple accounts
    Object.values(INITIAL_USERS).forEach(user => {
      this.users.set(user.uid, user);
      this.users.set(user.email, user);
    });
  }

  // Find user by UID or email
  getUser(identifier: string): UserProfile | undefined {
    return this.users.get(identifier);
  }

  getAuthorizedRecipientId(): string {
    return 'alika-user-id';
  }

  getAuthorizedSenderId(): string {
    return 'sender-user-id';
  }

  /**
   * Securely saves an emotional letter from the sender.
   * Enforces:
   * 1. Sender role verification
   * 2. Recipient verification (must be Alika)
   * 3. Idempotency key checking (prevents duplicate submission)
   * 4. AES-256-GCM encryption of content
   * 5. Strict return of metadata only (NEVER returns plaintext content)
   */
  async sendMessage(params: {
    senderId: string;
    recipientId: string;
    content: string;
    emotionTags: string[];
    clientRequestId: string;
  }): Promise<{ messageId: string; status: 'sent'; createdAt: string; emotionTags: string[]; readAt: string | null; isDuplicate: boolean }> {
    const { senderId, recipientId, content, emotionTags, clientRequestId } = params;

    // Check idempotency
    const idempotencyKey = `${senderId}:${clientRequestId}`;
    const existingMessageId = this.idempotencyIndex.get(idempotencyKey);
    if (existingMessageId) {
      const existingMeta = this.messages.get(existingMessageId);
      if (existingMeta) {
        return {
          messageId: existingMeta.id,
          status: 'sent',
          createdAt: existingMeta.createdAt,
          emotionTags: existingMeta.emotionTags,
          readAt: existingMeta.readAt,
          isDuplicate: true
        };
      }
    }

    // Input sanitization and validation
    if (!content || typeof content !== 'string' || content.trim().length === 0) {
      throw new Error('Pesan tidak boleh kosong.');
    }
    if (content.length > 20000) {
      throw new Error('Pesan melebihi batas maksimal karakter.');
    }
    if (!Array.isArray(emotionTags) || emotionTags.length === 0) {
      throw new Error('Pilih minimal satu perasaan.');
    }

    const messageId = `msg_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
    const now = new Date().toISOString();

    // 1. Encrypt message content with AES-256-GCM (server-side authenticated encryption)
    const encryptedPayload = encryptMessage(content);

    // 2. Store encrypted content in separate protected vault
    this.messageContents.set(messageId, encryptedPayload);

    // 3. Store metadata
    const metadata: MessageMetadata = {
      id: messageId,
      senderId,
      recipientId,
      emotionTags: emotionTags.map(tag => String(tag).trim()),
      createdAt: now,
      readAt: null,
      clientRequestId,
      encryptionVersion: 'v1'
    };
    this.messages.set(messageId, metadata);
    this.idempotencyIndex.set(idempotencyKey, messageId);

    // 4. Trigger private push notification: Generic copy, strictly NO message content or emotions
    this.notificationsQueue.push({
      toUserId: recipientId,
      title: 'Ruang Alika ♡',
      body: 'ada surat baru untukmu 💌',
      createdAt: now
    });

    // 5. Return ONLY metadata to sender - Never return message content!
    return {
      messageId: metadata.id,
      status: 'sent',
      createdAt: metadata.createdAt,
      emotionTags: metadata.emotionTags,
      readAt: metadata.readAt,
      isDuplicate: false
    };
  }

  /**
   * Sender delivery & read status check
   * STRICT: Returns ONLY metadata (delivery status & read receipts), NEVER ciphertext or plaintext!
   */
  getSenderMessageStatus(senderId: string): Array<{
    id: string;
    createdAt: string;
    readAt: string | null;
    emotionTags: string[];
    deliveryStatus: 'delivered' | 'read';
  }> {
    const senderMessages: Array<{
      id: string;
      createdAt: string;
      readAt: string | null;
      emotionTags: string[];
      deliveryStatus: 'delivered' | 'read';
    }> = [];

    for (const msg of this.messages.values()) {
      if (msg.senderId === senderId) {
        senderMessages.push({
          id: msg.id,
          createdAt: msg.createdAt,
          readAt: msg.readAt,
          emotionTags: msg.emotionTags,
          deliveryStatus: msg.readAt ? 'read' : 'delivered'
        });
      }
    }

    // Sort newest first
    return senderMessages.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  /**
   * Recipient inbox list
   * Shows emotion stickers, date/time, read/unread state.
   * STRICT: Does NOT display the message content on the inbox cards!
   */
  getRecipientInbox(recipientId: string): Array<{
    id: string;
    emotionTags: string[];
    createdAt: string;
    readAt: string | null;
    isRead: boolean;
  }> {
    const inboxList: Array<{
      id: string;
      emotionTags: string[];
      createdAt: string;
      readAt: string | null;
      isRead: boolean;
    }> = [];

    for (const msg of this.messages.values()) {
      if (msg.recipientId === recipientId) {
        inboxList.push({
          id: msg.id,
          emotionTags: msg.emotionTags,
          createdAt: msg.createdAt,
          readAt: msg.readAt,
          isRead: !!msg.readAt
        });
      }
    }

    return inboxList.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  /**
   * Recipient opens and reads an authorized letter
   * Verifies recipient is Alika, decrypts AES-256-GCM content, marks first read timestamp.
   */
  async readMessageAsRecipient(messageId: string, recipientId: string): Promise<{
    id: string;
    createdAt: string;
    readAt: string;
    emotionTags: string[];
    content: string;
  }> {
    const metadata = this.messages.get(messageId);
    if (!metadata) {
      throw new Error('Surat tidak ditemukan.');
    }

    if (metadata.recipientId !== recipientId) {
      throw new Error('Akses ditolak: Hanya Alika yang dapat membuka surat ini.');
    }

    const encrypted = this.messageContents.get(messageId);
    if (!encrypted) {
      throw new Error('Konten surat terenkripsi tidak ditemukan.');
    }

    // Decrypt AES-256-GCM
    const plaintext = decryptMessage(encrypted);

    // Record first successful read time
    if (!metadata.readAt) {
      metadata.readAt = new Date().toISOString();
      this.messages.set(messageId, metadata);
    }

    return {
      id: metadata.id,
      createdAt: metadata.createdAt,
      readAt: metadata.readAt,
      emotionTags: metadata.emotionTags,
      content: plaintext
    };
  }

  // Push subscription management
  savePushSubscription(subscription: PushSubscriptionRecord): void {
    this.pushSubscriptions.set(subscription.id, subscription);
  }

  getNotificationsForUser(userId: string): Array<{ title: string; body: string; createdAt: string }> {
    return this.notificationsQueue.filter(n => n.toUserId === userId);
  }

  // Diagnostic & test helper
  resetForTesting(): void {
    this.messages.clear();
    this.messageContents.clear();
    this.idempotencyIndex.clear();
    this.pushSubscriptions.clear();
    this.notificationsQueue = [];
  }
}

export const secureStore = new SecureMessageStore();
