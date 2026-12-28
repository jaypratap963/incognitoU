import type { SupabaseClient } from '@supabase/supabase-js';
import { generateAlias } from '@/lib/alias/generate';

/**
 * Supabase Auth only ever sees this synthetic address, derived from the email HMAC.
 * The real college email is never stored.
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
}

export async function findMember(admin: SupabaseClient, emailHash: string): Promise<MemberRow | null> {
  const { data, error } = await admin
    .from('users')
    .select('id,status,suspended_until,onboarded_at')
    .eq('email_hash', emailHash)
    .maybeSingle();
  if (error) throw new Error(`member lookup failed: ${error.message}`);
  return (data as MemberRow | null) ?? null;
}

async function ensureAuthUser(admin: SupabaseClient, email: string): Promise<{ id: string; isNew: boolean }> {
  const { data, error } = await admin.auth.admin.createUser({ email, email_confirm: true });
  if (!error && data.user) return { id: data.user.id, isNew: true };
  if (error?.code !== 'email_exists') throw new Error(`createUser failed: ${error?.message}`);

  // For an existing address, generateLink returns that user (no email is sent).
  const link = await admin.auth.admin.generateLink({ type: 'magiclink', email });
  if (link.error || !link.data.user) throw new Error(`auth user lookup failed: ${link.error?.message}`);
  return { id: link.data.user.id, isNew: false };
}

/** Creates auth user + users row. Safe against concurrent sign-ups (unique email_hash). */
export async function createMember(
  admin: SupabaseClient,
  p: { emailHash: string; domain: string; seed?: SeedProfile },
): Promise<string> {
  const { id, isNew } = await ensureAuthUser(admin, syntheticEmail('u', p.emailHash, p.domain));

  const now = new Date().toISOString();
  const { error: insErr } = await admin.from('users').insert({
    id,
    email_hash: p.emailHash,
    alias: generateAlias(),
    age_confirmed_at: now,
    is_test: Boolean(p.seed),
    ...(p.seed ? { gender: p.seed.gender, intent: p.seed.intent, interests: p.seed.interests, onboarded_at: now } : {}),
  });
  if (insErr) {
    if (insErr.code === '23505') {
      // Another request inserted the row first, so don't delete its auth user.
      const existing = await findMember(admin, p.emailHash);
      if (existing) return existing.id;
    }
    if (isNew) await admin.auth.admin.deleteUser(id);
    throw new Error(`users insert failed: ${insErr.message}`);
  }
  return id;
}

export async function findAdminId(admin: SupabaseClient, emailHash: string): Promise<string | null> {
  const { data, error } = await admin.from('admins').select('user_id').eq('email_hash', emailHash).maybeSingle();
  if (error) throw new Error(`admin lookup failed: ${error.message}`);
  return (data as { user_id: string } | null)?.user_id ?? null;
}

export async function createAdmin(admin: SupabaseClient, p: { emailHash: string; domain: string }): Promise<string> {
  const { id, isNew } = await ensureAuthUser(admin, syntheticEmail('a', p.emailHash, p.domain));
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
  return id;
}

/** Returns a one-time token_hash that the caller exchanges for a session cookie. */
export async function mintLoginTokenHash(admin: SupabaseClient, authUserId: string): Promise<string> {
  const { data: u, error: uErr } = await admin.auth.admin.getUserById(authUserId);
  if (uErr || !u.user?.email) throw new Error(`getUserById failed: ${uErr?.message}`);
  const { data, error } = await admin.auth.admin.generateLink({ type: 'magiclink', email: u.user.email });
  if (error || !data.properties?.hashed_token) throw new Error(`generateLink failed: ${error?.message}`);
  return data.properties.hashed_token;
}
