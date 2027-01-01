export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_BYTES = 72; // bcrypt limit used by Supabase Auth

const COMMON = new Set(`password password1 password12 password123 passw0rd p@ssword p@ssw0rd 12345678 123456789 1234567890 11111111
00000000 87654321 qwertyui qwerty123 qwertyuiop qwerty12 1q2w3e4r 1q2w3e4r5t zaq12wsx asdfghjk asdfghjkl zxcvbnm1 abc12345 abcd1234
abcdefgh iloveyou iloveyou1 welcome1 welcome123 admin123 administrator letmein1 letmein123 monkey123 dragon123 football1 baseball1
sunshine1 princess1 superman1 batman123 master123 shadow123 michael1 jennifer1 trustno1 changeme changeme1 default1 login123
india123 india@123 delhi123 mumbai123 krishna1 krishna123 shivam123 radhe123 jaishreeram bharat123 hindustan sachin10 virat18 rohit45
mahi0707 dhoni007 cricket1 cricket123 student1 student123 college1 college123 university gla12345 gla@12345 incognitou incognito1
incognito123 anonymous1 anonymous qwertyu1 pass1234 pass@123 test1234 test@123 hello123 hello@123 abcd@1234 abc@1234 aaaaaaaa
a1b2c3d4 123123123 123456abc 12341234 12344321 147258369 159753456 741852963 987654321 9876543210`.split(/\s+/));

const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/** Returns an error message, or null when the password is acceptable. */
export function validatePassword(password: string, email?: string): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) return `Use at least ${MIN_PASSWORD_LENGTH} characters.`;
  if (Buffer.byteLength(password, 'utf8') > MAX_PASSWORD_BYTES) return 'That password is too long (72 bytes max).';
  if (/^(.)\1+$/.test(password)) return 'Choose a password that isn’t one repeated character.';
  const s = squash(password);
  if (COMMON.has(password.toLowerCase()) || COMMON.has(s)) return 'That password is too common. Pick something harder to guess.';
  if (email) {
    const local = squash(email.split('@')[0] ?? '');
    if (local.length >= 4 && s.includes(local)) return 'Don’t include your email name in your password.';
  }
  return null;
}
