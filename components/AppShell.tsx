'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode, Fragment } from 'react';
import { createPortal } from 'react-dom';
import ApprovalModal from './ApprovalModal';
import { useApp, useChatActions, useChatMeta } from './AppProviders';
import { Icon, type IconName } from './Icons';
import Logo from './Logo';
import { SESSIONS_KEY } from '@/lib/codesessions';
import { storage } from '@/lib/storage';
import { NotificationWatcher, useNotes } from './Notifications';
import StorageBanner from './StorageBanner';

// Listed in this order; a heading appears wherever `group` changes.
const PAGES: { href: string; label: string; hint: string; icon: IconName; group?: string }[] = [
  { href: '/', label: 'Chat', hint: 'Talk to your agents', icon: 'chat' },
  { href: '/history', label: 'History', hint: 'Saved chats and branches', icon: 'history' },
  { href: '/notifications', label: 'Notifications', hint: 'Finished, failed and waiting work', icon: 'bell' },
  { href: '/agents', label: 'Agents', hint: 'Models and fallback order', icon: 'bot', group: 'Work' },
  { href: '/sessions', label: 'Coding Sessions', hint: 'Goals, files and commits', icon: 'code', group: 'Work' },
  { href: '/tasks', label: 'Phone tasks', hint: 'Approve, watch and cancel', icon: 'phone', group: 'Work' },
  { href: '/whiteboard', label: 'Whiteboard', hint: 'What EDITH remembers about you', icon: 'edit', group: 'Your data' },
  { href: '/knowledge', label: 'Knowledge', hint: 'Your documents, searched in answers', icon: 'book', group: 'Your data' },
  { href: '/health', label: 'Health', hint: 'Which models are ready', icon: 'activity', group: 'App' },
  { href: '/settings', label: 'Settings', hint: 'Profile, memory, connectors', icon: 'gear', group: 'App' },
];

const NavContext = createContext<{ open: () => void }>({ open: () => undefined });

/** Hamburger at the left of every header. Opens the navigation drawer. */
export function NavButton() {
  const { open } = useContext(NavContext);
  const unread = useNotes().some((n) => !n.read);
  return (
    <button className='icon-btn nav-trigger relative flex-none' aria-label={unread ? 'Open menu (new notifications)' : 'Open menu'} onClick={open}>
      <Icon name='menu' size={22} />
      {unread && <span className='absolute right-1.5 top-1.5 h-2 w-2 rounded-full' style={{ background: 'var(--accent)' }} />}
    </button>
  );
}

const MENU_W = 176;
const MENU_H = 150;

