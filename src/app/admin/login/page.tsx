import { AuthShell } from '@/components/AuthShell';
import { AdminLoginPanel } from '@/components/AdminLoginPanel';

export const metadata = { title: 'Admin log in', robots: { index: false, follow: false } };
export default function AdminLogin() {
  return <AuthShell title="Admin log in" subtitle="Team access only."><AdminLoginPanel /></AuthShell>;
}
