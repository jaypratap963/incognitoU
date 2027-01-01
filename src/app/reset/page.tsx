import { AuthShell } from '@/components/AuthShell';
import { ResetForm } from '@/components/AuthForms';

export const metadata = { title: 'Reset password' };
export default function ResetPage() {
  return <AuthShell title="Reset your password"><ResetForm /></AuthShell>;
}
