import { redirect } from 'next/navigation';
import { ChatClient } from '@/components/ChatClient';
import { createClient } from '@/lib/supabase/server';

export const metadata = { title: 'Chat' };

export default async function ChatPage({ params }: { params: Promise<{ matchId: string }> }) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/sign-in');
  const { matchId } = await params;
  return <ChatClient matchId={matchId} />;
}
