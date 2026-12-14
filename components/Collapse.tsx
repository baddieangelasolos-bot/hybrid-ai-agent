'use client';

import type { ReactNode } from 'react';

/** Smoothly animated open/close region (height animates through grid rows). Closed content is inert, so it can't be tabbed into. */
export function Collapse({ open, children }: { open: boolean; children: ReactNode }) {
  return (
    <div className='unfold' data-open={open} inert={!open}>
      <div className='unfold-inner'>{children}</div>
    </div>
  );
}

/** A section header button with a title, a short summary and a turning chevron. */
export function Chevron({ open }: { open: boolean }) {
  return (
    <svg className='chev' data-open={open} width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth='2' strokeLinecap='round' strokeLinejoin='round' aria-hidden='true'>
      <path d='m9 6 6 6-6 6' />
    </svg>
  );
}
