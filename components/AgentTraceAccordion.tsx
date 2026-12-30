'use client';

import { useState } from 'react';
import { Icon } from './Icons';

export interface ToolPartLike {
  type: string;
  toolCallId: string;
  state: string;
  input?: unknown;
  output?: unknown;
  errorText?: string;
  approval?: { id: string; approved?: boolean; reason?: string; requestReason?: string; isAutomatic?: boolean };
}

export function toolNameOf(part: ToolPartLike): string {
  return part.type.startsWith('tool-') ? part.type.slice(5) : part.type;
}

const STATE_LABEL: Record<string, { label: string; color: string }> = {
  'input-streaming': { label: 'preparing', color: '#9a9ab0' },
  'input-available': { label: 'running', color: '#22d3ee' },
  'approval-requested': { label: 'waiting for you', color: '#fcd34d' },
  'approval-responded': { label: 'approved', color: '#6ee7b7' },
  'output-available': { label: 'done', color: '#6ee7b7' },
  'output-error': { label: 'failed', color: '#f87171' },
  'output-denied': { label: 'denied', color: '#f87171' },
};

function preview(value: unknown, max = 1400): string {
  let text: string;
  try {
    text = typeof value === 'string' ? value : JSON.stringify(value, null, 2);
  } catch {
    text = String(value);
  }
  if (text === undefined) return '';
  return text.length > max ? text.slice(0, max) + '\n... (' + (text.length - max) + ' more characters)' : text;
}

export default function AgentTraceAccordion({ parts }: { parts: ToolPartLike[] }) {
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  if (parts.length === 0) return null;
  const running = parts.some((p) => p.state === 'input-available' || p.state === 'input-streaming');
  return (
    <div className='glass rounded-xl text-xs'>
      <button type='button' className='flex w-full items-center gap-2 px-3 py-2 text-left' onClick={() => setOpen(!open)} aria-expanded={open}>
        <Icon name={open ? 'down' : 'right'} size={13} />
        <Icon name='terminal' size={13} />
        <span className='font-medium'>Agent trace</span>
        <span className='text-[color:var(--muted)]'>
          {parts.length} step{parts.length === 1 ? '' : 's'}
          {running ? ' - working...' : ''}
        </span>
      </button>
      {open && (
        <ul className='space-y-1 px-3 pb-3'>
          {parts.map((p) => {
            const s = STATE_LABEL[p.state] ?? { label: p.state, color: '#9a9ab0' };
            const isOpen = expanded[p.toolCallId] === true;
            return (
              <li key={p.toolCallId} className='rounded-lg bg-black/25 px-2.5 py-1.5'>
                <button type='button' className='flex w-full items-center justify-between gap-2 text-left' onClick={() => setExpanded({ ...expanded, [p.toolCallId]: !isOpen })}>
                  <code>{toolNameOf(p)}</code>
                  <span style={{ color: s.color }}>{s.label}</span>
                </button>
                {isOpen && (
                  <div className='mt-2 space-y-2'>
                    {p.input !== undefined && <pre className='code scroll-thin max-h-40 rounded bg-black/40 p-2'>{preview(p.input)}</pre>}
                    {p.output !== undefined && <pre className='code scroll-thin max-h-56 rounded bg-black/40 p-2'>{preview(p.output)}</pre>}
                    {p.errorText && <p className='text-red-300'>{p.errorText}</p>}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
