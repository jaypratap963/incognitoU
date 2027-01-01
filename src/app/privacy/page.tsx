import { LegalPage } from '@/components/LegalPage';

export const metadata = { title: 'Privacy policy' };

export default function Privacy() {
  return (
    <LegalPage title="Privacy policy" updated="January 2027">
      <p>This explains what incognitoU collects, why, who can see it, and how long we keep it. We do not sell personal data, we do not run ads and we do not use advertising or third-party analytics trackers.</p>

      <h2>What we collect</h2>
      <ul>
        <li><strong>Email address.</strong> Used to verify you are a student, to send codes and to help with safety and support. It is stored in encrypted form, with a separate one-way fingerprint used to recognise accounts and enforce bans. Other users never see it.</li>
        <li><strong>Profile.</strong> A random alias, the gender you choose (used only to balance sessions and never shown to others), your intent and interests, and an optional first name and short bio that are shown to a chat partner only after a mutual Reveal.</li>
        <li><strong>Messages.</strong> Stored encrypted. Deleted automatically 72 hours after they are sent.</li>
        <li><strong>Reports and flags.</strong> If a chat is reported or flagged, we keep an encrypted snapshot of its last 30 messages for review, deleted about 30 days after resolution. We also record warnings, suspensions and bans.</li>
        <li><strong>Referrals and rewards.</strong> Who used your code, your scratch cards and, if you claim cash, your UPI ID (stored encrypted and removed once the payout is made).</li>
        <li><strong>Notifications.</strong> If you turn them on, a push subscription for your device. Notifications never contain message text.</li>
        <li><strong>Technical data.</strong> A short-lived scrambled form of your IP address is used for rate limiting. We keep a log of administrator actions for accountability.</li>
      </ul>

      <h2>Who can see it</h2>
      <ul>
        <li>Other users see only your alias and what you write in chats, and your optional profile after a mutual Reveal.</li>
        <li>A small number of authorised administrators can look up account details (including your email) for support and safety, and can open a chat only when it has been reported or flagged. These actions are logged.</li>
        <li>Our service providers process data for us: Supabase (database, authentication and real-time delivery), Vercel (hosting), an email delivery provider (verification emails, which therefore handle your email address), and the push services run by browser and phone makers (Google, Apple, Mozilla) when you enable notifications.</li>
        <li>We may share information with the authorities where the law requires it or to protect someone’s safety.</li>
      </ul>

      <h2>How we protect it</h2>
      <p>Messages, emails, UPI IDs and report snapshots are encrypted when stored. Access is limited and logged. Messages are processed by our servers to deliver them, so they are not end-to-end encrypted. No online service can promise perfect security.</p>

      <h2>Your choices</h2>
      <ul>
        <li>Edit your profile and notification settings in the app.</li>
        <li>Ask us to access, correct or delete your data from the <a href="/contact">contact page</a>. If an account was banned, we keep the minimum needed to stop it coming back.</li>
        <li>incognitoU is for adults only. If you believe a minor is using it, tell us and we will act.</li>
      </ul>

      <h2>Changes</h2>
      <p>We will update this page when our practices change and tell you about important changes.</p>
    </LegalPage>
  );
}