/** Recent chats like the Claude app: plain titles, a pencil per chat, "See all...". */
function ChatList({ onNavigate }: { onNavigate: () => void }) {
  const { threads, threadId } = useChatMeta();
  const actions = useChatActions();
  const router = useRouter();
  const [menu, setMenu] = useState<{ id: string; x: number; y: number; confirm: boolean } | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [draft, setDraft] = useState('');

  const sorted = useMemo(() => [...threads].sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || b.updatedAt - a.updatedAt), [threads]);
  const shown = sorted.slice(0, 7);
  const target = menu ? threads.find((t) => t.id === menu.id) : undefined;

  async function open(id: string) {
    await actions.openThread(id);
    router.push('/');
    onNavigate();
  }

  function openMenu(id: string, el: HTMLElement) {
    const r = el.getBoundingClientRect();
    const x = Math.min(Math.max(8, r.right - MENU_W), window.innerWidth - MENU_W - 8);
    const below = r.bottom + 4;
    const y = below + MENU_H > window.innerHeight ? Math.max(8, r.top - MENU_H - 4) : below;
    setMenu({ id, x, y, confirm: false });
  }

  function commitRename(id: string) {
    const v = draft.trim();
    setRenaming(null);
    if (v) void actions.renameThread(id, v);
  }

  const itemCls = 'flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-[14px] transition hover:bg-white/5';

  return (
    <div className='mt-2'>
      <div className='mb-1 mt-3 px-2.5 text-[12.5px] font-medium text-[color:var(--muted)]'>Recent chats</div>
      {shown.length === 0 && <p className='px-2 py-3 text-sm text-[color:var(--muted)]'>No saved chats yet. Start talking and they will appear here.</p>}
      {shown.map((t) => {
        const active = t.id === threadId;
        return (
          <div key={t.id} className='group flex items-center gap-1 rounded-xl' style={active ? { background: 'var(--surface-2)' } : undefined}>
            {renaming === t.id ? (
              <div className='flex min-w-0 flex-1 items-center gap-1 px-2 py-1.5'>
                <input
                  autoFocus
                  className='field !py-1.5 text-[15px]'
                  value={draft}
                  maxLength={60}
                  aria-label='Chat name'
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') commitRename(t.id);
                    if (e.key === 'Escape') setRenaming(null);
                  }}
                />
                <button className='icon-btn !h-8 !w-8 flex-none' aria-label='Save name' onClick={() => commitRename(t.id)}>
                  <Icon name='check' size={16} />
                </button>
                <button className='icon-btn !h-8 !w-8 flex-none' aria-label='Cancel rename' onClick={() => setRenaming(null)}>
                  <Icon name='x' size={16} />
                </button>
              </div>
            ) : (
              <>
                <button className='flex min-w-0 flex-1 items-center gap-2 px-2.5 py-2 text-left' onClick={() => void open(t.id)} aria-current={active ? 'true' : undefined}>
                  {t.pinned && (
                    <span className='flex-none text-[color:var(--muted)]'>
                      <Icon name='pin' size={12} />
                    </span>
                  )}
                  <span className='truncate text-[14.5px] leading-snug' style={{ color: active ? 'var(--ink)' : 'color-mix(in srgb, var(--ink) 88%, transparent)' }}>
                    {t.title}
                  </span>
                </button>
                <button className='icon-btn !h-8 !w-8 flex-none lg:opacity-0 lg:group-hover:opacity-100 focus-visible:opacity-100' aria-label={'Options for ' + t.title} aria-haspopup='menu' onClick={(e) => openMenu(t.id, e.currentTarget)}>
                  <Icon name='edit' size={15} />
                </button>
              </>
            )}
          </div>
        );
      })}
      <Link href='/history' prefetch onClick={onNavigate} className='block px-2.5 py-2 text-[13.5px] text-[color:var(--muted)] hover:text-[color:var(--ink)]'>
        All chats
      </Link>

      {menu &&
        target &&
        createPortal(
          <div className='fixed inset-0 z-[68]' onClick={() => setMenu(null)}>
            <div className='glass-strong pop-in absolute rounded-2xl p-1.5' role='menu' style={{ left: menu.x, top: menu.y, width: MENU_W, boxShadow: 'var(--shadow)' }} onClick={(e) => e.stopPropagation()}>
              {menu.confirm ? (
                <div className='p-2'>
                  <p className='mb-2 text-[13px]'>Delete this chat for good?</p>
                  <div className='flex gap-2'>
                    <button className='ghost-btn flex-1 rounded-lg py-2 text-[13px]' onClick={() => setMenu(null)}>
                      Cancel
                    </button>
                    <button
                      className='flex-1 rounded-lg py-2 text-[13px] font-medium'
                      style={{ background: 'color-mix(in srgb, var(--bad) 22%, transparent)', color: 'var(--bad)' }}
                      onClick={() => {
                        void actions.deleteThread(menu.id);
                        setMenu(null);
                      }}
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <button
                    role='menuitem'
                    className={itemCls}
                    onClick={() => {
                      setDraft(target.title);
                      setRenaming(menu.id);
                      setMenu(null);
                    }}
                  >
                    <Icon name='pen' size={16} /> Rename
                  </button>
                  <button
                    role='menuitem'
                    className={itemCls}
                    onClick={() => {
                      void actions.pinThread(menu.id);
                      setMenu(null);
                    }}
                  >
                    <Icon name='pin' size={16} /> {target.pinned ? 'Unpin' : 'Pin'}
                  </button>
                  <button role='menuitem' className={itemCls} style={{ color: 'var(--bad)' }} onClick={() => setMenu({ ...menu, confirm: true })}>
                    <Icon name='trash' size={16} /> Delete chat
                  </button>
                </>
              )}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}

/** The navigation content. Shown as a permanent sidebar on desktop and inside the drawer on phones. */
function NavPanel({ onNavigate }: { onNavigate: () => void }) {
  const pathname = usePathname();
  const router = useRouter();
  const { settings, openConnectors } = useApp();
  const actions = useChatActions();
  const [installable, setInstallable] = useState(false);
  const unread = useNotes().filter((n) => !n.read).length;
  const [sessions, setSessions] = useState(0);
  const path = usePathname();
  useEffect(() => {
    void storage.load<unknown[]>(SESSIONS_KEY).then((r) => setSessions(Array.isArray(r.value) ? r.value.length : 0));
  }, [path]);
  const [waiting, setWaiting] = useState(0);
  useEffect(() => {
    void fetch('/api/runner/tasks').then((r) => r.json()).then((j) => setWaiting(j?.ok ? j.tasks.filter((t: { state: string }) => t.state === 'awaiting_approval').length : 0)).catch(() => setWaiting(0));
  }, [path]);
  const counts: Record<string, number> = { '/notifications': unread, '/sessions': sessions, '/tasks': waiting };
  useEffect(() => {
    const check = () => setInstallable(!!window.__hyaInstall);
    check();
    window.addEventListener('hya:installable', check);
    return () => window.removeEventListener('hya:installable', check);
  }, []);

  return (
    <>
      <div className='flex items-center gap-3 px-5 pb-1 pt-5'>
        <Logo size={38} />
        <div className='min-w-0'>
          <div className='display text-[20px] font-semibold leading-none'>EDITH</div>
          <div className='mt-1 truncate text-[11.5px] text-[color:var(--muted)]'>Your private agent team</div>
        </div>
      </div>
      <div className='px-4 pb-1 pt-4'>
        <button
          className='neon-btn flex w-full items-center justify-center gap-2 rounded-xl py-2.5 text-[14.5px]'
          onClick={() => {
            actions.newChat();
            router.push('/');
            onNavigate();
          }}
        >
          <Icon name='edit' size={16} /> New chat
        </button>
      </div>
      <div className='scroll-thin min-h-0 flex-1 overflow-y-auto px-3 py-2'>
        <nav aria-label='Pages' className='flex flex-col gap-0.5'>
          {PAGES.map((t, i) => {
            const active = t.href === '/' ? pathname === '/' : pathname.startsWith(t.href);
            return (
              <Fragment key={t.href}>
              {t.group && t.group !== PAGES[i - 1]?.group && <p className='px-3 pb-1 pt-3 text-[11.5px] font-medium text-[color:var(--muted)]'>{t.group}</p>}
              <Link
                href={t.href}
                prefetch
                aria-current={active ? 'page' : undefined}
                title={t.hint}
                onClick={() => {
                  if (settings.haptics) navigator.vibrate?.(6);
                  onNavigate();
                }}
                className='nav-item'
              >
                <Icon name={t.icon} size={18} />
                <span>{t.label}</span>
                {counts[t.href] > 0 && <span className='ml-auto text-[12px] font-semibold' style={{ color: 'var(--accent-text)' }}>{counts[t.href]}</span>}
              </Link>
              </Fragment>
            );
          })}
        </nav>
        <ChatList onNavigate={onNavigate} />
      </div>
      <div className='px-3 pb-4 pt-2' style={{ borderTop: '1px solid var(--line)' }}>
        {installable && (
          <button
            className='nav-item mb-0.5 w-full text-left'
            style={{ color: 'var(--accent-text)' }}
            onClick={() => {
              void window.__hyaInstall?.prompt();
              window.__hyaInstall = null;
              setInstallable(false);
            }}
          >
            <Icon name='download' size={18} />
            <span>Install EDITH app</span>
          </button>
        )}
        <button
          className='nav-item w-full text-left'
          onClick={() => {
            onNavigate();
            openConnectors();
          }}
        >
          <Icon name='plug' size={18} />
          <span>Connectors</span>
        </button>
      </div>
    </>
  );
}

function NavDrawer({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const on = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [onClose]);

  return createPortal(
    <div className='drawer-root fixed inset-0 z-[65]' role='dialog' aria-modal='true' aria-label='Main menu'>
      <div className='backdrop-in absolute inset-0 bg-black/55' onClick={onClose} />
      <div className='drawer-in absolute inset-y-0 left-0 flex w-[84%] max-w-[320px] flex-col' style={{ background: 'var(--bg-2)', borderRight: '1px solid var(--line)', borderRadius: '0 22px 22px 0', boxShadow: 'var(--shadow)', paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'env(safe-area-inset-bottom)' }}>
        <NavPanel onNavigate={onClose} />
      </div>
    </div>,
    document.body,
  );
}

/** Permanent sidebar from 1024px, a top-left drawer below that. */
export default function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { openConnectors } = useApp();
  const [navOpen, setNavOpen] = useState(false);
  const ctx = useMemo(() => ({ open: () => setNavOpen(true) }), []);

  useEffect(() => setNavOpen(false), [pathname]);

  return (
    <NavContext.Provider value={ctx}>
      <div className='app-frame'>
        <aside className='sidebar' aria-label='Main navigation'>
          <NavPanel onNavigate={() => undefined} />
        </aside>
        <div className='app-main'>
          <StorageBanner onOpenConnectors={() => openConnectors()} />
          <main key={pathname} className='page-in min-h-0 flex-1 overflow-hidden'>{children}</main>
        </div>
      </div>
      {navOpen && <NavDrawer onClose={() => setNavOpen(false)} />}
      <ApprovalModal />
      <NotificationWatcher />
    </NavContext.Provider>
  );
}

export function PageScroll({ title, subtitle, actions, children }: { title: string; subtitle?: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <div className='scroll-thin h-full overflow-y-auto overscroll-contain'>
      <div className='mx-auto w-full max-w-3xl px-4 pb-10'>
        <header className='page-head safe-top sticky top-0 z-10 -mx-4 mb-3 px-4 pb-2.5 pt-2.5'>
          <div className='flex items-center gap-2'>
            <NavButton />
            <div className='min-w-0 flex-1'>
              <h1 className='truncate text-[22px] font-semibold leading-tight'>{title}</h1>
              {subtitle && <p className='truncate text-[12.5px] text-[color:var(--muted)]'>{subtitle}</p>}
            </div>
            {actions && <div className='flex flex-none items-center gap-1'>{actions}</div>}
          </div>
        </header>
        <div className='fade-up'>{children}</div>
      </div>
    </div>
  );
}
