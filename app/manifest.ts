import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'EDITH',
    short_name: 'EDITH',
    description: 'Your private team of AI agents',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#0a0c10',
    theme_color: '#0a0c10',
    categories: ['productivity', 'utilities'],
    icons: [
      { src: '/icons/icon-192.png?v=19', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png?v=19', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-maskable-512.png?v=19', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      { src: '/icons/logo.svg?v=19', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
    ],
    shortcuts: [
      { name: 'New chat', short_name: 'New chat', url: '/?new=1', icons: [{ src: '/icons/icon-192.png?v=19', sizes: '192x192', type: 'image/png' }] },
      { name: 'Model health', short_name: 'Health', url: '/health', icons: [{ src: '/icons/icon-192.png?v=19', sizes: '192x192', type: 'image/png' }] },
    ],
  };
}
