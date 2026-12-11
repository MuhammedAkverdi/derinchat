// Uygulama iskeleti: sol menü, sayfa, isteğe bağlı sağ todo paneli
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Sparkles, Hash, CheckSquare, Settings, Plus, Menu as MenuIcon, PanelRightOpen, PanelRightClose, LogOut, Moon, Sun, Monitor, MessageSquare, Search, X } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useApp } from '../state/app';
import { cx } from '../lib/format';
import { applyTheme, useTheme } from '../lib/theme';
import { SHORTCUTS, filterQuickSwitchItems, formatShortcutKeys, matchShortcut, type QuickSwitchItem } from '../lib/shortcuts';
import { Avatar, IconButton, Menu, MenuItem, Modal, useFocusTrap } from './ui';
import { Logo } from './Brand';
import { TodoPanel } from './TodoPanel';
import { NewChannelModal } from './NewChannelModal';

export { applyTheme };

interface Shell { panelOpen: boolean; togglePanel: () => void; openNav: () => void }
const ShellCtx = createContext<Shell>({ panelOpen: false, togglePanel: () => {}, openNav: () => {} });
export const useShell = () => useContext(ShellCtx);

const readPanel = () => { try { return localStorage.getItem('dc-todo-panel') === '1'; } catch { return false; } };

export function AppShell() {
  const { channels } = useApp();
  const [panelOpen, setPanelOpen] = useState(readPanel);
  const [navOpen, setNavOpen] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const drawerRef = useRef<HTMLDivElement>(null);
  const closeNav = useCallback(() => setNavOpen(false), []);
  useFocusTrap(drawerRef, navOpen, closeNav);
  const loc = useLocation();
  const nav = useNavigate();
  useEffect(() => setNavOpen(false), [loc.pathname]);
  const togglePanel = useCallback(() => setPanelOpen(o => { try { localStorage.setItem('dc-todo-panel', o ? '0' : '1'); } catch {} return !o; }), []);
  const showPanel = panelOpen && !loc.pathname.startsWith('/todo') && !loc.pathname.startsWith('/ayarlar');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const action = matchShortcut(e);
      if (!action || action === 'escape') return;
      e.preventDefault();
      if (action === 'quick-switch') { setHelpOpen(false); setQuickOpen(o => !o); }
      else if (action === 'toggle-todo-panel') togglePanel();
      else if (action === 'nav-ai') { setQuickOpen(false); setHelpOpen(false); nav('/ai'); }
      else if (action === 'nav-team') { setQuickOpen(false); setHelpOpen(false); nav(`/kanal/${channels[0]?.name ?? 'genel'}`); }
      else if (action === 'nav-todo') { setQuickOpen(false); setHelpOpen(false); nav('/todo'); }
      else if (action === 'help') { setQuickOpen(false); setHelpOpen(o => !o); }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [channels, helpOpen, nav, navOpen, quickOpen, togglePanel]);

  return (
    <ShellCtx.Provider value={{ panelOpen: showPanel, togglePanel, openNav: () => setNavOpen(true) }}>
      <div className="flex h-dvh overflow-hidden">
        <aside className="hidden w-[264px] shrink-0 md:flex"><Sidebar /></aside>
        {navOpen && (
          <div className="fixed inset-0 z-40 flex md:hidden" onClick={closeNav}>
            <div ref={drawerRef} role="dialog" aria-modal="true" aria-label="Gezinme menüsü" tabIndex={-1}
              className="dc-slide-left flex h-full w-[84%] max-w-[300px] outline-none" onClick={e => e.stopPropagation()}>
              <Sidebar onClose={closeNav} />
            </div>
            <div className="dc-backdrop flex-1 bg-black/45 backdrop-blur-[1px]" />
          </div>
        )}
        <main className="flex min-w-0 flex-1 flex-col"><Outlet /></main>
        {showPanel && (
          <aside className="hidden w-[340px] shrink-0 border-l border-line bg-surface lg:flex lg:flex-col"><TodoPanel onClose={togglePanel} /></aside>
        )}
      </div>
      <QuickSwitchModal open={quickOpen} onClose={() => setQuickOpen(false)} />
      <Modal open={helpOpen} onClose={() => setHelpOpen(false)} title="Klavye kısayolları">
        <ShortcutList />
      </Modal>
    </ShellCtx.Provider>
  );
}

