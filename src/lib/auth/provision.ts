import type { SupabaseClient } from '@supabase/supabase-js';
import { generateAlias } from '@/lib/alias/generate';
import { sealText } from '@/lib/crypto/vault';
import { createClient } from '@/lib/supabase/server';

/**
 * Supabase Auth only ever sees this synthetic address, derived from the email HMAC.
 * The real college email is never given to Supabase Auth.
 */
export function syntheticEmail(kind: 'u' | 'a', emailHash: string, domain: string): string {
  return `${kind}-${emailHash.slice(0, 48)}@${domain}`;
}

export interface SeedProfile {
  gender: 'f' | 'm' | 'other';
  intent: 'chat' | 'friends' | 'open';
  interests: string[];
}

export interface MemberRow {
  id: string;
  status: 'active' | 'suspended' | 'banned';
  suspended_until: string | null;
  onboarded_at: string | null;
  password_set_at: string | null;
  email_enc: string | null;
}

export async function findMember(admin: SupabaseClient, emailHash: string): Promise<MemberRow | null> {
  const { data, error } = await admin
    .from('users')
    .select('id,status,suspended_until,onboarded_at,password_set_at,email_enc')
    .eq('email_hash', emailHash)
    .maybeSingle();
  if (error) throw new Error(`member lookup failed: ${error.message}`);
  return (data as MemberRow | null) ?? null;
}

/** Creates the Auth user, or reuses an orphaned one (rows deleted but the Auth account remained). */
export async function ensureAuthUser(
  admin: SupabaseClient, email: string, password?: string,
): Promise<{ id: string; isNew: boolean }> {
  const { data, error } = await admin.auth.admin.createUser({ email, email_confirm: true, ...(password ? { password } : {}) });
  if (!error && data.user) return { id: data.user.id, isNew: true };
  if (error?.code !== 'email_exists') throw new Error(`createUser failed: ${error?.message}`);

  // For an existing address, generateLink returns that user (no email is sent).
  const link = await admin.auth.admin.generateLink({ type: 'magiclink', email });
  if (link.error || !link.data.user) throw new Error(`auth user lookup failed: ${link.error?.message}`);
  if (password) {
    const upd = await admin.auth.admin.updateUserById(link.data.user.id, { password });
    if (upd.error) throw new Error(`password update failed: ${upd.error.message}`);
  }
  return { id: link.data.user.id, isNew: false };
}

export interface CreateMemberInput {
  emailHash: string;
  /** normalized plaintext email, used once to store the encrypted admin-only copy */
  email: string;
  domain: string;
  password: string;
  referralCode?: string | null;
  seed?: SeedProfile;
}

/** Creates auth user + users row (+ referral link). Safe against concurrent sign-ups. */
export async function createMember(admin: SupabaseClient, p: CreateMemberInput): Promise<string> {
  const { id, isNew } = await ensureAuthUser(admin, syntheticEmail('u', p.emailHash, p.domain), p.password);

  let referrerId: string | null = null;
  if (p.referralCode) {
    const { data } = await admin.from('users').select('id').eq('referral_code', p.referralCode.toUpperCase()).maybeSingle();
    referrerId = (data?.id as string | undefined) ?? null;
  }

  const now = new Date().toISOString();
  let insErr: { code?: string; message: string } | null = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    const { error } = await admin.from('users').insert({
      id, email_hash: p.emailHash, email_enc: sealText('email', id, p.email), alias: generateAlias(),
      age_confirmed_at: now, password_set_at: now, referred_by: referrerId, is_test: Boolean(p.seed),
      ...(p.seed ? { gender: p.seed.gender, intent: p.seed.intent, interests: p.seed.interests, onboarded_at: now } : {}),
    });
    insErr = error;
    if (!error || !(error.code === '23505' && error.message.includes('referral_code'))) break; // retry only on a code clash
  }
  if (insErr) {
    if (insErr.code === '23505') {
      // Another request inserted the row first, so don't delete its auth user.
      const existing = await findMember(admin, p.emailHash);
      if (existing) return existing.id;
    }
    if (isNew) await admin.auth.admin.deleteUser(id);
    throw new Error(`users insert failed: ${insErr.message}`);
  }
  if (referrerId && referrerId !== id) {
    await admin.from('referrals').insert({ referrer_id: referrerId, invitee_id: id, code: p.referralCode!.toUpperCase() });
  }
  return id;
}

export async function findAdminId(admin: SupabaseClient, emailHash: string): Promise<string | null> {
  const { data, error } = await admin.from('admins').select('user_id').eq('email_hash', emailHash).maybeSingle();
  if (error) throw new Error(`admin lookup failed: ${error.message}`);
  return (data as { user_id: string } | null)?.user_id ?? null;
}

export async function createAdmin(admin: SupabaseClient, p: { emailHash: string; domain: string; password: string }): Promise<string> {
  const { id, isNew } = await ensureAuthUser(admin, syntheticEmail('a', p.emailHash, p.domain), p.password);
  const { error: insErr } = await admin.from('admins').insert({ user_id: id, email_hash: p.emailHash });
  if (insErr) {
    if (insErr.code === '23505') {
      const existing = await findAdminId(admin, p.emailHash);
      if (existing) return existing;
    }
    if (isNew) await admin.auth.admin.deleteUser(id);
    throw new Error(`admins insert failed: ${insErr.message}`);
  }
  return id;
}

export async function setPassword(admin: SupabaseClient, authUserId: string, password: string): Promise<void> {
  const { error } = await admin.auth.admin.updateUserById(authUserId, { password });
  if (error) throw new Error(`password update failed: ${error.message}`);
  await admin.from('users').update({ password_set_at: new Date().toISOString() }).eq('id', authUserId);
  await admin.rpc('revoke_user_sessions', { p_user: authUserId }); // sign out every other device
}

/** Password sign-in against the synthetic address; sets the session cookie. Returns false on a wrong password. */
export async function startPasswordSession(admin: SupabaseClient, authUserId: string, password: string): Promise<boolean> {
  const { data: u, error: uErr } = await admin.auth.admin.getUserById(authUserId);
  if (uErr || !u.user?.email) throw new Error(`getUserById failed: ${uErr?.message}`);
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email: u.user.email, password });
  return !error;
}

/** Returns a one-time token_hash that the caller exchanges for a session (used by test scripts). */
export async function mintLoginTokenHash(admin: SupabaseClient, authUserId: string): Promise<string> {
  const { data: u, error: uErr } = await admin.auth.admin.getUserById(authUserId);
  if (uErr || !u.user?.email) throw new Error(`getUserById failed: ${uErr?.message}`);
  const { data, error } = await admin.auth.admin.generateLink({ type: 'magiclink', email: u.user.email });
  if (error || !data.properties?.hashed_token) throw new Error(`generateLink failed: ${error?.message}`);
  return data.properties.hashed_token;
}
