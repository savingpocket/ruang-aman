import assert from 'node:assert';
import fs from 'node:fs';
import { encryptMessage, decryptMessage } from '../src/server/crypto.ts';
import { secureStore } from '../src/server/storage.ts';
import { buildPrivacySafePushPayload, isInvalidFcmTokenError } from '../src/server/fcm.ts';
import { isExpiredWebPushStatus } from '../src/server/webPush.ts';

async function runTestSuite() {
  console.log('--- Starting Ruang Aman Two-Way Async Messaging Test Suite ---');
  let passed = 0;
  let total = 0;

  async function test(name: string, fn: () => void | Promise<void>) {
    total++;
    try {
      await fn();
      console.log(`✅ [PASS] ${name}`);
      passed++;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`❌ [FAIL] ${name}:`, msg);
      throw err;
    }
  }

  secureStore.resetForTesting();

  // 1. Equal two-way user accounts
  await test('1. Both couple accounts exist with equal two-way rights (no one-way role restriction)', () => {
    const userA = secureStore.getUser('sender-user-id');
    const userB = secureStore.getUser('alika-user-id');
    assert.ok(userA, 'User A (Lulu) must exist');
    assert.ok(userB, 'User B (Alika) must exist');
    assert.strictEqual(userA.email, 'lulugeminks@gmail.com');
    assert.strictEqual(userB.email, 'alikahumairah04@gmail.com');
    assert.strictEqual(userA.partnerUid, userB.uid);
    assert.strictEqual(userB.partnerUid, userA.uid);
    assert.strictEqual((userA as unknown as Record<string, unknown>).role, undefined);
    assert.strictEqual((userB as unknown as Record<string, unknown>).role, undefined);
  });

  // 2. User A sends message to User B
  let threadIdA = '';
  let rootMessageIdA = '';
  await test('2. User A can send a new message to User B with SENT status and privacy-safe notification', async () => {
    const res = await secureStore.sendMessage({
      senderId: 'sender-user-id',
      content: 'Hari ini aku ingin cerita sesuatu yang dari kemarin aku pendam.',
      emotionTags: ['kangen', 'cemas'],
      subject: 'Cerita hari ini',
      clientRequestId: 'req-a-001',
    });

    assert.ok(res.conversationId);
    assert.ok(res.messageId);
    assert.strictEqual(res.status, 'SENT');
    assert.strictEqual(res.readAt, null);
    assert.strictEqual(res.replyToMessageId, null);
    assert.strictEqual(res.isDuplicate, false);

    threadIdA = res.conversationId;
    rootMessageIdA = res.messageId;

    // Verify notification is generic & does NOT contain private message text
    const notifsB = secureStore.getNotificationsForUser('alika-user-id');
    assert.strictEqual(notifsB.length, 1);
    assert.strictEqual(notifsB[0].title, 'Ruang Aman');
    assert.strictEqual(notifsB[0].body, 'Kamu menerima pesan baru di Ruang Aman.');
    assert.strictEqual(notifsB[0].body.includes('pendam'), false);
  });

  // 3. Idempotency check
  await test('3. Duplicate submission with same clientRequestId does not create duplicate message', async () => {
    const dup = await secureStore.sendMessage({
      senderId: 'sender-user-id',
      content: 'Duplikat yang tidak boleh tersimpan dua kali',
      emotionTags: ['kangen'],
      clientRequestId: 'req-a-001',
    });
    assert.strictEqual(dup.messageId, rootMessageIdA);
    assert.strictEqual(dup.isDuplicate, true);
  });

  // 4. Status lifecycle: DELIVERED when inbox fetched, READ ONLY when opened
  await test('4. Listing inbox marks incoming message DELIVERED (NOT READ), opening marks READ with read_at', async () => {
    const inboxB = secureStore.getConversationsForUser('alika-user-id');
    assert.strictEqual(inboxB.length, 1);
    assert.strictEqual(inboxB[0].id, threadIdA);
    assert.strictEqual(inboxB[0].last_message_status, 'DELIVERED');
    assert.strictEqual(inboxB[0].isRead, false);
    assert.strictEqual(inboxB[0].unreadCount, 1);

    // Opening thread marks READ
    const opened = await secureStore.openConversationThread(threadIdA, 'alika-user-id');
    assert.strictEqual(opened.messages.length, 1);
    assert.strictEqual(opened.messages[0].status, 'READ');
    assert.ok(opened.messages[0].read_at, 'read_at must be set when recipient opens thread');
    assert.strictEqual(
      opened.messages[0].content,
      'Hari ini aku ingin cerita sesuatu yang dari kemarin aku pendam.'
    );

    // Message remains permanently accessible on subsequent opens
    const reopened = await secureStore.openConversationThread(threadIdA, 'alika-user-id');
    assert.strictEqual(reopened.messages.length, 1);
    assert.strictEqual(reopened.messages[0].content, opened.messages[0].content);
  });

  // 5. User B replies to User A inside the SAME thread
  let replyIdB1 = '';
  await test('5. User B can reply to User A in the exact same thread_id with reply_to_message_id', async () => {
    const reply = await secureStore.sendMessage({
      senderId: 'alika-user-id',
      threadId: threadIdA,
      replyToMessageId: rootMessageIdA,
      content: 'Aku baca semuanya. Makasih sudah mau cerita.',
      clientRequestId: 'req-b-reply-001',
    });

    assert.strictEqual(reply.threadId, threadIdA);
    assert.strictEqual(reply.replyToMessageId, rootMessageIdA);
    assert.strictEqual(reply.status, 'SENT');
    replyIdB1 = reply.messageId;

    // User A receives privacy-safe reply notification
    const notifsA = secureStore.getNotificationsForUser('sender-user-id');
    assert.strictEqual(notifsA.length, 1);
    assert.strictEqual(notifsA[0].body, 'Kamu menerima balasan baru di Ruang Aman.');
    assert.strictEqual(notifsA[0].body.includes('Makasih'), false);
  });

  // 6. User A replies back to User B (multi-turn thread)
  await test('6. User A can read User B reply and reply back in the same thread without limit', async () => {
    const openedByA = await secureStore.openConversationThread(threadIdA, 'sender-user-id');
    assert.strictEqual(openedByA.messages.length, 2);
    assert.strictEqual(openedByA.messages[1].id, replyIdB1);
    assert.strictEqual(openedByA.messages[1].status, 'READ');

    const replyA2 = await secureStore.sendMessage({
      senderId: 'sender-user-id',
      threadId: threadIdA,
      replyToMessageId: replyIdB1,
      content: 'Aku senang kamu mau mendengarkan.',
      clientRequestId: 'req-a-reply-002',
    });

    const replyB2 = await secureStore.sendMessage({
      senderId: 'alika-user-id',
      threadId: threadIdA,
      replyToMessageId: replyA2.messageId,
      content: 'Aku akan selalu berusaha memahami kamu.',
      clientRequestId: 'req-b-reply-002',
    });

    assert.strictEqual(replyB2.threadId, threadIdA);

    const fullThread = await secureStore.openConversationThread(threadIdA, 'sender-user-id');
    assert.strictEqual(fullThread.messages.length, 4);
    assert.strictEqual(fullThread.messages[0].reply_to_message_id, null);
    assert.strictEqual(fullThread.messages[1].reply_to_message_id, rootMessageIdA);
    assert.strictEqual(fullThread.messages[2].reply_to_message_id, replyIdB1);
    assert.strictEqual(fullThread.messages[3].reply_to_message_id, replyA2.messageId);
  });

  // 7. User B initiates a brand-new conversation to User A
  await test('7. User B can initiate a new conversation to User A (symmetric two-way messaging)', async () => {
    const res = await secureStore.sendMessage({
      senderId: 'alika-user-id',
      content: 'Hai, hari ini aku kepikiran kamu terus.',
      emotionTags: ['bahagia'],
      subject: 'Dari Alika',
      clientRequestId: 'req-b-new-001',
    });

    assert.notStrictEqual(res.conversationId, threadIdA);
    const inboxA = secureStore.getConversationsForUser('sender-user-id');
    assert.strictEqual(inboxA.length, 2);
    assert.strictEqual(inboxA.some((c) => c.id === res.conversationId), true);
  });

  // 8. Archive hides from main inbox without deleting & search finds old messages
  await test('8. Archiving hides conversation without deleting; search finds old messages', async () => {
    secureStore.setArchiveState(threadIdA, 'alika-user-id', true);

    const mainInboxB = secureStore.getConversationsForUser('alika-user-id');
    assert.strictEqual(mainInboxB.some((c) => c.id === threadIdA), false);

    const archivedInboxB = secureStore.getConversationsForUser('alika-user-id', {
      onlyArchived: true,
    });
    assert.strictEqual(archivedInboxB.some((c) => c.id === threadIdA), true);

    // Search still finds archived/old message when includeArchived is true
    const searchRes = secureStore.getConversationsForUser('alika-user-id', {
      includeArchived: true,
      search: 'memahami kamu',
    });
    assert.strictEqual(searchRes.length, 1);
    assert.strictEqual(searchRes[0].id, threadIdA);

    // Unarchive restores it
    secureStore.setArchiveState(threadIdA, 'alika-user-id', false);
    const restoredInboxB = secureStore.getConversationsForUser('alika-user-id');
    assert.strictEqual(restoredInboxB.some((c) => c.id === threadIdA), true);
  });

  // 9. Unauthorized account cannot access or reply to conversations
  await test('9. Unauthorized accounts are strictly blocked from reading or replying to threads', async () => {
    await assert.rejects(
      async () => {
        await secureStore.openConversationThread(threadIdA, 'stranger-uid');
      },
      /Akses ditolak/
    );

    await assert.rejects(
      async () => {
        await secureStore.sendMessage({
          senderId: 'stranger-uid',
          threadId: threadIdA,
          content: 'Penyusup',
          clientRequestId: 'req-stranger-001',
        });
      },
      /tidak terdaftar|Akses ditolak/
    );
  });

  // 10. Non-destructive legacy message migration
  await test('10. Legacy one-way messages migrate cleanly into threads without losing timestamps or content', async () => {
    const legacyCreatedAt = '2026-01-15T10:30:00.000Z';
    const legacyReadAt = '2026-01-15T12:00:00.000Z';
    const migrated = secureStore.migrateLegacyMessage({
      id: 'legacy_msg_001',
      senderId: 'sender-user-id',
      recipientId: 'alika-user-id',
      content: 'Surat lama sebelum sistem dua arah.',
      emotionTags: ['kangen'],
      createdAt: legacyCreatedAt,
      readAt: legacyReadAt,
    });

    const opened = await secureStore.openConversationThread(
      migrated.conversationId,
      'alika-user-id'
    );
    assert.strictEqual(opened.messages.length, 1);
    assert.strictEqual(opened.messages[0].content, 'Surat lama sebelum sistem dua arah.');
    assert.strictEqual(opened.messages[0].created_at, legacyCreatedAt);
    assert.strictEqual(opened.messages[0].read_at, legacyReadAt);
    assert.strictEqual(opened.messages[0].status, 'READ');
  });

  // 11. AES-256-GCM encryption integrity
  await test('11. AES-256-GCM generates unique nonces and verifies auth tags', () => {
    const text = 'Rahasia ruang aman';
    const enc1 = encryptMessage(text);
    const enc2 = encryptMessage(text);
    assert.notStrictEqual(enc1.nonce, enc2.nonce);
    assert.strictEqual(decryptMessage(enc1), text);
    assert.strictEqual(decryptMessage(enc2), text);
  });

  // 12. Firestore Security Rules & Remember Me Auth verification
  await test('12. Firestore Security Rules enforce participant isolation, no deletes, and Firebase Remember Me exists', () => {
    const rules = fs.readFileSync('./firestore.rules', 'utf8');
    assert.ok(rules.includes('match /conversations/{conversationId}'));
    assert.ok(rules.includes('match /messages/{messageId}'));
    assert.ok(rules.includes('isParticipant('));
    assert.ok(rules.includes('allow delete: if false;'));
    assert.ok(rules.includes("!('password' in data)"));
    assert.ok(rules.includes("!('content' in data)"));
    assert.ok(rules.includes("'reply_to_message_id'"));

    const authFile = fs.readFileSync('./src/lib/firebaseAuth.ts', 'utf8');
    assert.ok(authFile.includes('browserLocalPersistence'));
    assert.ok(authFile.includes('browserSessionPersistence'));
    assert.ok(authFile.includes('setPersistence'));

    const blueprint = JSON.parse(fs.readFileSync('./firebase-blueprint.json', 'utf8'));
    assert.ok(blueprint.entities.UserProfile);
    assert.ok(blueprint.entities.Conversation);
    assert.ok(blueprint.entities.Message);
    assert.ok(blueprint.entities.Notification);
  });

  // 13. Privacy-safe FCM push payload & invalid token cleanup detection
  await test('13. FCM push payloads use exact generic copy, deep-link URL, and never expose private content', () => {
    const newMsgPayload = buildPrivacySafePushPayload({
      type: 'NEW_MESSAGE',
      conversationId: 'conv_123',
      messageId: 'msg_456',
    });
    assert.strictEqual(newMsgPayload.title, 'Ruang Aman');
    assert.strictEqual(newMsgPayload.body, 'Kamu menerima pesan baru.');
    assert.strictEqual(newMsgPayload.data.conversation_id, 'conv_123');
    assert.strictEqual(newMsgPayload.data.message_id, 'msg_456');
    assert.strictEqual(newMsgPayload.data.url, '/?conversation=conv_123');
    assert.strictEqual((newMsgPayload.data as Record<string, unknown>).content, undefined);

    const replyPayload = buildPrivacySafePushPayload({
      type: 'NEW_REPLY',
      conversationId: 'conv_123',
      messageId: 'msg_789',
    });
    assert.strictEqual(replyPayload.body, 'Kamu mendapatkan balasan baru.');

    const reminderPayload = buildPrivacySafePushPayload({
      type: 'UNREAD_REMINDER',
      conversationId: 'conv_123',
      messageId: 'msg_789',
    });
    assert.strictEqual(reminderPayload.body, 'Ada pesan yang belum sempat kamu baca.');

    assert.strictEqual(isInvalidFcmTokenError('messaging/registration-token-not-registered'), true);
    assert.strictEqual(isInvalidFcmTokenError('messaging/invalid-registration-token'), true);
    assert.strictEqual(isInvalidFcmTokenError('messaging/internal-error'), false);

    assert.strictEqual(isExpiredWebPushStatus(410), true);
    assert.strictEqual(isExpiredWebPushStatus(404), true);
    assert.strictEqual(isExpiredWebPushStatus(201), false);
  });

  // 14. Service Worker iOS 26 Web Push & Firestore push_subscriptions rules verification
  await test('14. Service Worker handles iOS 26 Web Push, deep-linking, subscription rotation, and Firestore rules protect push_subscriptions', () => {
    const sw = fs.readFileSync('./public/sw.js', 'utf8');
    assert.ok(sw.includes("addEventListener('push'"));
    assert.ok(sw.includes("addEventListener('notificationclick'"));
    assert.ok(sw.includes("addEventListener('pushsubscriptionchange'"));
    assert.ok(sw.includes('validateSafeTargetUrl'));
    assert.ok(sw.includes('OPEN_CONVERSATION'));
    assert.ok(sw.includes("url.pathname.startsWith('/api/')"));

    const rules = fs.readFileSync('./firestore.rules', 'utf8');
    assert.ok(rules.includes('match /devices/{deviceId}'));
    assert.ok(rules.includes('match /push_subscriptions/{deviceId}'));
    assert.ok(rules.includes('match /settings/{settingId}'));
    assert.ok(rules.includes('match /pushDeliveries/{deliveryId}'));
  });

  console.log(`\n🎉 Test Suite Completed: ${passed}/${total} tests passed!`);
}

runTestSuite().catch((err) => {
  console.error('Test suite failed:', err);
  process.exit(1);
});
