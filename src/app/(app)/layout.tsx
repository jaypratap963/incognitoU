import { redirect } from 'next/navigation';
import { TabBar } from '@/components/TabBar';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  const { data: me } = await createAdminClient().from('users').select('onboarded_at,status').eq('id', user.id).maybeSingle();
  if (!me) redirect('/login');
  if (me.status === 'banned') redirect('/appeal');
  if (!me.onboarded_at) redirect('/onboarding');
  return (
    <>
      <div className="mx-auto min-h-dvh w-full max-w-md px-4 pb-28 pt-[max(1.25rem,env(safe-area-inset-top))] md:max-w-xl">{children}</div>
      <TabBar />
    </>
  );
}
