import { AdminMfa } from '@/components/AdminMfa';
import { requireAdminSession } from '@/lib/auth/requireAdmin';

export default async function AdminMfaPage() {
  await requireAdminSession();
  return (
    <div className="mx-auto max-w-md space-y-6">
      <h1 className="text-4xl font-black">Two-factor check</h1>
      <AdminMfa />
    </div>
  );
}
