import { AuthShell } from '@/components/AuthShell';
import { LoginForm } from '@/components/AuthForms';
import { redirectIfLoggedIn } from '@/lib/auth/guestOnly';

export const metadata = { title: 'Log in' };
export default async function LoginPage() {
  await redirectIfLoggedIn();
  return <AuthShell title="Welcome back" subtitle="Log in with your college email and password."><LoginForm /></AuthShell>;
}
