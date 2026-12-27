import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'incognitoU',
    short_name: 'incognitoU',
    description: 'Anonymous chats for verified college students.',
    start_url: '/lobby',
    display: 'standalone',
    background_color: '#4c1d95',
    theme_color: '#4c1d95',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
