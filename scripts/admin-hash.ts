import './_env';
import { hashEmail } from '../src/lib/crypto/emailHash';
import { serverEnv } from '../src/lib/config/env';

const email = process.argv[2];
if (!email) {
  console.error('Usage: npm run admin:hash -- you@example.com');
  process.exit(1);
}
console.log(hashEmail(email, serverEnv().EMAIL_PEPPER));
console.log('\nAdd it to ADMIN_EMAIL_HASHES in .env.local (comma-separated for several admins).');
