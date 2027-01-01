import { LegalPage } from '@/components/LegalPage';
import { createAdminClient } from '@/lib/supabase/admin';
import { getConfig } from '@/lib/rewards/service';
import { chances } from '@/lib/domain/rewards';

export const metadata = { title: 'Terms of use' };
export const revalidate = 300;

async function prizeTable() {
  try { return chances((await getConfig(createAdminClient())).prize_table); } catch { return null; }
}

export default async function Terms() {
  const table = await prizeTable();
  const campus = process.env.NEXT_PUBLIC_CAMPUS_NAME || 'your campus';
  return (
    <LegalPage title="Terms of use" updated="January 2027">
      <p>These terms apply when you use incognitoU (“incognitoU”, “we”, “us”). By creating an account you agree to them. incognitoU is an independent, student-run service for students of {campus}. It is not affiliated with or endorsed by any university.</p>

      <h2>1. Who can use incognitoU</h2>
      <ul>
        <li>You must be 18 or older and have an email address from a college domain we allow.</li>
        <li>One account per person. Be honest in your profile. The gender you choose at sign-up is used to keep sessions balanced; giving false information to get an advantage can lead to a ban.</li>
        <li>You are responsible for your password and for what happens in your account.</li>
      </ul>

      <h2>2. Sessions and matching</h2>
      <p>Chats happen in scheduled sessions. To keep conversations balanced, boys are admitted in proportion to the girls who have checked in. We do not guarantee that you will be admitted or matched in any session.</p>

      <h2>3. How chats work</h2>
      <ul>
        <li>Chats are text only. Photos, links, phone numbers, email addresses and social handles are blocked.</li>
        <li>A chat lasts 24 hours unless both of you choose “Keep going”, which extends it for 7 days.</li>
        <li>Messages are deleted 72 hours after they are sent.</li>
        <li>Your name and profile stay hidden unless both of you tap Reveal within a short time of each other.</li>
        <li>You can skip, leave or block anyone at any time without explaining why.</li>
      </ul>

      <h2>4. Rules</h2>
      <p>Do not harass, threaten, blackmail or stalk anyone. Do not send sexual or hateful content. Do not try to find out who someone is or pressure them to reveal. Do not share other people’s personal information. Do not impersonate others, use bots or create fake accounts, or use incognitoU for advertising or anything unlawful.</p>
      <p><strong>Threats, blackmail and stalking are crimes.</strong> If this happens to you, you can approach the police, report online at cybercrime.gov.in or call 1930, or contact your institution’s Internal Complaints Committee.</p>

      <h2>5. Safety and moderation</h2>
      <ul>
        <li>Automatic filters check messages and may block them or flag a chat for review.</li>
        <li>When someone reports a chat, we keep a snapshot of its last 30 messages for review. Snapshots are deleted about 30 days after the report is resolved.</li>
        <li>Authorised team members may open a chat only when it has been reported or flagged. Every such access is logged.</li>
        <li>Rule breaks lead to a warning, then a 3-day suspension, then a 30-day suspension, then a permanent ban. Serious cases (such as threats, blackmail or sharing someone’s identity) can skip straight to a ban.</li>
        <li>If you think a decision was wrong, you can appeal at the <a href="/appeal">appeal page</a>. A person will review it.</li>
      </ul>

      <h2>6. Referral rewards</h2>
      <ul>
        <li>You get a personal referral code. When someone signs up with it, completes at least two genuine chats (each person sending at least three messages), and one week passes with no confirmed report against them, you earn one scratch card.</li>
        <li>A card contains either a cash prize or a perk (such as queue priority or trusted-only matching). The result is decided by us when the card is issued; scratching it only reveals it.</li>
        {table && (
          <li>
            Cash prize chances for each card: {table.map((c, i) => `₹${c.amount} (${c.percent < 1 ? c.percent.toFixed(2) : c.percent.toFixed(1)}%)${i < table.length - 1 ? ', ' : ''}`).join('')}. Higher prizes are rare.
          </li>
        )}
        <li>We set a weekly budget. When it is used up, new cards contain a perk instead of cash. There is also a limit on cash cards per person.</li>
        <li>To receive a cash prize you enter your UPI ID. We aim to pay within 24 hours of your claim. Payments may be subject to tax rules, and you are responsible for your own taxes.</li>
        <li>No purchase or payment is needed to take part. Fake or duplicate accounts, self-referrals and abuse void rewards and may lead to a ban.</li>
        <li>We may change or end the programme at any time; cards already issued will be honoured.</li>
      </ul>

      <h2>7. Your content</h2>
      <p>You keep ownership of what you write. You give us permission to store, process and deliver it to the person you are chatting with, and to review it as described above.</p>

      <h2>8. Suspension and closing accounts</h2>
      <p>We may warn, suspend or close accounts that break these terms. You can stop using incognitoU at any time and ask us to delete your account (see the Privacy Policy). If an account was banned, we keep a record of the ban so it cannot be bypassed.</p>

      <h2>9. Disclaimers</h2>
      <p>incognitoU is provided “as is”. We cannot verify everything people say about themselves and we are not responsible for what other users write or do. Be careful about what you share and who you meet. To the extent the law allows, we are not liable for indirect or consequential losses.</p>

      <h2>10. Changes and law</h2>
      <p>We may update these terms and will tell you about important changes. Indian law applies.</p>

      <h2>11. Contact</h2>
      <p>Questions? See the <a href="/contact">contact page</a>.</p>
    </LegalPage>
  );
}
