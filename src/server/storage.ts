import { encryptMessage, decryptMessage, type EncryptedPayload } from './crypto.ts';

export type MessageDeliveryStatus = 'SENT' | 'DELIVERED' | 'READ';

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  partnerUid: string;
  partnerEmail: string;
}

export interface ConversationMetadata {
  id: string;
  conversation_id: string;
  participant_ids: string[];
  participant_emails: string[];
  subject: string;
  emotion_tags: string[];
  created_by: string;
  created_at: string;
  updated_at: string;
  last_message_at: string;
  last_message_sender_id: string;
  last_message_status: MessageDeliveryStatus;
  message_count: number;
  archived_by: string[];
  unread_by: string[];
}

export interface ThreadedMessageMetadata {
  id: string;
  message_id: string;
  thread_id: string;
  sender_id: string;
  sender_name: string;
  recipient_id: string;
  emotion_tags: string[];
  created_at: string;
  updated_at: string;
  read_at: string | null;
  status: MessageDeliveryStatus;
  reply_to_message_id: string | null;
  client_request_id: string;
  encryption_version: 'v1';
}

export interface PushSubscriptionRecord {
  id: string;
  userId: string;
  endpoint: string;
  publicKey?: string;
  authSecret?: string;
  createdAt: string;
}

export interface NotificationRecord {
  id: string;
  toUserId: string;
  conversationId: string;
  messageId: string;
  type: 'NEW_MESSAGE' | 'NEW_REPLY';
  title: string;
  body: string;
  isRead: boolean;
  createdAt: string;
}

// Pre-configured couple accounts with EQUAL two-way communication rights
export const INITIAL_USERS: Record<string, UserProfile> = {
  'sender-user-id': {
    uid: 'sender-user-id',
    displayName: 'Lulu',
    email: 'lulugeminks@gmail.com',
    partnerUid: 'alika-user-id',
    partnerEmail: 'alikahumairah04@gmail.com',
  },
  'alika-user-id': {
    uid: 'alika-user-id',
    displayName: 'Alika ♡',
    email: 'alikahumairah04@gmail.com',
    partnerUid: 'sender-user-id',
    partnerEmail: 'lulugeminks@gmail.com',
  },
};

class SecureMessageStore {
  private users: Map<string, UserProfile> = new Map();
  private conversations: Map<string, ConversationMetadata> = new Map();
  private messages: Map<string, ThreadedMessageMetadata> = new Map();
  private messageContents: Map<string, EncryptedPayload> = new Map();
  private idempotencyIndex: Map<string, string> = new Map(); // senderId:clientRequestId -> messageId
  private pushSubscriptions: Map<string, PushSubscriptionRecord> = new Map();
  private notificationsQueue: NotificationRecord[] = [];

  constructor() {
    Object.values(INITIAL_USERS).forEach((user) => {
      this.users.set(user.uid, user);
      this.users.set(user.email, user);
    });
  }

  getUser(identifier: string): UserProfile | undefined {
    return this.users.get(identifier);
  }

  getPartnerForUser(userId: string): UserProfile | undefined {
    const user = this.users.get(userId);
    if (!user) return undefined;
    return this.users.get(user.partnerUid);
  }

