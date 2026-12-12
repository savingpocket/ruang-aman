import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  query,
  where,
  orderBy,
  limit,
  onSnapshot,
  serverTimestamp,
  arrayUnion,
  arrayRemove,
  increment,
  writeBatch,
  Timestamp,
  type Unsubscribe,
  type DocumentData,
} from 'firebase/firestore';
import type { User as FirebaseUser } from 'firebase/auth';
import { db } from '../firebase.js';
import { triggerServerPushNotification } from './pushNotifications.js';

export type MessageStatus = 'SENT' | 'DELIVERED' | 'READ';

export interface AppUser {
  uid: string;
  email: string;
  displayName: string;
  partnerEmail: string;
  partnerName: string;
  partnerUid?: string | null;
}

export interface ConversationSummary {
  id: string;
  conversation_id: string;
  participant_ids: string[];
  participant_emails: string[];
  participant_names: Record<string, string>;
  subject: string;
  emotion_tags: string[];
  created_by: string;
  created_by_email: string;
  created_at: string;
  updated_at: string;
  last_message_at: string;
  last_message_sender_id: string;
  last_message_sender_email: string;
  last_message_status: MessageStatus;
  message_count: number;
  archived_by: string[];
  unread_by: string[];
  unread_counts: Record<string, number>;
}

export interface ThreadMessage {
  id: string;
  message_id: string;
  thread_id: string;
  sender_id: string;
  sender_email: string;
  sender_name: string;
  recipient_id: string;
  recipient_email: string;
  content: string;
  emotion_tags: string[];
  created_at: string;
  updated_at: string;
  read_at: string | null;
  status: MessageStatus;
  reply_to_message_id: string | null;
  client_request_id: string;
}

export interface AppNotification {
  id: string;
  notification_id: string;
  recipient_id: string;
  recipient_email: string;
  sender_id: string;
  conversation_id: string;
  message_id: string;
  type: 'NEW_MESSAGE' | 'NEW_REPLY';
  title: string;
  body: string;
  is_read: boolean;
  created_at: string;
}

// Designated couple directory (equal two-way rights — NO sender/recipient hierarchy)
export const COUPLE_DIRECTORY: Record<
  string,
  { displayName: string; partnerEmail: string; partnerName: string }
> = {
  'lulugeminks@gmail.com': {
    displayName: 'Lulu',
    partnerEmail: 'alikahumairah04@gmail.com',
    partnerName: 'Alika ♡',
  },
  'alikahumairah04@gmail.com': {
    displayName: 'Alika ♡',
    partnerEmail: 'lulugeminks@gmail.com',
    partnerName: 'Lulu',
  },
};

/**
 * Mengonversi email ke key aman untuk field map Firestore (karena titik di map key tidak boleh pakai dot-path).
 */
export function emailToMapKey(email: string): string {
  return email.trim().toLowerCase().replace(/[^a-z0-9]/g, '_');
}

function timestampToIso(value: unknown): string {
  if (!value) return new Date().toISOString();
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (typeof value === 'object' && value !== null && 'toDate' in value && typeof (value as { toDate: () => Date }).toDate === 'function') {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof value === 'string') return value;
  return new Date().toISOString();
}

function nullableTimestampToIso(value: unknown): string | null {
  if (!value) return null;
  return timestampToIso(value);
}

function buildConversationFromDoc(id: string, data: DocumentData): ConversationSummary {
  return {
    id,
    conversation_id: String(data.conversation_id || id),
    participant_ids: Array.isArray(data.participant_ids) ? data.participant_ids : [],
    participant_emails: Array.isArray(data.participant_emails) ? data.participant_emails : [],
    participant_names: (data.participant_names && typeof data.participant_names === 'object') ? data.participant_names : {},
    subject: String(data.subject || ''),
    emotion_tags: Array.isArray(data.emotion_tags) ? data.emotion_tags : [],
    created_by: String(data.created_by || ''),
    created_by_email: String(data.created_by_email || ''),
    created_at: timestampToIso(data.created_at),
    updated_at: timestampToIso(data.updated_at),
    last_message_at: timestampToIso(data.last_message_at || data.updated_at || data.created_at),
    last_message_sender_id: String(data.last_message_sender_id || data.created_by || ''),
    last_message_sender_email: String(data.last_message_sender_email || data.created_by_email || ''),
    last_message_status: (data.last_message_status as MessageStatus) || 'SENT',
    message_count: typeof data.message_count === 'number' ? data.message_count : 1,
    archived_by: Array.isArray(data.archived_by) ? data.archived_by : [],
    unread_by: Array.isArray(data.unread_by) ? data.unread_by : [],
    unread_counts: (data.unread_counts && typeof data.unread_counts === 'object') ? data.unread_counts : {},
  };
}

