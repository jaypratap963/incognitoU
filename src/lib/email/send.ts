import { serverEnv } from '@/lib/config/env';

export interface OutgoingMail { to: string; subject: string; text: string; html: string }

export function otpMail(to: string, code: string, minutes: number): OutgoingMail {
  const text = `Your incognitoU sign-in code is ${code}.\nIt expires in ${minutes} minutes. If you didn't ask for it, ignore this email.`;
  const html = `<div style="font-family:system-ui,sans-serif;max-width:420px;margin:auto;padding:24px">
  <p style="font-size:16px;color:#2e1065">Your incognitoU sign-in code:</p>
  <p style="font-size:36px;font-weight:800;letter-spacing:6px;color:#4c1d95;margin:8px 0">${code}</p>
  <p style="font-size:14px;color:#555">It expires in ${minutes} minutes. If you didn't ask for it, ignore this email.</p></div>`;
  return { to, subject: 'Your incognitoU sign-in code', text, html };
}

/** Sends one transactional email. The recipient address is never stored by us. */
export async function sendMail(mail: OutgoingMail): Promise<void> {
  const env = serverEnv();
  if (env.EMAIL_DRIVER === 'console') {
    // Dev only (blocked in production by env validation). Never logs in prod.
    console.log(`\n[incognitoU dev mail] to=${mail.to}\n${mail.text}\n`);
    return;
  }
  if (env.EMAIL_DRIVER === 'resend') {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: `${env.EMAIL_FROM_NAME} <${env.EMAIL_FROM_ADDRESS}>`,
        to: [mail.to], subject: mail.subject, text: mail.text, html: mail.html,
      }),
    });
    if (!res.ok) throw new Error(`resend failed: ${res.status}`);
    return;
  }
  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': env.BREVO_API_KEY as string, 'Content-Type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      sender: { name: env.EMAIL_FROM_NAME, email: env.EMAIL_FROM_ADDRESS },
      to: [{ email: mail.to }], subject: mail.subject, textContent: mail.text, htmlContent: mail.html,
    }),
  });
  if (!res.ok) throw new Error(`brevo failed: ${res.status}`);
}