  /**
   * Sends a new primary message (creates a new thread/conversation) OR replies to an existing thread.
   * Both couple accounts have identical rights to send and reply.
   */
  async sendMessage(params: {
    senderId: string;
    recipientId?: string;
    content: string;
    emotionTags?: string[];
    subject?: string;
    threadId?: string | null;
    replyToMessageId?: string | null;
    clientRequestId: string;
  }): Promise<{
    conversationId: string;
    messageId: string;
    threadId: string;
    replyToMessageId: string | null;
    status: MessageDeliveryStatus;
    createdAt: string;
    emotionTags: string[];
    readAt: string | null;
    isDuplicate: boolean;
  }> {
    const {
      senderId,
      content,
      emotionTags = [],
      subject = '',
      threadId = null,
      replyToMessageId = null,
      clientRequestId,
    } = params;

    const sender = this.users.get(senderId);
    if (!sender) {
      throw new Error('Pengguna pengirim tidak terdaftar.');
    }

    const recipientId = params.recipientId || sender.partnerUid;
    const recipient = this.users.get(recipientId);
    if (!recipient || recipient.uid === sender.uid) {
      throw new Error('Penerima tidak valid.');
    }

    // Idempotency check
    const idempotencyKey = `${sender.uid}:${clientRequestId}`;
    const existingMessageId = this.idempotencyIndex.get(idempotencyKey);
    if (existingMessageId) {
      const existingMeta = this.messages.get(existingMessageId);
      if (existingMeta) {
        return {
          conversationId: existingMeta.thread_id,
          messageId: existingMeta.id,
          threadId: existingMeta.thread_id,
          replyToMessageId: existingMeta.reply_to_message_id,
          status: existingMeta.status,
          createdAt: existingMeta.created_at,
          emotionTags: existingMeta.emotion_tags,
          readAt: existingMeta.read_at,
          isDuplicate: true,
        };
      }
    }

    // Input validation
    if (!content || typeof content !== 'string' || content.trim().length === 0) {
      throw new Error('Pesan tidak boleh kosong.');
    }
    if (content.length > 20000) {
      throw new Error('Pesan melebihi batas maksimal karakter.');
    }

    const isReply = Boolean(threadId);
    if (!isReply && (!Array.isArray(emotionTags) || emotionTags.length === 0)) {
      throw new Error('Pilih minimal satu perasaan.');
    }

    const now = new Date().toISOString();
    const messageId = `msg_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
    let resolvedThreadId = threadId || `conv_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;

    if (isReply) {
      const existingConv = this.conversations.get(resolvedThreadId);
      if (!existingConv) {
        throw new Error('Percakapan tidak ditemukan.');
      }
      if (!existingConv.participant_ids.includes(sender.uid)) {
        throw new Error('Akses ditolak: Kamu bukan peserta percakapan ini.');
      }

      // Update conversation thread metadata
      existingConv.updated_at = now;
      existingConv.last_message_at = now;
      existingConv.last_message_sender_id = sender.uid;
      existingConv.last_message_status = 'SENT';
      existingConv.message_count += 1;
      if (!existingConv.unread_by.includes(recipient.uid)) {
        existingConv.unread_by.push(recipient.uid);
      }
      // Unarchive for recipient when a new reply arrives
      existingConv.archived_by = existingConv.archived_by.filter((uid) => uid !== recipient.uid);
      this.conversations.set(resolvedThreadId, existingConv);
    } else {
      const conversation: ConversationMetadata = {
        id: resolvedThreadId,
        conversation_id: resolvedThreadId,
        participant_ids: [sender.uid, recipient.uid],
        participant_emails: [sender.email, recipient.email].sort(),
        subject: subject.trim().slice(0, 120),
        emotion_tags: emotionTags.map((t) => String(t).trim()),
        created_by: sender.uid,
        created_at: now,
        updated_at: now,
        last_message_at: now,
        last_message_sender_id: sender.uid,
        last_message_status: 'SENT',
        message_count: 1,
        archived_by: [],
        unread_by: [recipient.uid],
      };
      this.conversations.set(resolvedThreadId, conversation);
    }

    // Encrypt message content with AES-256-GCM
    const encryptedPayload = encryptMessage(content.trim());
    this.messageContents.set(messageId, encryptedPayload);

    const metadata: ThreadedMessageMetadata = {
      id: messageId,
      message_id: messageId,
      thread_id: resolvedThreadId,
      sender_id: sender.uid,
      sender_name: sender.displayName,
      recipient_id: recipient.uid,
      emotion_tags: emotionTags.map((t) => String(t).trim()),
      created_at: now,
      updated_at: now,
      read_at: null,
      status: 'SENT',
      reply_to_message_id: isReply ? replyToMessageId : null,
      client_request_id: clientRequestId,
      encryption_version: 'v1',
    };
    this.messages.set(messageId, metadata);
    this.idempotencyIndex.set(idempotencyKey, messageId);

    // Privacy-safe notification (NEVER leaks message body or emotions!)
    this.notificationsQueue.push({
      id: `notif_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      toUserId: recipient.uid,
      conversationId: resolvedThreadId,
      messageId,
      type: isReply ? 'NEW_REPLY' : 'NEW_MESSAGE',
      title: 'Ruang Aman',
      body: isReply
        ? 'Kamu menerima balasan baru di Ruang Aman.'
        : 'Kamu menerima pesan baru di Ruang Aman.',
      isRead: false,
      createdAt: now,
    });

    return {
      conversationId: resolvedThreadId,
      messageId: metadata.id,
      threadId: resolvedThreadId,
      replyToMessageId: metadata.reply_to_message_id,
      status: metadata.status,
      createdAt: metadata.created_at,
      emotionTags: metadata.emotion_tags,
      readAt: metadata.read_at,
      isDuplicate: false,
    };
  }

  /**
   * Lists all conversations for a participant.
   * Marks incoming messages with status SENT -> DELIVERED (NOT READ!).
   */
  getConversationsForUser(
    userId: string,
    options: { includeArchived?: boolean; onlyArchived?: boolean; search?: string } = {}
  ): Array<ConversationMetadata & { isRead: boolean; isArchived: boolean; unreadCount: number }> {
    const result: Array<
      ConversationMetadata & { isRead: boolean; isArchived: boolean; unreadCount: number }
    > = [];
    const searchClean = (options.search || '').trim().toLowerCase();

    for (const conv of this.conversations.values()) {
      if (!conv.participant_ids.includes(userId)) continue;

      const isArchived = conv.archived_by.includes(userId);
      if (options.onlyArchived && !isArchived) continue;
      if (!options.onlyArchived && !options.includeArchived && isArchived) continue;

      // Transition incoming SENT messages to DELIVERED when recipient fetches mailbox
      let unreadCount = 0;
      let matchesSearch = searchClean.length === 0;

      if (
        !matchesSearch &&
        (conv.subject.toLowerCase().includes(searchClean) ||
          conv.emotion_tags.some((t) => t.toLowerCase().includes(searchClean)))
      ) {
        matchesSearch = true;
      }

      for (const msg of this.messages.values()) {
        if (msg.thread_id !== conv.id) continue;

        if (msg.recipient_id === userId) {
          if (msg.status === 'SENT') {
            msg.status = 'DELIVERED';
            msg.updated_at = new Date().toISOString();
            this.messages.set(msg.id, msg);
            if (conv.last_message_sender_id !== userId && conv.last_message_status === 'SENT') {
              conv.last_message_status = 'DELIVERED';
            }
          }
          if (msg.status !== 'READ') {
            unreadCount++;
          }
        }

        if (!matchesSearch) {
          const enc = this.messageContents.get(msg.id);
          if (enc) {
            const plain = decryptMessage(enc).toLowerCase();
            if (plain.includes(searchClean)) {
              matchesSearch = true;
            }
          }
        }
      }

      if (!matchesSearch) continue;

      result.push({
        ...conv,
        isRead: unreadCount === 0,
        isArchived,
        unreadCount,
      });
    }

    return result.sort(
      (a, b) => new Date(b.last_message_at).getTime() - new Date(a.last_message_at).getTime()
    );
  }

  /**
   * Opens a conversation thread for an authorized participant.
   * Strictly rejects non-participants.
   * Marks incoming unread messages as READ ONLY when actually opened by the recipient.
   */
  async openConversationThread(
    conversationId: string,
    userId: string
  ): Promise<{
    conversation: ConversationMetadata;
    messages: Array<{
      id: string;
      message_id: string;
      thread_id: string;
      sender_id: string;
      sender_name: string;
      recipient_id: string;
      content: string;
      emotion_tags: string[];
      created_at: string;
      read_at: string | null;
      status: MessageDeliveryStatus;
      reply_to_message_id: string | null;
    }>;
  }> {
    const conv = this.conversations.get(conversationId);
    if (!conv) {
      throw new Error('Percakapan tidak ditemukan.');
    }

    if (!conv.participant_ids.includes(userId)) {
      throw new Error('Akses ditolak: Kamu tidak memiliki izin membuka percakapan ini.');
    }

    const threadMessages: ThreadedMessageMetadata[] = [];
    for (const msg of this.messages.values()) {
      if (msg.thread_id === conversationId) {
        threadMessages.push(msg);
      }
    }

    threadMessages.sort(
      (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
    );

    const now = new Date().toISOString();
    let markedAnyRead = false;

    const decryptedMessages = threadMessages.map((msg) => {
      const enc = this.messageContents.get(msg.id);
      if (!enc) {
        throw new Error('Konten pesan terenkripsi tidak ditemukan.');
      }
      const plaintext = decryptMessage(enc);

      // Update status to READ ONLY when recipient opens the thread
      if (msg.recipient_id === userId && msg.status !== 'READ') {
        msg.status = 'READ';
        msg.read_at = now;
        msg.updated_at = now;
        this.messages.set(msg.id, msg);
        markedAnyRead = true;
      }

      return {
        id: msg.id,
        message_id: msg.message_id,
        thread_id: msg.thread_id,
        sender_id: msg.sender_id,
        sender_name: msg.sender_name,
        recipient_id: msg.recipient_id,
        content: plaintext,
        emotion_tags: msg.emotion_tags,
        created_at: msg.created_at,
        read_at: msg.read_at,
        status: msg.status,
        reply_to_message_id: msg.reply_to_message_id,
      };
    });

    if (markedAnyRead) {
      conv.unread_by = conv.unread_by.filter((uid) => uid !== userId);
      if (conv.last_message_sender_id !== userId) {
        conv.last_message_status = 'READ';
      }
      conv.updated_at = now;
      this.conversations.set(conversationId, conv);

      // Mark related notifications as read
      for (const notif of this.notificationsQueue) {
        if (notif.toUserId === userId && notif.conversationId === conversationId) {
          notif.isRead = true;
        }
      }
    }

    return {
      conversation: conv,
      messages: decryptedMessages,
    };
  }

  /**
   * Archives or unarchives a conversation for a specific participant.
   * Never deletes any data from storage.
   */
  setArchiveState(conversationId: string, userId: string, archive: boolean): ConversationMetadata {
    const conv = this.conversations.get(conversationId);
    if (!conv) {
      throw new Error('Percakapan tidak ditemukan.');
    }
    if (!conv.participant_ids.includes(userId)) {
      throw new Error('Akses ditolak: Kamu bukan peserta percakapan ini.');
    }

    if (archive) {
      if (!conv.archived_by.includes(userId)) {
        conv.archived_by.push(userId);
      }
    } else {
      conv.archived_by = conv.archived_by.filter((uid) => uid !== userId);
    }

    conv.updated_at = new Date().toISOString();
    this.conversations.set(conversationId, conv);
    return conv;
  }

  /**
   * Non-destructive migration helper: imports legacy one-way messages into threaded conversations
   * without losing timestamps, read status, or content.
   */
  migrateLegacyMessage(legacy: {
    id: string;
    senderId: string;
    recipientId: string;
    content: string;
    emotionTags: string[];
    createdAt: string;
    readAt: string | null;
  }): { conversationId: string; messageId: string } {
    const conversationId = `legacy_conv_${legacy.id}`;
    if (this.conversations.has(conversationId)) {
      return { conversationId, messageId: legacy.id };
    }

    const sender = this.users.get(legacy.senderId);
    const recipient = this.users.get(legacy.recipientId);
    const status: MessageDeliveryStatus = legacy.readAt ? 'READ' : 'DELIVERED';

    const conv: ConversationMetadata = {
      id: conversationId,
      conversation_id: conversationId,
      participant_ids: [legacy.senderId, legacy.recipientId],
      participant_emails: [sender?.email || '', recipient?.email || ''].filter(Boolean).sort(),
      subject: '',
      emotion_tags: legacy.emotionTags,
      created_by: legacy.senderId,
      created_at: legacy.createdAt,
      updated_at: legacy.readAt || legacy.createdAt,
      last_message_at: legacy.createdAt,
      last_message_sender_id: legacy.senderId,
      last_message_status: status,
      message_count: 1,
      archived_by: [],
      unread_by: legacy.readAt ? [] : [legacy.recipientId],
    };

    this.conversations.set(conversationId, conv);
    this.messageContents.set(legacy.id, encryptMessage(legacy.content));
    this.messages.set(legacy.id, {
      id: legacy.id,
      message_id: legacy.id,
      thread_id: conversationId,
      sender_id: legacy.senderId,
      sender_name: sender?.displayName || 'Pengguna',
      recipient_id: legacy.recipientId,
      emotion_tags: legacy.emotionTags,
      created_at: legacy.createdAt,
      updated_at: legacy.readAt || legacy.createdAt,
      read_at: legacy.readAt,
      status,
      reply_to_message_id: null,
      client_request_id: `legacy_${legacy.id}`,
      encryption_version: 'v1',
    });

    return { conversationId, messageId: legacy.id };
  }

  savePushSubscription(subscription: PushSubscriptionRecord): void {
    this.pushSubscriptions.set(subscription.id, subscription);
  }

  getNotificationsForUser(userId: string): NotificationRecord[] {
    return this.notificationsQueue.filter((n) => n.toUserId === userId);
  }

  resetForTesting(): void {
    this.conversations.clear();
    this.messages.clear();
    this.messageContents.clear();
    this.idempotencyIndex.clear();
    this.pushSubscriptions.clear();
    this.notificationsQueue = [];
  }
}

export const secureStore = new SecureMessageStore();
