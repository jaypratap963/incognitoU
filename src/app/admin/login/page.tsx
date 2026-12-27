import { SignInForm } from '@/components/SignInForm';

export default function AdminLogin() {
  return (
    <div className="mx-auto max-w-md space-y-6">
      <h1 className="text-4xl font-black">Admin sign-in</h1>
      <p className="font-semibold text-white/85">Step 1 of 2: email code. Step 2: authenticator app.</p>
      <SignInForm purpose="admin" />
    </div>
  );
}
