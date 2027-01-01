import { randomBytes } from 'node:crypto';

console.log('Paste these into .env.local (and into Vercel env vars later). Keep them secret and BACK THEM UP.\n');
console.log(`EMAIL_PEPPER=${randomBytes(32).toString('hex')}`);
console.log(`MESSAGE_ENC_KEY=${randomBytes(32).toString('base64')}`);
console.log(`PII_ENC_KEY=${randomBytes(32).toString('base64')}`);
