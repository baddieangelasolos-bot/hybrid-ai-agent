'use client';
import { AGENTS, type AgentId } from '@/lib/agents';
import { Icon } from '@/components/Icons';

interface Note { specialist: string; task: string; ok: boolean; answer: string }

export function TeamCard({ mode, notes }: { mode: string; notes: Note[] }) {
  return (
    <section className='team-card my-2' aria-label='Agent team'>
      <p className='team-title'>{mode === 'relay' ? 'Team, one after another' : 'Team, side by side'}</p>
      <ol>
        {notes.map((n, i) => {
          const a = AGENTS[n.specialist as AgentId] ?? AGENTS.auto;
          return (
            <li key={i} style={{ ['--hue' as string]: a.hue }}>
              <span className='team-dot'><Icon name={a.icon} size={14} /></span>
              <details>
                <summary><strong>{a.name}</strong><span>{n.ok ? n.task : 'could not finish'}</span></summary>
                <p>{n.answer}</p>
              </details>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