/** Sayfa başlığı: menü butonu (telefon), başlık, sağda eylemler ve todo paneli düğmesi */
export function PageHeader({ title, subtitle, icon, actions, noPanelToggle }: { title: ReactNode; subtitle?: ReactNode; icon?: ReactNode; actions?: ReactNode; noPanelToggle?: boolean }) {
  const { panelOpen, togglePanel, openNav } = useShell();
  return (
    <header className="flex h-14 shrink-0 items-center gap-2 border-b border-line bg-surface px-3 md:px-5">
      <IconButton label="Menüyü aç" className="md:hidden" onClick={openNav}><MenuIcon className="size-5" /></IconButton>
      {icon && <span className="text-muted">{icon}</span>}
      <div className="min-w-0 flex-1">
        <h1 className="truncate text-[16px] font-semibold tracking-[-0.01em]">{title}</h1>
        {subtitle && <p className="truncate text-xs text-muted">{subtitle}</p>}
      </div>
      {actions}
      {!noPanelToggle && (
        <span className="hidden lg:block">
          <IconButton label={panelOpen ? 'Todo panelini kapat' : 'Todo panelini aç'} active={panelOpen} onClick={togglePanel}>
            {panelOpen ? <PanelRightClose className="size-[18px]" /> : <PanelRightOpen className="size-[18px]" />}
          </IconButton>
        </span>
      )}
      {!noPanelToggle && (
        <NavLink to="/todo" aria-label="Todo listesi" title="Todo listesi" className="inline-flex size-11 items-center justify-center rounded-lg text-muted hover:bg-surface-2 md:size-9 lg:hidden">
          <CheckSquare className="size-[18px]" />
        </NavLink>
      )}
    </header>
  );
}

function Sidebar({ onClose }: { onClose?: () => void }) {
  const { team, me, role, channels, conversations, todos, unread, aiStatus, session } = useApp();
  const nav = useNavigate();
  const [newChannel, setNewChannel] = useState(false);
  const openCount = todos.filter(t => !t.done).length;
  const item = ({ isActive }: { isActive: boolean }) =>
    cx('flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-[14px] transition-colors', isActive ? 'bg-sidebar-2 text-white' : 'text-sidebar-text hover:bg-white/5 hover:text-white');

  return (
    <div className="flex w-full flex-col bg-sidebar text-sidebar-text">
      <div className="flex h-14 items-center justify-between px-4">
        <Logo light size={24} />
        {onClose && <button aria-label="Kapat" onClick={onClose} className="inline-flex size-11 items-center justify-center rounded-lg hover:bg-white/10 md:size-9"><X className="size-5" /></button>}
      </div>
      <div className="px-3 pb-2">
        <div className="rounded-lg bg-white/5 px-3 py-2">
          <p className="truncate text-[13.5px] font-semibold text-white">{team?.name}</p>
          <p className="text-xs">{role === 'captain' ? 'Kaptan' : 'Üye'}</p>
        </div>
      </div>

      <nav className="scroll-thin flex-1 overflow-y-auto px-3 pb-3">
        <NavLink to="/ai" end className={item}><Sparkles className="size-4" />DerinAI</NavLink>
        <div className="mt-1 space-y-0.5 pl-3">
          <button onClick={() => nav('/ai')} className="flex h-8 w-full items-center gap-2 rounded-lg px-2.5 text-[13px] hover:bg-white/5 hover:text-white">
            <Plus className="size-3.5" />Yeni sohbet
          </button>
          {conversations.slice(0, 12).map(c => (
            <NavLink key={c.id} to={`/ai/${c.id}`} className={({ isActive }) => cx('flex h-8 items-center gap-2 truncate rounded-lg px-2.5 text-[13px]', isActive ? 'bg-sidebar-2 text-white' : 'hover:bg-white/5 hover:text-white')}>
              <MessageSquare className="size-3.5 shrink-0 opacity-60" /><span className="truncate">{c.title}</span>
            </NavLink>
          ))}
        </div>

        <div className="mt-5 mb-1 flex items-center justify-between px-2.5 text-[11.5px] font-semibold uppercase tracking-wide text-sidebar-text/70">
          <span>Kanallar</span>
          {role === 'captain' && <button aria-label="Kanal ekle" title="Kanal ekle" onClick={() => setNewChannel(true)} className="flex size-8 items-center justify-center rounded-md hover:bg-white/10 hover:text-white"><Plus className="size-3.5" /></button>}
        </div>
        {channels.map(c => (
          <NavLink key={c.id} to={`/kanal/${c.name}`} className={item}>
            <Hash className="size-4" /><span className={cx('flex-1 truncate', unread[c.id] ? 'font-semibold text-white' : '')}>{c.name}</span>
            {!!unread[c.id] && <span className="rounded-full bg-brand-solid px-1.5 text-[11px] font-semibold tabular-nums text-white">{unread[c.id]}</span>}
          </NavLink>
        ))}

        <div className="mt-5 space-y-0.5">
          <NavLink to="/todo" className={item}><CheckSquare className="size-4" /><span className="flex-1">Todo</span>{openCount > 0 && <span className="text-xs tabular-nums">{openCount}</span>}</NavLink>
          <NavLink to="/ayarlar" className={item}><Settings className="size-4" />Ayarlar</NavLink>
        </div>
      </nav>

      <button onClick={() => nav('/ayarlar/ai')} className="mx-3 mb-2 flex items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[12.5px] hover:bg-white/5">
        <span className={cx('size-2 shrink-0 rounded-full', aiStatus?.online ? 'bg-emerald-400' : 'bg-zinc-500')} />
        <span className="truncate">{aiStatus?.online ? (aiStatus.main?.kind === 'vertex' ? 'DerinAI · Vertex AI (7/24)' : 'DerinAI çevrimiçi') : 'DerinAI bağlı değil'}</span>
      </button>

      <div className="border-t border-white/10 p-3">
        <Menu align="left" placement="up" trigger={(open, isOpen) => (
          <button type="button" aria-haspopup="menu" aria-expanded={isOpen} onClick={open} className="flex w-full items-center gap-2.5 rounded-lg p-1.5 text-left hover:bg-white/5">
            <Avatar name={me?.display_name || '?'} color={me?.avatar_color} size={30} />
            <span className="min-w-0 flex-1"><span className="block truncate text-[13.5px] font-medium text-white">{me?.display_name}</span><span className="block truncate text-xs">{session?.user.email}</span></span>
          </button>
        )}>
          {close => (<>
            <ThemeItems close={close} />
            <div role="separator" className="my-1 border-t border-line" />
            <MenuItem onClick={() => { close(); nav('/ayarlar/profil'); }}><Settings className="size-4" />Profil ayarları</MenuItem>
            <MenuItem danger onClick={() => supabase.auth.signOut()}><LogOut className="size-4" />Çıkış yap</MenuItem>
          </>)}
        </Menu>
      </div>
      <NewChannelModal open={newChannel} onClose={() => setNewChannel(false)} />
    </div>
  );
}

