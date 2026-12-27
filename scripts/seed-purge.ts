import './_env';
import { createAdminClient } from '../src/lib/supabase/admin';

async function main() {
  const admin = createAdminClient();
  const { data, error } = await admin.from('users').select('id').eq('is_test', true);
  if (error) throw error;
  for (const row of data ?? []) await admin.auth.admin.deleteUser(row.id as string); // cascades to users
  console.log(`Deleted ${data?.length ?? 0} seeded test user(s).`);
}
main().catch((e) => { console.error(e); process.exit(1); });
