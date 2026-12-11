import crypto from 'node:crypto';

// Default development key if not configured in environment (32 bytes)
const DEFAULT_FALLBACK_KEY = 'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90';

function getEncryptionKey(): Buffer {
  const envKey = process.env.MESSAGE_ENCRYPTION_KEY || DEFAULT_FALLBACK_KEY;
  // If key is 64 hex characters (32 bytes)
  if (envKey.length === 64 && /^[0-9a-fA-F]+$/.test(envKey)) {
    return Buffer.from(envKey, 'hex');
  }
  // Otherwise derive 32-byte key using SHA-256
  return crypto.createHash('sha256').update(envKey).digest();
}

export interface EncryptedPayload {
  ciphertext: string; // base64
  nonce: string; // base64 (12 bytes IV)
  authTag: string; // base64 (16 bytes GCM tag)
  encryptionVersion: 'v1';
}

/**
 * Encrypts a message using authenticated AES-256-GCM.
 * Generates a unique 12-byte nonce (IV) for each message.
 */
export function encryptMessage(plaintext: string): EncryptedPayload {
  if (typeof plaintext !== 'string' || plaintext.length === 0) {
    throw new Error('Plaintext must be a non-empty string');
  }

  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12); // Standard 96-bit nonce for AES-GCM
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);

  const ciphertext = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final()
  ]);

  const authTag = cipher.getAuthTag();

  return {
    ciphertext: ciphertext.toString('base64'),
    nonce: iv.toString('base64'),
    authTag: authTag.toString('base64'),
    encryptionVersion: 'v1'
  };
}

/**
 * Decrypts an AES-256-GCM encrypted payload.
 * Verifies authenticity with GCM auth tag before returning plaintext.
 */
export function decryptMessage(payload: EncryptedPayload): string {
  if (!payload || !payload.ciphertext || !payload.nonce || !payload.authTag) {
    throw new Error('Invalid encrypted payload structure');
  }

  const key = getEncryptionKey();
  const iv = Buffer.from(payload.nonce, 'base64');
  const authTag = Buffer.from(payload.authTag, 'base64');
  const ciphertext = Buffer.from(payload.ciphertext, 'base64');

  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);

  try {
    const plaintext = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final()
    ]);
    return plaintext.toString('utf8');
  } catch {
    // Deliberately generic error message to prevent oracle attacks or info leakage
    throw new Error('Decryption failed: integrity check or authentication tag mismatch');
  }
}
