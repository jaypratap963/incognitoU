import { piiKey } from '@/lib/config/env';
import { decryptMessage, encryptMessage, fromPgBytea, toPgBytea } from './messageCipher';

/** Encrypts sensitive text (email, UPI ID, report snapshot) with PII_ENC_KEY, bound to a purpose + record id. */
export const sealText = (purpose: 'email' | 'upi' | 'snapshot', id: string, text: string): string =>
  toPgBytea(encryptMessage(piiKey(), purpose, id, text));

export const openText = (purpose: 'email' | 'upi' | 'snapshot', id: string, pg: string): string =>
  decryptMessage(piiKey(), purpose, id, fromPgBytea(pg));
