'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { useApp } from '@/components/AppProviders';
import { PageScroll } from '@/components/AppShell';
import { Icon, type IconName } from '@/components/Icons';

interface Item {
  href?: string;
  label: string;
  hint: string;
  icon: IconName;
  action?: 'connectors';
}

const GROUPS: { title: string; items: Item[] }[] = [
  {
    title: 'Preferences',
    items: [
      { href: '/settings/appearance', label: 'Appearance', hint: 'Theme, accent color, text size', icon: 'sun' },
      { href: '/settings/chat', label: 'Agents and chat', hint: 'Default agent, response style, display', icon: 'bot' },
      { href: '/settings/voice', label: 'Voice', hint: 'Voice typing and read aloud', icon: 'mic' },
    ],
  },
  {
    title: 'You',
    items: [
      { href: '/settings/profile', label: 'Your profile', hint: 'What every agent knows about you', icon: 'user' },
      { href: '/settings/memory', label: 'Privacy and memory', hint: 'Incognito, saved facts, storage', icon: 'brain' },
    ],
  },
  {
    title: 'Tools and automation',
    items: [
      { href: '/settings/commands', label: 'Slash commands', hint: 'See, edit, add and delete the commands you type in a chat', icon: 'terminal' },
      { href: '/settings/custom-agents', label: 'Your own agents', hint: 'Create agents with your instructions, models and tools', icon: 'bot' },
      { action: 'connectors', label: 'Connectors and API keys', hint: 'Gemini, Groq, image generators, GitHub, Vercel, Drive', icon: 'plug' },
      { href: '/settings/env', label: 'Environment variables', hint: 'See, add, change and delete the live Vercel variables', icon: 'key' },
      { href: '/settings/self-modifier', label: 'Self-Modifier connection', hint: 'Its own GitHub and Vercel tokens, pinned to this app', icon: 'shield' },
    ],
  },
  {
    title: 'App',
    items: [{ href: '/settings/app', label: 'App and data', hint: 'Install, export, reset, sign out', icon: 'gear' }],
  },
];

function RowBody({ item }: { item: Item }): ReactNode {
  return (
    <>
      <span className='grid h-10 w-10 flex-none place-items-center rounded-xl' style={{ background: 'var(--surface-2)' }}>
        <Icon name={item.icon} size={19} />
      </span>
      <span className='min-w-0 flex-1 text-left'>
        <span className='block text-[15px] font-medium'>{item.label}</span>
        <span className='line-clamp-2 block text-xs text-[color:var(--muted)]'>{item.hint}</span>
      </span>
      <span className='flex-none text-[color:var(--muted)]'>
        <Icon name='right' size={16} />
      </span>
    </>
  );
}

export default function SettingsHub() {
  const router = useRouter();
  const { openConnectors } = useApp();

  // Old deep link from the "/profile" command.
  useEffect(() => {
    if (window.location.hash === '#profile') router.replace('/settings/profile');
  }, [router]);

  return (
    <PageScroll
      title='Settings'
      subtitle='Make the app yours'
      actions={
        <span className='grid h-10 w-10 place-items-center text-[color:var(--muted)]' aria-hidden='true'>
          <Icon name='gear' size={22} />
        </span>
      }
    >
      {GROUPS.map((g) => (
        <section key={g.title} className='mb-6'>
          <h2 className='mb-2 px-1 text-xs font-medium uppercase tracking-wide text-[color:var(--muted)]'>{g.title}</h2>
          <div className='card divide-y divide-[color:var(--line)]'>
            {g.items.map((it) =>
              it.href ? (
                <Link key={it.label} href={it.href} prefetch className='flex items-center gap-3 p-3.5 transition active:bg-[color:var(--hover)]'>
                  <RowBody item={it} />
                </Link>
              ) : (
                <button key={it.label} className='flex w-full items-center gap-3 p-3.5 transition active:bg-[color:var(--hover)]' onClick={() => openConnectors()}>
                  <RowBody item={it} />
                </button>
              ),
            )}
          </div>
        </section>
      ))}
    </PageScroll>
  );
}
