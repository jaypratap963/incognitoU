'use client';
import { useState } from 'react';
import { LoginForm, ResetForm } from './AuthForms';

export function AdminLoginPanel() {
  const [reset, setReset] = useState(false);
  return reset ? (
    <div className="space-y-4">
      <ResetForm purpose="admin" />
      <button className="text-sm font-semibold text-iu-700 hover:underline" onClick={() => setReset(false)}>Back to log in</button>
    </div>
  ) : <LoginForm purpose="admin" onForgot={() => setReset(true)} />;
}
