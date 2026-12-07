// Uygulama iskeleti: sol menü, sayfa, isteğe bağlı sağ todo paneli
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Sparkles, Hash, CheckSquare, Settings, Plus, Menu as MenuIcon, PanelRightOpen, PanelRightClose, LogOut, Moon, Sun, Monitor, MessageSquare, X } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useApp } from '../state/app';
import { cx } from '../lib/format';
import { Avatar, IconButton, Menu, MenuItem } from './ui';
import { Logo } from './Brand';
import { TodoPanel } from './TodoPanel';
import { NewChannelModal } from './NewChannelModal';

interface Shell { panelOpen: boolean; togglePanel: () => void; openNav: () => void }
const ShellCtx = createContext<Shell>({ panelOpen: false, togglePanel: () => {}, openNav: () => {} });
export const useShell = () => useContext(ShellCtx);

const readPanel = () => { try { return localStorage.getItem('dc-todo-panel') === '1'; } catch { return false; } };

export function AppShell() {
  const [panelOpen, setPanelOpen] = useState(readPanel);
  const [navOpen, setNavOpen] = useState(false);
  const loc = useLocation();
  useEffect(() => setNavOpen(false), [loc.pathname]);
  const togglePanel = () => setPanelOpen(o => { try { localStorage.setItem('dc-todo-panel', o ? '0' : '1'); } catch {} return !o; });
  const showPanel = panelOpen && !loc.pathname.startsWith('/todo') && !loc.pathname.startsWith('/ayarlar');

  return (
    <ShellCtx.Provider value={{ panelOpen: showPanel, togglePanel, openNav: () => setNavOpen(true) }}>
      <div className="flex h-full">
        <aside className="hidden w-[264px] shrink-0 md:flex"><Sidebar /></aside>
        {navOpen && (
          <div className="fixed inset-0 z-40 flex md:hidden" onClick={() => setNavOpen(false)}>
            <div className="fade-in flex w-[84%] max-w-[300px]" onClick={e => e.stopPropagation()}><Sidebar onClose={() => setNavOpen(false)} /></div>
            <div className="flex-1 bg-black/40" />
          </div>
        )}
        <main className="flex min-w-0 flex-1 flex-col"><Outlet /></main>
        {showPanel && (
          <aside className="hidden w-[340px] shrink-0 border-l border-line bg-surface lg:flex lg:flex-col"><TodoPanel onClose={togglePanel} /></aside>
        )}
      </div>
    </ShellCtx.Provider>
  );
}

/** Sayfa başlığı: menü butonu (telefon), başlık, sağda eylemler ve todo paneli düğmesi */
export function PageHeader({ title, subtitle, icon, actions, noPanelToggle }: { title: ReactNode; subtitle?: ReactNode; icon?: ReactNode; actions?: ReactNode; noPanelToggle?: boolean }) {
  const { panelOpen, togglePanel, openNav } = useShell();
  return (
    <header className="flex h-14 shrink-0 items-center gap-2 border-b border-line bg-surface/80 px-3 backdrop-blur md:px-5">
      <IconButton label="Menüyü aç" className="md:hidden" onClick={openNav}><MenuIcon className="size-5" /></IconButton>
      {icon && <span className="text-muted">{icon}</span>}
      <div className="min-w-0 flex-1">
        <h1 className="truncate text-[15px] font-semibold">{title}</h1>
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
        <NavLink to="/todo" aria-label="Todo listesi" title="Todo listesi" className="inline-flex size-9 items-center justify-center rounded-lg text-muted hover:bg-surface-2 lg:hidden">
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
        {onClose && <button aria-label="Kapat" onClick={onClose} className="rounded-lg p-1.5 hover:bg-white/10"><X className="size-5" /></button>}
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
          {role === 'captain' && <button aria-label="Kanal ekle" title="Kanal ekle" onClick={() => setNewChannel(true)} className="rounded p-0.5 hover:bg-white/10 hover:text-white"><Plus className="size-3.5" /></button>}
        </div>
        {channels.map(c => (
          <NavLink key={c.id} to={`/kanal/${c.name}`} className={item}>
            <Hash className="size-4" /><span className={cx('flex-1 truncate', unread[c.id] ? 'font-semibold text-white' : '')}>{c.name}</span>
            {!!unread[c.id] && <span className="rounded-full bg-brand px-1.5 text-[11px] font-semibold text-white">{unread[c.id]}</span>}
          </NavLink>
        ))}

        <div className="mt-5 space-y-0.5">
          <NavLink to="/todo" className={item}><CheckSquare className="size-4" /><span className="flex-1">Todo</span>{openCount > 0 && <span className="text-xs">{openCount}</span>}</NavLink>
          <NavLink to="/ayarlar" className={item}><Settings className="size-4" />Ayarlar</NavLink>
        </div>
      </nav>

      <button onClick={() => nav('/ayarlar/ai')} className="mx-3 mb-2 flex items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[12.5px] hover:bg-white/5">
        <span className={cx('size-2 shrink-0 rounded-full', aiStatus?.online ? 'bg-emerald-400' : 'bg-zinc-500')} />
        <span className="truncate">{aiStatus?.online ? `DerinAI çevrimiçi${aiStatus.main ? ` · ${aiStatus.main.label}` : ' · deneme modu'}` : 'DerinAI çevrimdışı'}</span>
      </button>

      <div className="border-t border-white/10 p-3">
        <Menu align="left" trigger={open => (
          <button onClick={open} className="flex w-full items-center gap-2.5 rounded-lg p-1.5 text-left hover:bg-white/5">
            <Avatar name={me?.display_name || '?'} color={me?.avatar_color} size={30} />
            <span className="min-w-0 flex-1"><span className="block truncate text-[13.5px] font-medium text-white">{me?.display_name}</span><span className="block truncate text-xs">{session?.user.email}</span></span>
          </button>
        )}>
          {close => (<>
            <ThemeItems close={close} />
            <div className="my-1 border-t border-line" />
            <MenuItem onClick={() => { close(); nav('/ayarlar/profil'); }}><Settings className="size-4" />Profil ayarları</MenuItem>
            <MenuItem danger onClick={() => supabase.auth.signOut()}><LogOut className="size-4" />Çıkış yap</MenuItem>
          </>)}
        </Menu>
      </div>
      <NewChannelModal open={newChannel} onClose={() => setNewChannel(false)} />
    </div>
  );
}

export function applyTheme(t: 'light' | 'dark' | 'system') {
  try { localStorage.setItem('dc-theme', t); } catch {}
  const dark = t === 'dark' || (t === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
}

function ThemeItems({ close }: { close: () => void }) {
  const pick = (t: 'light' | 'dark' | 'system') => { applyTheme(t); close(); };
  return (<>
    <MenuItem onClick={() => pick('light')}><Sun className="size-4" />Açık tema</MenuItem>
    <MenuItem onClick={() => pick('dark')}><Moon className="size-4" />Koyu tema</MenuItem>
    <MenuItem onClick={() => pick('system')}><Monitor className="size-4" />Sistem teması</MenuItem>
  </>);
}
