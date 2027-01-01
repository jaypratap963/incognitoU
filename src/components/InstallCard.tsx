'use client';
import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { isStandalone } from '@/lib/push/client';

interface BeforeInstall extends Event { prompt: () => Promise<void> }

export function InstallCard() {
  const [evt, setEvt] = useState<BeforeInstall | null>(null);
  const [installed, setInstalled] = useState(true);
  const [ios, setIos] = useState(false);
  useEffect(() => {
    setInstalled(isStandalone());
    setIos(/iPad|iPhone|iPod/.test(navigator.userAgent));
    const h = (e: Event) => { e.preventDefault(); setEvt(e as BeforeInstall); };
    window.addEventListener('beforeinstallprompt', h);
    return () => window.removeEventListener('beforeinstallprompt', h);
  }, []);
  if (installed) return null;
  return (
    <section className="card space-y-2">
      <h2 className="flex items-center gap-2 text-base font-bold"><Download size={18} aria-hidden="true" />Install the app</h2>
      {evt
        ? <button className="btn-primary" onClick={() => evt.prompt()}>Add to Home Screen</button>
        : <p className="text-sm muted">{ios ? 'Tap the Share button in Safari, then “Add to Home Screen”.' : 'Use your browser menu and choose “Install app” or “Add to Home Screen”.'}</p>}
    </section>
  );
}
