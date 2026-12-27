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

/** Creates auth user + users row. Safe against concurrent sign-ups (unique email_hash). */
export async function createMember(
  admin: SupabaseClient,
  p: { emailHash: string; domain: string; seed?: SeedProfile },
): Promise<string> {
  const { data: created, error } = await admin.auth.admin.createUser({
    email: syntheticEmail('u', p.emailHash, p.domain),
    email_confirm: true,
  });
  if (error || !created.user) throw new Error(`createUser failed: ${error?.message}`);
  const id = created.user.id;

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
    await admin.auth.admin.deleteUser(id); // don't leave orphans
    if (insErr.code === '23505') {
      const existing = await findMember(admin, p.emailHash);
      if (existing) return existing.id;
    }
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
  const { data: created, error } = await admin.auth.admin.createUser({
    email: syntheticEmail('a', p.emailHash, p.domain),
    email_confirm: true,
  });
  if (error || !created.user) throw new Error(`createUser failed: ${error?.message}`);
  const id = created.user.id;
  const { error: insErr } = await admin.from('admins').insert({ user_id: id, email_hash: p.emailHash });
  if (insErr) {
    await admin.auth.admin.deleteUser(id);
    if (insErr.code === '23505') {
      const existing = await findAdminId(admin, p.emailHash);
      if (existing) return existing;
    }
    throw new Error(`admins insert failed: ${insErr.message}`);
  }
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