function buildMessageFromDoc(id: string, data: DocumentData): ThreadMessage {
  return {
    id,
    message_id: String(data.message_id || id),
    thread_id: String(data.thread_id || ''),
    sender_id: String(data.sender_id || ''),
    sender_email: String(data.sender_email || ''),
    sender_name: String(data.sender_name || ''),
    recipient_id: String(data.recipient_id || ''),
    recipient_email: String(data.recipient_email || ''),
    content: String(data.content || ''),
    emotion_tags: Array.isArray(data.emotion_tags) ? data.emotion_tags : [],
    created_at: timestampToIso(data.created_at),
    updated_at: timestampToIso(data.updated_at || data.created_at),
    read_at: nullableTimestampToIso(data.read_at),
    status: (data.status as MessageStatus) || (data.read_at ? 'READ' : 'SENT'),
    reply_to_message_id: data.reply_to_message_id ? String(data.reply_to_message_id) : null,
    client_request_id: String(data.client_request_id || ''),
  };
}

/**
 * Memastikan profil pengguna tersimpan di `/users/{uid}`, me-resolve pasangan,
 * dan menyinkronkan UID ke percakapan yang sudah dibuat sebelumnya untuk email pengguna.
 */
export async function syncUserSessionProfile(firebaseUser: FirebaseUser): Promise<AppUser> {
  const email = (firebaseUser.email || '').trim().toLowerCase();
  const directoryEntry = COUPLE_DIRECTORY[email];

  const userRef = doc(db, 'users', firebaseUser.uid);
  const existingSnap = await getDoc(userRef);

  const displayName =
    (existingSnap.exists() && existingSnap.data().display_name) ||
    firebaseUser.displayName ||
    directoryEntry?.displayName ||
    email.split('@')[0] ||
    'Pengguna';

  if (existingSnap.exists()) {
    await updateDoc(userRef, {
      display_name: displayName,
      email,
      last_login: serverTimestamp(),
      updated_at: serverTimestamp(),
    });
  } else {
    await setDoc(userRef, {
      user_id: firebaseUser.uid,
      display_name: displayName,
      email,
      created_at: serverTimestamp(),
      last_login: serverTimestamp(),
      updated_at: serverTimestamp(),
    });
  }

  // Resolve partner UID & display name if partner has already signed in before
  let partnerEmail = directoryEntry?.partnerEmail || '';
  let partnerName = directoryEntry?.partnerName || 'Pasangan';
  let partnerUid: string | null = null;

  try {
    if (partnerEmail) {
      const partnerQuery = query(
        collection(db, 'users'),
        where('email', '==', partnerEmail),
        limit(5)
      );
      const partnerSnaps = await getDocs(partnerQuery);
      if (!partnerSnaps.empty) {
        const pData = partnerSnaps.docs[0].data();
        partnerUid = partnerSnaps.docs[0].id;
        if (pData.display_name) partnerName = String(pData.display_name);
      }
    } else {
      // Fallback: find the other registered user in /users
      const allUsersSnap = await getDocs(query(collection(db, 'users'), limit(10)));
      const other = allUsersSnap.docs.find((d) => d.id !== firebaseUser.uid);
      if (other) {
        const pData = other.data();
        partnerUid = other.id;
        partnerEmail = String(pData.email || '').toLowerCase();
        partnerName = String(pData.display_name || partnerEmail.split('@')[0] || 'Pasangan');
      }
    }
  } catch {
    // Non-fatal: partner may not have logged in yet
  }

  const appUser: AppUser = {
    uid: firebaseUser.uid,
    email,
    displayName,
    partnerEmail,
    partnerName,
    partnerUid,
  };

  // Sync participant_ids on any existing conversations that matched by email
  try {
    const convQuery = query(
      collection(db, 'conversations'),
      where('participant_emails', 'array-contains', email)
    );
    const convSnaps = await getDocs(convQuery);
    const batch = writeBatch(db);
    let updates = 0;

    convSnaps.forEach((convDoc) => {
      const data = convDoc.data();
      const ids: string[] = Array.isArray(data.participant_ids) ? data.participant_ids : [];
      if (!ids.includes(firebaseUser.uid) && ids.length < 2) {
        batch.update(convDoc.ref, {
          participant_ids: arrayUnion(firebaseUser.uid),
          updated_at: serverTimestamp(),
        });
        updates++;
      }
    });

    if (updates > 0) {
      await batch.commit();
    }
  } catch {
    // Non-fatal sync
  }

  return appUser;
}

