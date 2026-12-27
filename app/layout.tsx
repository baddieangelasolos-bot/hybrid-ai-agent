import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import PwaRegister from '@/components/PwaRegister';
import '@fontsource-variable/bricolage-grotesque';
import '@fontsource-variable/geist';
import '@fontsource-variable/geist-mono';
import './globals.css';
import './styles/polish.css';
import './perf.css';

export const metadata: Metadata = {
  title: 'EDITH',
  description: 'Your private team of AI agents',
  robots: { index: false, follow: false },
  applicationName: 'EDITH',
  appleWebApp: { capable: true, title: 'EDITH', statusBarStyle: 'black-translucent' },
  icons: {
    icon: [
      { url: '/icons/logo.svg?v=19', type: 'image/svg+xml' },
      { url: '/icons/icon-192.png?v=19', sizes: '192x192', type: 'image/png' },
    ],
    apple: '/icons/apple-touch-icon.png?v=19',
  },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: '#0a0c10',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  interactiveWidget: 'resizes-content',
};

/** Runs before first paint so the saved theme never flashes. */
const BOOT = `(function(){try{var s=JSON.parse(localStorage.getItem('hya:settings')||'{}');var t=s.theme||'dark';if(t==='system')t=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';var d=document.documentElement;d.dataset.theme=t;var a=s.accent;if(!a||a==='indigo'||a==='amber')a='signal';d.dataset.accent=a;d.dataset.font=s.fontScale||'md';if(s.reduceMotion)d.dataset.motion='off';if(s.glass===false)d.dataset.glass='off';if(s.highContrast)d.dataset.contrast='high';var m=document.querySelector('meta[name=theme-color]');if(m)m.setAttribute('content',t==='dark'?'#0a0c10':'#f2f3f6');}catch(e){document.documentElement.dataset.theme='dark'}})();`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang='en' data-theme='dark' suppressHydrationWarning>
      <head>
        <link rel='manifest' href='/manifest.webmanifest' crossOrigin='use-credentials' />
        <script dangerouslySetInnerHTML={{ __html: BOOT }} />
      </head>
      <body>
        {children}
        <PwaRegister />
      </body>
    </html>
  );
}
