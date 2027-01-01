import { AuthShell } from '@/components/AuthShell';
import { AppealForm } from '@/components/AppealForm';

export const metadata = { title: 'Appeal a decision' };
export default function AppealPage() {
  return (
    <AuthShell title="Appeal a decision" subtitle="If your account was suspended or closed and you think that was a mistake, tell us what happened. A person will review it.">
      <AppealForm />
    </AuthShell>
  );
}
