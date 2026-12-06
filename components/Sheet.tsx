'use client';

import { useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './Icons';

/** Bottom sheet used by the editors in Settings. Escape or tapping outside closes it. */
export default function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const on = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [onClose]);
  return createPortal(
    <div className='fixed inset-0 z-[75] flex items-end justify-center sm:items-center' role='dialog' aria-modal='true' aria-label={title}>
      <div className='backdrop-in absolute inset-0 bg-black/60' onClick={onClose} />
      <div className='sheet-in glass-strong scroll-thin relative max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-3xl p-4 sm:rounded-3xl' style={{ paddingBottom: 'calc(env(safe-area-inset-bottom) + 14px)', boxShadow: 'var(--shadow)' }}>
        <div className='mb-3 flex items-center justify-between'>
          <h3 className='text-base font-semibold'>{title}</h3>
          <button className='icon-btn !h-8 !w-8' aria-label='Close' onClick={onClose}>
            <Icon name='x' size={16} />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}