/**
 * Mengirim pesan baru (membuat thread percakapan baru) dari salah satu pengguna ke pasangannya.
 * Pesan disimpan secara permanen di Firestore:
 * - conversations/{conversation_id}
 * - conversations/{conversation_id}/messages/{message_id}
 * - notifications/{notification_id} (tanpa isi pesan!)
 */
export async function createConversationWithMessage(params: {
  user: AppUser;
  content: string;
  emotionTags: string[];
  subject?: string;
  clientRequestId: string;
}): Promise<{ conversationId: string; messageId: string }> {
  const { user, content, emotionTags, subject, clientRequestId } = params;
  const trimmedContent = content.trim();

  if (!trimmedContent) {
    throw new Error('Pesan tidak boleh kosong.');
  }
  if (trimmedContent.length > 20000) {
    throw new Error('Pesan melebihi batas maksimal 20.000 karakter.');
  }
  if (!Array.isArray(emotionTags) || emotionTags.length === 0) {
    throw new Error('Pilih minimal satu perasaan.');
  }
  if (!user.partnerEmail) {
    throw new Error('Akun pasangan belum terkonfigurasi.');
  }

  const convRef = doc(collection(db, 'conversations'));
  const conversationId = convRef.id;
  const msgRef = doc(collection(db, 'conversations', conversationId, 'messages'));
  const messageId = msgRef.id;
  const notifRef = doc(collection(db, 'notifications'));

  const participantIds = user.partnerUid
    ? [user.uid, user.partnerUid]
    : [user.uid];
  const participantEmails = [user.email, user.partnerEmail].sort();
  const participantNames: Record<string, string> = {
    [emailToMapKey(user.email)]: user.displayName,
    [emailToMapKey(user.partnerEmail)]: user.partnerName,
  };

  const partnerMapKey = emailToMapKey(user.partnerEmail);
  const myMapKey = emailToMapKey(user.email);

  const cleanSubject = (subject || '').trim().slice(0, 120);

  const batch = writeBatch(db);

  batch.set(convRef, {
    conversation_id: conversationId,
    participant_ids: participantIds,
    participant_emails: participantEmails,
    participant_names: participantNames,
    subject: cleanSubject,
    emotion_tags: emotionTags.map((t) => String(t).trim()),
    created_by: user.uid,
    created_by_email: user.email,
    created_at: serverTimestamp(),
    updated_at: serverTimestamp(),
    last_message_at: serverTimestamp(),
    last_message_sender_id: user.uid,
    last_message_sender_email: user.email,
    last_message_status: 'SENT',
    message_count: 1,
    archived_by: [],
    unread_by: [user.partnerEmail],
    unread_counts: {
      [myMapKey]: 0,
      [partnerMapKey]: 1,
    },
  });

  batch.set(msgRef, {
    message_id: messageId,
    thread_id: conversationId,
    sender_id: user.uid,
    sender_email: user.email,
    sender_name: user.displayName,
    recipient_id: user.partnerUid || user.partnerEmail,
    recipient_email: user.partnerEmail,
    content: trimmedContent,
    emotion_tags: emotionTags.map((t) => String(t).trim()),
    created_at: serverTimestamp(),
    updated_at: serverTimestamp(),
    read_at: null,
    status: 'SENT',
    reply_to_message_id: null,
    client_request_id: clientRequestId,
  });

  // Privacy-safe notification (NEVER contains message content or emotions!)
  batch.set(notifRef, {
    notification_id: notifRef.id,
    recipient_id: user.partnerUid || null,
    recipient_email: user.partnerEmail,
    sender_id: user.uid,
    conversation_id: conversationId,
    message_id: messageId,
    type: 'NEW_MESSAGE',
    title: 'Ruang Aman',
    body: 'Kamu menerima pesan baru di Ruang Aman.',
    is_read: false,
    created_at: serverTimestamp(),
  });

  await batch.commit();

  // Fire-and-forget verified server-side FCM push dispatch (never blocks message persistence)
  triggerServerPushNotification({
    conversationId,
    messageId,
    type: 'NEW_MESSAGE',
  });

  return { conversationId, messageId };
}