function ThemeItems({ close }: { close: () => void }) {
  const [theme] = useTheme();
  const pick = (t: 'light' | 'dark' | 'system') => { applyTheme(t); close(); };
  return (<>
    <MenuItem active={theme === 'light'} onClick={() => pick('light')}><Sun className="size-4" />Açık tema</MenuItem>
    <MenuItem active={theme === 'dark'} onClick={() => pick('dark')}><Moon className="size-4" />Koyu tema</MenuItem>
    <MenuItem active={theme === 'system'} onClick={() => pick('system')}><Monitor className="size-4" />Sistem teması</MenuItem>
  </>);
}

export function ShortcutList() {
  return (
    <ul className="divide-y divide-line">
      {SHORTCUTS.map(s => {
        const keys = formatShortcutKeys(s);
        return (
          <li key={s.action} className="flex items-center justify-between gap-4 py-2.5 first:pt-0 last:pb-0">
            <div className="min-w-0">
              <p className="text-sm font-medium text-ink">{s.label}</p>
              <p className="text-xs text-muted">{s.description}</p>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              {keys.map(k => (
                <kbd key={k} className="inline-flex min-w-6 items-center justify-center rounded-md border border-line bg-surface-2 px-1.5 py-0.5 font-mono text-xs font-medium text-ink">
                  {k}
                </kbd>
              ))}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function QuickSwitchModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { channels, conversations } = useApp();
  const nav = useNavigate();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const allItems = useMemo<QuickSwitchItem[]>(() => [
    ...channels.map(c => ({ id: `ch:${c.id}`, kind: 'channel' as const, label: c.name, to: `/kanal/${c.name}` })),
    ...conversations.map(c => ({ id: `cv:${c.id}`, kind: 'conversation' as const, label: c.title, to: `/ai/${c.id}` })),
  ], [channels, conversations]);

  const filtered = useMemo(() => filterQuickSwitchItems(allItems, query), [allItems, query]);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActive(0);
    const id = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(id);
  }, [open]);

  useEffect(() => { setActive(0); }, [query]);

  function select(item: QuickSwitchItem) {
    onClose();
    nav(item.to);
  }

  function onInputKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!filtered.length) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive(i => (i + 1) % filtered.length); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(i => (i - 1 + filtered.length) % filtered.length); }
    else if (e.key === 'Enter') { e.preventDefault(); select(filtered[active] ?? filtered[0]); }
  }

  return (
    <Modal open={open} onClose={onClose} title="Hızlı geçiş">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
        <input
          ref={inputRef}
          value={query}
          onChange={e => setQuery(e.target.value)}
          onKeyDown={onInputKeyDown}
          placeholder="Sohbet veya kanal ara..."
          className="h-10 w-full rounded-lg border border-line bg-surface pl-9 pr-3 text-sm text-ink placeholder:text-muted outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/20"
        />
      </div>
      <div className="mt-3 max-h-72 overflow-y-auto">
        {filtered.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted">Eşleşen sohbet veya kanal bulunamadı.</p>
        ) : (
          <ul className="space-y-0.5">
            {filtered.map((item, i) => (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => select(item)}
                  onMouseEnter={() => setActive(i)}
                  className={cx(
                    'flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm transition-colors',
                    i === active ? 'bg-brand-soft text-brand' : 'text-ink hover:bg-surface-2',
                  )}
                >
                  {item.kind === 'channel' ? <Hash className="size-4 shrink-0 opacity-70" /> : <MessageSquare className="size-4 shrink-0 opacity-70" />}
                  <span className="min-w-0 flex-1 truncate">{item.label}</span>
                  <span className="text-xs text-muted">{item.kind === 'channel' ? 'Kanal' : 'Sohbet'}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  );
}
