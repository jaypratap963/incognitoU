import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Logo } from '@/components/Logo';
import { SignInForm } from '@/components/SignInForm';
import { createClient } from '@/lib/supabase/server';

export const metadata = { title: 'Sign in' };

export default async function SignInPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (user) redirect('/lobby');

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-6 px-5 pb-16 pt-[max(2rem,env(safe-area-inset-top))]">
      <Link href="/" className="flex items-center gap-3 text-2xl font-black"><Logo size={40} />incognitoU</Link>
      <h1 className="text-4xl font-black leading-tight">Sign in or join</h1>
      <p className="text-lg font-semibold text-white/90">Use your college email. New here? Your code creates your account.</p>
      <SignInForm purpose="user" />
    </main>
  );
}