/**
 * Mengirim balasan ke thread percakapan yang sudah ada.
 * Terhubung ke `thread_id` (= `conversationId`) dan `reply_to_message_id`.
 */
export async function replyToConversation(params: {
  user: AppUser;
  conversationId: string;
  content: string;
  replyToMessageId: string | null;
  emotionTags?: string[];
  clientRequestId: string;
}): Promise<{ messageId: string }> {
  const { user, conversationId, content, replyToMessageId, emotionTags = [], clientRequestId } = params;
  const trimmedContent = content.trim();

  if (!trimmedContent) {
    throw new Error('Balasan tidak boleh kosong.');
  }
  if (trimmedContent.length > 20000) {
    throw new Error('Balasan melebihi batas maksimal 20.000 karakter.');
  }

  const convRef = doc(db, 'conversations', conversationId);
  const convSnap = await getDoc(convRef);
  if (!convSnap.exists()) {
    throw new Error('Percakapan tidak ditemukan.');
  }

  const convData = convSnap.data();
  const participantEmails: string[] = Array.isArray(convData.participant_emails)
    ? convData.participant_emails
    : [];
  const recipientEmail =
    participantEmails.find((e) => e !== user.email) || user.partnerEmail;

  const msgRef = doc(collection(db, 'conversations', conversationId, 'messages'));
  const messageId = msgRef.id;
  const notifRef = doc(collection(db, 'notifications'));
  const recipientMapKey = emailToMapKey(recipientEmail);

  const batch = writeBatch(db);

  batch.set(msgRef, {
    message_id: messageId,
    thread_id: conversationId,
    sender_id: user.uid,
    sender_email: user.email,
    sender_name: user.displayName,
    recipient_id: user.partnerUid || recipientEmail,
    recipient_email: recipientEmail,
    content: trimmedContent,
    emotion_tags: emotionTags.map((t) => String(t).trim()),
    created_at: serverTimestamp(),
    updated_at: serverTimestamp(),
    read_at: null,
    status: 'SENT',
    reply_to_message_id: replyToMessageId,
    client_request_id: clientRequestId,
  });

  batch.update(convRef, {
    updated_at: serverTimestamp(),
    last_message_at: serverTimestamp(),
    last_message_sender_id: user.uid,
    last_message_sender_email: user.email,
    last_message_status: 'SENT',
    message_count: increment(1),
    unread_by: arrayUnion(recipientEmail),
    archived_by: arrayRemove(recipientEmail),
    [`unread_counts.${recipientMapKey}`]: increment(1),
  });

  // Privacy-safe reply notification
  batch.set(notifRef, {
    notification_id: notifRef.id,
    recipient_id: user.partnerUid || null,
    recipient_email: recipientEmail,
    sender_id: user.uid,
    conversation_id: conversationId,
    message_id: messageId,
    type: 'NEW_REPLY',
    title: 'Ruang Aman',
    body: 'Kamu menerima balasan baru di Ruang Aman.',
    is_read: false,
    created_at: serverTimestamp(),
  });

  await batch.commit();

  // Fire-and-forget verified server-side FCM push dispatch for reply
  triggerServerPushNotification({
    conversationId,
    messageId,
    type: 'NEW_REPLY',
  });

  return { messageId };
}

/**
 * Subscribe daftar seluruh percakapan yang melibatkan pengguna saat ini.
 * Otomatis menandai pesan masuk yang berstatus SENT menjadi DELIVERED (BUKAN READ!).
 */
