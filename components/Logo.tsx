'use client';

import { useId } from 'react';
import { logoSvg } from '@/lib/logo';

/** The app emblem. Rendered from the same SVG as the favicon, so every place looks identical. */
export default function Logo({ size = 40, className = '' }: { size?: number; className?: string }) {
  const uid = 'l' + useId().replace(/[^a-zA-Z0-9]/g, '');
  return <span className={'inline-block flex-none ' + className} style={{ width: size, height: size, borderRadius: size * 0.22, boxShadow: '0 1px 2px rgba(0,0,0,0.35)' }} aria-hidden='true' dangerouslySetInnerHTML={{ __html: logoSvg(uid) }} />;
}
