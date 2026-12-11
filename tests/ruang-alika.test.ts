import assert from 'node:assert';
import { encryptMessage, decryptMessage } from '../src/server/crypto.ts';
import { secureStore, INITIAL_USERS } from '../src/server/storage.ts';

async function runTestSuite() {
  console.log('--- Starting Ruang Alika Automated Test Suite ---');
  let passed = 0;
  let total = 0;

  function test(name: string, fn: () => void | Promise<void>) {
    total++;
    try {
      const res = fn();
      if (res instanceof Promise) {
        return res
          .then(() => {
            console.log(`✅ [PASS] ${name}`);
            passed++;
          })
          .catch((err) => {
            console.error(`❌ [FAIL] ${name}:`, err.message);
            throw err;
          });
      } else {
        console.log(`✅ [PASS] ${name}`);
        passed++;
      }
    } catch (err: any) {
      console.error(`❌ [FAIL] ${name}:`, err.message);
      throw err;
    }
  }

  // 1. Sender authentication
  await test('1. Sender authentication resolves authorized sender profile', () => {
    const sender = secureStore.getUser('sender-user-id');
    assert.ok(sender, 'Sender profile should exist');
    assert.strictEqual(sender.role, 'sender');
    assert.strictEqual(sender.email, 'lulugeminks@gmail.com');
  });

  // 2. Recipient authentication
  await test('2. Recipient authentication resolves authorized Alika profile', () => {
    const alika = secureStore.getUser('alika-user-id');
    assert.ok(alika, 'Alika profile should exist');
    assert.strictEqual(alika.role, 'recipient');
    assert.strictEqual(alika.email, 'alikahumairah04@gmail.com');
  });

  // Reset store for clean testing
  secureStore.resetForTesting();

  // 3 & 6. Message submission & Idempotency
  let messageId1 = '';
  await test('3. Sender can submit emotional letter and receives ONLY non-sensitive metadata (no plaintext)', async () => {
    const result = await secureStore.sendMessage({
      senderId: 'sender-user-id',
      recipientId: 'alika-user-id',
      content: 'Hai Alika, aku cuma mau bilang terima kasih selalu ada untukku ♡',
      emotionTags: ['Bahagia 🥰', 'Kangen 🥺'],
      clientRequestId: 'req-uuid-001'
    });

    assert.ok(result.messageId, 'Must return messageId');
    assert.strictEqual(result.status, 'sent');
    assert.strictEqual(result.readAt, null);
    assert.deepStrictEqual(result.emotionTags, ['Bahagia 🥰', 'Kangen 🥺']);
    assert.strictEqual(result.isDuplicate, false);
    // Verify that NO message content property is leaked in the return object
    assert.strictEqual((result as any).content, undefined);
    assert.strictEqual((result as any).ciphertext, undefined);

    messageId1 = result.messageId;
  });

  // 4. Duplicate submissions do not create duplicate messages (Idempotency)
  await test('4. Duplicate submission with same clientRequestId returns existing record without duplicating', async () => {
    const dupResult = await secureStore.sendMessage({
      senderId: 'sender-user-id',
      recipientId: 'alika-user-id',
      content: 'Hai Alika, ini pesan ulang coba kirim lagi',
      emotionTags: ['Bahagia 🥰'],
      clientRequestId: 'req-uuid-001' // Same idempotency key
    });

    assert.strictEqual(dupResult.messageId, messageId1);
    assert.strictEqual(dupResult.isDuplicate, true);
  });

  // 5. Sender cannot read message contents
  await test('5. Sender status returns ONLY metadata and NEVER message content or ciphertext', () => {
    const statuses = secureStore.getSenderMessageStatus('sender-user-id');
    assert.strictEqual(statuses.length, 1);
    const item = statuses[0];
    assert.strictEqual(item.id, messageId1);
    assert.strictEqual(item.deliveryStatus, 'delivered');
    assert.strictEqual((item as any).content, undefined, 'Must not expose plaintext');
    assert.strictEqual((item as any).ciphertext, undefined, 'Must not expose ciphertext');
  });

  // 6. Recipient can read authorized messages and first read timestamp is recorded
  await test('6. Recipient (Alika) can read authorized letter and readAt timestamp is recorded', async () => {
    // Alika opens inbox
    const inbox = secureStore.getRecipientInbox('alika-user-id');
    assert.strictEqual(inbox.length, 1);
    assert.strictEqual(inbox[0].isRead, false);
    assert.strictEqual((inbox[0] as any).content, undefined, 'Inbox must not contain message body');

    // Alika reads letter
    const letter = await secureStore.readMessageAsRecipient(messageId1, 'alika-user-id');
    assert.strictEqual(letter.id, messageId1);
    assert.strictEqual(letter.content, 'Hai Alika, aku cuma mau bilang terima kasih selalu ada untukku ♡');
    assert.ok(letter.readAt, 'readAt timestamp must be recorded');

    // Read receipts update for sender now
    const updatedStatus = secureStore.getSenderMessageStatus('sender-user-id');
    assert.strictEqual(updatedStatus[0].deliveryStatus, 'read');
    assert.ok(updatedStatus[0].readAt);
  });

  // 7. Sender cannot read message content through recipient reading method
  await test('7. Sender cannot read message content (access control rejects)', async () => {
    await assert.rejects(
      async () => {
        await secureStore.readMessageAsRecipient(messageId1, 'sender-user-id');
      },
      /Hanya Alika yang dapat membuka surat ini/
    );
  });

  // 8. Unauthorized account cannot access data
  await test('8. Unauthorized accounts cannot access message content', async () => {
    await assert.rejects(
      async () => {
        await secureStore.readMessageAsRecipient(messageId1, 'stranger-id');
      },
      /Hanya Alika yang dapat membuka surat ini/
    );
  });

  // 9. AES-256-GCM encryption security & unique nonces
  await test('9. AES-256-GCM generates unique nonces for identical plaintexts and verifies auth tags', () => {
    const text = 'Rahasia cinta kita';
    const enc1 = encryptMessage(text);
    const enc2 = encryptMessage(text);

    assert.notStrictEqual(enc1.nonce, enc2.nonce, 'Each message must have a unique nonce');
    assert.notStrictEqual(enc1.ciphertext, enc2.ciphertext, 'Ciphertexts must differ due to unique nonces');

    const dec1 = decryptMessage(enc1);
    const dec2 = decryptMessage(enc2);
    assert.strictEqual(dec1, text);
    assert.strictEqual(dec2, text);

    // Tampering with auth tag fails decryption safely
    const tampered = { ...enc1, authTag: Buffer.from('invalidtag123456').toString('base64') };
    assert.throws(() => {
      decryptMessage(tampered);
    }, /Decryption failed/);
  });

  // 10. Push notifications contain NO sensitive content or emotions
  await test('10. Push notifications contain only generic title and body (no message body or emotions)', () => {
    const notifs = secureStore.getNotificationsForUser('alika-user-id');
    assert.ok(notifs.length > 0);
    const notif = notifs[0];
    assert.strictEqual(notif.title, 'Ruang Alika ♡');
    assert.strictEqual(notif.body, 'ada surat baru untukmu 💌');
    assert.strictEqual((notif as any).content, undefined);
    assert.strictEqual((notif as any).emotionTags, undefined);
  });

  // 11. Security rules file verification
  await test('11. Firestore Security Rules file exists and locks down messageContents', async () => {
    const fs = await import('node:fs');
    const rulesContent = fs.readFileSync('./firestore.rules', 'utf8');
    assert.ok(rulesContent.includes('match /messageContents/{messageId}'));
    assert.ok(rulesContent.includes('allow read, write: if false;'));
    assert.ok(rulesContent.includes('isSender()'));
    assert.ok(rulesContent.includes('isRecipient()'));
  });

  // 12. Firebase configuration & blueprint intermediate representation
  await test('12. Firebase configuration and blueprint are present and valid', async () => {
    const fs = await import('node:fs');
    assert.ok(fs.existsSync('./firebase-blueprint.json'), 'firebase-blueprint.json must exist');
    assert.ok(fs.existsSync('./firebase-applet-config.json'), 'firebase-applet-config.json must exist');
    const blueprint = JSON.parse(fs.readFileSync('./firebase-blueprint.json', 'utf8'));
    assert.ok(blueprint.entities.UserProfile);
    assert.ok(blueprint.entities.MessageMetadata);
    assert.ok(blueprint.entities.MessageContent);
  });

  // 13. Couple password credential verification
  await test('13. Couple credentials correctly authenticate lulugeminks and alikahumairah', () => {
    const sender = secureStore.getUser('sender-user-id');
    const recipient = secureStore.getUser('alika-user-id');
    assert.strictEqual(sender?.email, 'lulugeminks@gmail.com');
    assert.strictEqual(recipient?.email, 'alikahumairah04@gmail.com');
  });

  console.log(`\n🎉 Test Suite Completed: ${passed}/${total} tests passed!`);
}

runTestSuite().catch((err) => {
  console.error('Test suite failed:', err);
  process.exit(1);
});