export function subscribeConversations(
  user: AppUser,
  onUpdate: (conversations: ConversationSummary[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  const q = query(
    collection(db, 'conversations'),
    where('participant_emails', 'array-contains', user.email)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs
        .map((d) => buildConversationFromDoc(d.id, d.data()))
        .sort(
          (a, b) =>
            new Date(b.last_message_at).getTime() - new Date(a.last_message_at).getTime()
        );

      onUpdate(list);

      // Mark newly arrived conversations from partner as DELIVERED (never READ until opened!)
      const toMarkDelivered = list.filter(
        (c) =>
          c.last_message_sender_email !== user.email &&
          c.last_message_status === 'SENT'
      );

      if (toMarkDelivered.length > 0) {
        markConversationsDelivered(toMarkDelivered.map((c) => c.id), user).catch(() => {
          // non-fatal
        });
      }
    },
    (err) => {
      if (onError) onError(err);
    }
  );
}

/**
 * Memperbarui status pesan dari SENT -> DELIVERED saat pesan sudah tersedia di kotak surat penerima.
 */
async function markConversationsDelivered(conversationIds: string[], user: AppUser): Promise<void> {
  for (const convId of conversationIds) {
    const msgsQuery = query(
      collection(db, 'conversations', convId, 'messages'),
      where('status', '==', 'SENT')
    );
    const snap = await getDocs(msgsQuery);
    const batch = writeBatch(db);
    let updated = 0;

    snap.forEach((msgDoc) => {
      const data = msgDoc.data();
      if (data.sender_id !== user.uid) {
        batch.update(msgDoc.ref, {
          status: 'DELIVERED',
          updated_at: serverTimestamp(),
        });
        updated++;
      }
    });

    if (updated > 0) {
      batch.update(doc(db, 'conversations', convId), {
        last_message_status: 'DELIVERED',
        updated_at: serverTimestamp(),
      });
      await batch.commit();
    }
  }
}

/**
 * Subscribe isi rangkaian pesan (thread) dalam satu percakapan secara kronologis.
 */
export function subscribeThreadMessages(
  conversationId: string,
  onUpdate: (messages: ThreadMessage[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  const q = query(
    collection(db, 'conversations', conversationId, 'messages'),
    orderBy('created_at', 'asc')
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs.map((d) => buildMessageFromDoc(d.id, d.data()));
      onUpdate(list);
    },
    (err) => {
      if (onError) onError(err);
    }
  );
}

/**
 * Menandai pesan yang dikirim oleh pasangan dalam thread ini sebagai READ.
 * HANYA dipanggil ketika penerima benar-benar membuka percakapan!
 */
export async function markThreadAsRead(
  conversationId: string,
  user: AppUser,
  messages: ThreadMessage[]
): Promise<void> {
  const unreadIncoming = messages.filter(
    (m) => m.sender_id !== user.uid && m.status !== 'READ'
  );

  const myMapKey = emailToMapKey(user.email);
  const convRef = doc(db, 'conversations', conversationId);

  if (unreadIncoming.length > 0) {
    const batch = writeBatch(db);
    for (const msg of unreadIncoming) {
      const msgRef = doc(db, 'conversations', conversationId, 'messages', msg.id);
      batch.update(msgRef, {
        status: 'READ',
        read_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      });
    }

    const latestMsg = messages[messages.length - 1];
    const updatePayload: Record<string, unknown> = {
      unread_by: arrayRemove(user.email),
      [`unread_counts.${myMapKey}`]: 0,
      updated_at: serverTimestamp(),
    };
    if (latestMsg && latestMsg.sender_id !== user.uid) {
      updatePayload.last_message_status = 'READ';
    }

    batch.update(convRef, updatePayload);
    await batch.commit();
  } else {
    // Still ensure unread_by flag is cleared if out of sync
    await updateDoc(convRef, {
      unread_by: arrayRemove(user.email),
      [`unread_counts.${myMapKey}`]: 0,
    }).catch(() => {
      // ignore
    });
  }

  // Mark related unread notifications as read
  try {
    const notifQuery = query(
      collection(db, 'notifications'),
      where('recipient_email', '==', user.email),
      where('conversation_id', '==', conversationId),
      where('is_read', '==', false)
    );
    const notifSnap = await getDocs(notifQuery);
    if (!notifSnap.empty) {
      const batch = writeBatch(db);
      notifSnap.forEach((nDoc) => {
        batch.update(nDoc.ref, {
          is_read: true,
          recipient_id: user.uid,
          read_at: serverTimestamp(),
        });
      });
      await batch.commit();
    }
  } catch {
    // non-fatal
  }
}

/**
 * Mengarsipkan atau mengembalikan percakapan dari arsip.
 * Arsip hanya menyembunyikan dari tampilan utama — TIDAK pernah menghapus data!
 */
export async function toggleArchiveConversation(
  conversationId: string,
  user: AppUser,
  archive: boolean
): Promise<void> {
  const convRef = doc(db, 'conversations', conversationId);
  await updateDoc(convRef, {
    archived_by: archive ? arrayUnion(user.email) : arrayRemove(user.email),
    updated_at: serverTimestamp(),
  });
}

/**
 * Subscribe notifikasi baru yang belum dibaca untuk pengguna saat ini.
 */
export function subscribeUnreadNotifications(
  user: AppUser,
  onUpdate: (notifications: AppNotification[]) => void
): Unsubscribe {
  const q = query(
    collection(db, 'notifications'),
    where('recipient_email', '==', user.email),
    where('is_read', '==', false)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: AppNotification[] = snapshot.docs
        .map((d) => {
          const data = d.data();
          return {
            id: d.id,
            notification_id: String(data.notification_id || d.id),
            recipient_id: String(data.recipient_id || ''),
            recipient_email: String(data.recipient_email || ''),
            sender_id: String(data.sender_id || ''),
            conversation_id: String(data.conversation_id || ''),
            message_id: String(data.message_id || ''),
            type: (data.type === 'NEW_REPLY' ? 'NEW_REPLY' : 'NEW_MESSAGE') as 'NEW_MESSAGE' | 'NEW_REPLY',
            title: String(data.title || 'Ruang Aman'),
            body: String(data.body || 'Kamu menerima pesan baru di Ruang Aman.'),
            is_read: Boolean(data.is_read),
            created_at: timestampToIso(data.created_at),
          };
        })
        .sort(
          (a, b) =>
            new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
        );

      onUpdate(items);
    },
    () => {
      // silent fail if rules not yet deployed
    }
  );
}

/**
 * Mencari pesan lama di seluruh percakapan pengguna berdasarkan kata kunci.
 */
export async function searchConversationIdsByKeyword(
  conversations: ConversationSummary[],
  keyword: string
): Promise<Set<string>> {
  const clean = keyword.trim().toLowerCase();
  const matched = new Set<string>();
  if (!clean) return matched;

  for (const conv of conversations) {
    // Check conversation metadata first
    if (
      conv.subject.toLowerCase().includes(clean) ||
      conv.emotion_tags.some((t) => t.toLowerCase().includes(clean))
    ) {
      matched.add(conv.id);
      continue;
    }

    // Check message bodies in this thread
    try {
      const msgsSnap = await getDocs(
        collection(db, 'conversations', conv.id, 'messages')
      );
      const foundInMsg = msgsSnap.docs.some((d) => {
        const content = String(d.data().content || '').toLowerCase();
        const senderName = String(d.data().sender_name || '').toLowerCase();
        return content.includes(clean) || senderName.includes(clean);
      });
      if (foundInMsg) {
        matched.add(conv.id);
      }
    } catch {
      // skip inaccessible
    }
  }

  return matched;
}

/**
 * Helper utilitas untuk menghitung jumlah pesan belum dibaca untuk pengguna pada sebuah percakapan.
 */
export function getUnreadCountForUser(conv: ConversationSummary, user: AppUser): number {
  const key = emailToMapKey(user.email);
  const count = conv.unread_counts?.[key];
  if (typeof count === 'number') return count;
  return conv.unread_by.includes(user.email) ? 1 : 0;
}

/**
 * Helper utilitas untuk mengecek apakah percakapan diarsipkan oleh pengguna saat ini.
 */
export function isConversationArchivedByUser(conv: ConversationSummary, user: AppUser): boolean {
  return conv.archived_by.includes(user.email) || conv.archived_by.includes(user.uid);
}
