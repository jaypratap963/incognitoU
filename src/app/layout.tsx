import type { Metadata, Viewport } from 'next';
import '@fontsource-variable/nunito';
import './globals.css';
import { SwRegister } from '@/components/SwRegister';

export const metadata: Metadata = {
  title: { default: 'incognitoU', template: '%s · incognitoU' },
  description: 'Anonymous chats for verified college students.',
  applicationName: 'incognitoU',
  appleWebApp: { capable: true, title: 'incognitoU', statusBarStyle: 'black-translucent' },
};

export const viewport: Viewport = {
  themeColor: '#4c1d95',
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
