import Link from 'next/link';
import { LegalPage } from '@/components/LegalPage';

export const metadata = { title: 'Contact' };

export default function Contact() {
  const email = process.env.NEXT_PUBLIC_CONTACT_EMAIL;
  return (
    <LegalPage title="Contact" updated="January 2027">
      {email
        ? <p>Questions, data requests or feedback: <a href={`mailto:${email}`}>{email}</a></p>
        : <p>Contact details will be added here soon.</p>}
      <p>If your account was suspended or closed, please use the <Link href="/appeal">appeal form</Link> so a reviewer can look at it.</p>
      <p><strong>In an emergency or if you’re being threatened, blackmailed or stalked,</strong> contact the police, report at cybercrime.gov.in or call 1930, or reach your institution’s Internal Complaints Committee.</p>
    </LegalPage>
  );
}
