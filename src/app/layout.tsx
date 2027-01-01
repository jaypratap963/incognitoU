import type { Metadata, Viewport } from 'next';
import '@fontsource-variable/inter';
import '@fontsource-variable/bricolage-grotesque';
import './globals.css';
import { SwRegister } from '@/components/SwRegister';

export const metadata: Metadata = {
  title: { default: 'incognitoU: anonymous chats for college students', template: '%s · incognitoU' },
  description: 'Short anonymous text chats with verified students from your campus. Names stay hidden until you both agree.',
  applicationName: 'incognitoU',
  appleWebApp: { capable: true, title: 'incognitoU', statusBarStyle: 'default' },
};

export const viewport: Viewport = {
  themeColor: '#faf8ff',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        {children}
        <SwRegister />
      </body>
    </html>
  );
}
