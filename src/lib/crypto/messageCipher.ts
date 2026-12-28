import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const KEY_ID = 1; // bump when rotating MESSAGE_ENC_KEY; old messages are purged after 72h anyway

export function parseMessageKey(b64: string | undefined): Buffer {
  if (!b64) throw new Error('MESSAGE_ENC_KEY is not set (run: npm run gen:secrets)');
  const key = Buffer.from(b64, 'base64');
  if (key.length !== 32) throw new Error('MESSAGE_ENC_KEY must be 32 bytes, base64 encoded');
  return key;
}

/** AES-256-GCM. Layout: kid(1) | iv(12) | tag(16) | ciphertext. AAD binds the blob to its match and message id. */
export function encryptMessage(key: Buffer, matchId: string, messageId: string, plaintext: string): Buffer {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(`${matchId}|${messageId}`));
  const ct = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  return Buffer.concat([Buffer.from([KEY_ID]), iv, cipher.getAuthTag(), ct]);
}

export function decryptMessage(key: Buffer, matchId: string, messageId: string, blob: Buffer): string {
  if (blob.length < 30 || blob[0] !== KEY_ID) throw new Error('unsupported ciphertext');
  const iv = blob.subarray(1, 13);
  const tag = blob.subarray(13, 29);
  const ct = blob.subarray(29);
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAAD(Buffer.from(`${matchId}|${messageId}`));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ct), decipher.final()]).toString('utf8');
}

/** PostgREST sends/receives bytea as a "\x..." hex string. */
export const toPgBytea = (b: Buffer): string => `\\x${b.toString('hex')}`;
export const fromPgBytea = (s: string): Buffer => Buffer.from(s.replace(/^\\x/, ''), 'hex');
