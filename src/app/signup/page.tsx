import { Suspense } from 'react';
import { AuthShell } from '@/components/AuthShell';
import { SignupForm } from '@/components/AuthForms';
import { redirectIfLoggedIn } from '@/lib/auth/guestOnly';

export const metadata = { title: 'Sign up' };
export default async function SignupPage() {
  await redirectIfLoggedIn();
  return (
    <AuthShell title="Create your account" subtitle="Use your college email. Verified students only, 18+.">
      <Suspense><SignupForm /></Suspense>
    </AuthShell>
  );
}
