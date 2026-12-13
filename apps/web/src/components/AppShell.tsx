// Uygulama iskeleti: sol menü, sayfa, isteğe bağlı sağ todo paneli
import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Sparkles, Hash, Lock, CheckSquare, Settings, Plus, Menu as MenuIcon, LogOut, Moon, Sun, Monitor, MessageSquare, MessageSquarePlus, Search, X, Keyboard, Brain, Zap } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useApp } from '../state/app';
import { cx } from '../lib/format';
import { applyTheme, getTheme, isDarkResolved, useTheme } from '../lib/theme';
import { SHORTCUTS, filterQuickSwitchItems, formatShortcutKeys, isMacPlatform, matchShortcut, type QuickSwitchActionId, type QuickSwitchItem } from '../lib/shortcuts';
import { Avatar, IconButton, Menu, MenuItem, Modal, useFocusTrap } from './ui';
import { TodoPanel } from './TodoPanel';
import { NewChannelModal } from './NewChannelModal';
import { FeedbackModal } from './FeedbackModal';

export { applyTheme };

interface Shell { panelOpen: boolean; togglePanel: () => void; openNav: () => void; openQuick: () => void; openFeedback: () => void }
const ShellCtx = createContext<Shell>({ panelOpen: false, togglePanel: () => {}, openNav: () => {}, openQuick: () => {}, openFeedback: () => {} });
export const useShell = () => useContext(ShellCtx);

const readPanel = () => { try { return localStorage.getItem('dc-todo-panel') === '1'; } catch { return false; } };

function useMediaMatch(query: string): boolean {
  const [matches, setMatches] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia(query).matches
      : false,
  );
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mql = window.matchMedia(query);
    const onChange = (e: MediaQueryListEvent) => setMatches(e.matches);
    setMatches(mql.matches);
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, [query]);
  return matches;
}

export function AppShell() {
  const { channels } = useApp();
  const [dockedOpen, setDockedOpen] = useState(readPanel);
  const [overlayOpen, setOverlayOpen] = useState(false);
  const [navOpen, setNavOpen] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const isLgUp = useMediaMatch('(min-width: 1024px)');
  const isXl = useMediaMatch('(min-width: 1280px)');
  const isLgOverlay = isLgUp && !isXl;
  const drawerRef = useRef<HTMLDivElement>(null);
  const todoDrawerRef = useRef<HTMLElement>(null);
  const closeNav = useCallback(() => setNavOpen(false), []);
  const closeOverlay = useCallback(() => setOverlayOpen(false), []);
  useFocusTrap(drawerRef, navOpen, closeNav);
  const loc = useLocation();
  const nav = useNavigate();
  useEffect(() => {
    setNavOpen(false);
    setOverlayOpen(false);
  }, [loc.pathname]);

  const panelExcluded = loc.pathname.startsWith('/todo') || loc.pathname.startsWith('/ayarlar') || loc.pathname.startsWith('/geri-bildirim');
  const showDockedPanel = !panelExcluded && isXl && dockedOpen;
  const showOverlayPanel = !panelExcluded && isLgOverlay && overlayOpen;
  const panelOpen = showDockedPanel || showOverlayPanel;

  const togglePanel = useCallback(() => {
    if (isXl) {
      setDockedOpen(o => {
        const next = !o;
        try { localStorage.setItem('dc-todo-panel', next ? '1' : '0'); } catch {}
        return next;
      });
    } else if (isLgOverlay) {
      setOverlayOpen(o => !o);
    }
  }, [isXl, isLgOverlay]);

  const openQuick = useCallback(() => { setNavOpen(false); setOverlayOpen(false); setHelpOpen(false); setFeedbackOpen(false); setQuickOpen(true); }, []);
  const openHelp = useCallback(() => { setNavOpen(false); setOverlayOpen(false); setQuickOpen(false); setFeedbackOpen(false); setHelpOpen(true); }, []);
  const openFeedback = useCallback(() => { setNavOpen(false); setOverlayOpen(false); setQuickOpen(false); setHelpOpen(false); setFeedbackOpen(true); }, []);
  useFocusTrap(todoDrawerRef, showOverlayPanel, closeOverlay);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const action = matchShortcut(e);
      if (!action || action === 'escape') return;
      e.preventDefault();
      if (action === 'quick-switch') { setNavOpen(false); setOverlayOpen(false); setHelpOpen(false); setFeedbackOpen(false); setQuickOpen(o => !o); }
      else if (action === 'toggle-todo-panel') { setNavOpen(false); setQuickOpen(false); setHelpOpen(false); setFeedbackOpen(false); togglePanel(); }
      else if (action === 'nav-ai') { setNavOpen(false); setQuickOpen(false); setHelpOpen(false); setFeedbackOpen(false); nav('/ai'); }
      else if (action === 'nav-team') { setNavOpen(false); setQuickOpen(false); setHelpOpen(false); setFeedbackOpen(false); nav(`/kanal/${channels[0]?.name ?? 'genel'}`); }
      else if (action === 'nav-todo') { setNavOpen(false); setQuickOpen(false); setHelpOpen(false); setFeedbackOpen(false); nav('/todo'); }
      else if (action === 'help') { setNavOpen(false); setOverlayOpen(false); setQuickOpen(false); setFeedbackOpen(false); setHelpOpen(o => !o); }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [channels, nav, togglePanel]);

  return (
    <ShellCtx.Provider value={{ panelOpen, togglePanel, openNav: () => setNavOpen(true), openQuick, openFeedback }}>
      <div className="flex h-dvh overflow-hidden">
        <aside className="hidden w-[240px] shrink-0 md:flex"><Sidebar onOpenHelp={openHelp} /></aside>
        {navOpen && (
          <div className="fixed inset-0 z-40 flex md:hidden" onClick={closeNav}>
            <div ref={drawerRef} role="dialog" aria-modal="true" aria-label="Gezinme menüsü" tabIndex={-1}
              className="dc-slide-left flex h-full w-[84%] max-w-[300px] outline-none" onClick={e => e.stopPropagation()}>
              <Sidebar onClose={closeNav} onOpenHelp={openHelp} />
            </div>
            <div className="dc-backdrop flex-1 bg-black/45 backdrop-blur-[1px]" />
          </div>
        )}
        <main className="flex min-w-0 flex-1 flex-col"><Outlet /></main>
        {showDockedPanel && (
          <aside className="flex w-[320px] shrink-0 flex-col border-l border-line bg-surface 2xl:w-[340px]">
            <TodoPanel onClose={togglePanel} />
          </aside>
        )}
        {showOverlayPanel && (
          <div className="fixed inset-0 z-40 flex justify-end">
            <div className="dc-backdrop flex-1 bg-black/35 backdrop-blur-[1px]" onClick={closeOverlay} />
            <aside
              ref={todoDrawerRef}
              role="dialog"
              aria-modal="true"
              aria-label="Açık todo'lar"
              tabIndex={-1}
              className="dc-slide-right flex h-full w-[340px] flex-col border-l border-line bg-surface shadow-float outline-none"
            >
              <TodoPanel onClose={closeOverlay} />
            </aside>
          </div>
        )}
      </div>
      <QuickSwitchModal open={quickOpen} onClose={() => setQuickOpen(false)} onTogglePanel={togglePanel} onOpenHelp={openHelp} onOpenFeedback={openFeedback} />
      <Modal open={helpOpen} onClose={() => setHelpOpen(false)} title="Klavye kısayolları">
        <ShortcutList />
      </Modal>
      <FeedbackModal open={feedbackOpen} onClose={() => setFeedbackOpen(false)} />
    </ShellCtx.Provider>
  );
}

/** Sayfa başlığı: menü butonu (telefon), başlık, sağda eylemler ve todo paneli düğmesi */
export function PageHeader({ title, subtitle, icon, actions, noPanelToggle }: { title: ReactNode; subtitle?: ReactNode; icon?: ReactNode; actions?: ReactNode; noPanelToggle?: boolean }) {
  const { todos } = useApp();
  const { panelOpen, togglePanel, openNav, openQuick } = useShell();
  const openCount = todos.filter(t => !t.done).length;
  return (
    <header className="flex h-14 shrink-0 items-center gap-2 border-b border-line bg-surface px-4 md:px-6">
      <IconButton type="button" label="Menüyü aç" className="md:hidden" onClick={openNav}><MenuIcon className="size-5" /></IconButton>
      {icon && <span className="text-muted">{icon}</span>}
      <div className="min-w-0 flex-1">
        <h1 className="truncate text-[16px] font-semibold tracking-[-0.01em] text-ink">{title}</h1>
        {subtitle && <p className="truncate text-xs text-muted">{subtitle}</p>}
      </div>
      {actions}
      <IconButton type="button" label="Hızlı geçiş" className="lg:hidden" onClick={openQuick}><Search className="size-[18px]" /></IconButton>
      {!noPanelToggle && (
        <button
          type="button"
          onClick={togglePanel}
          aria-pressed={panelOpen}
          aria-label={panelOpen ? 'Görevler panelini kapat' : 'Görevler panelini aç'}
          className={cx(
            'hidden lg:inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium transition-colors',
            panelOpen ? 'bg-brand-soft text-brand' : 'bg-surface-2 text-muted hover:text-ink',
          )}
        >
          <CheckSquare className="size-3.5 shrink-0" />
          <span>Görevler</span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">{openCount}</span>
        </button>
      )}
      {!noPanelToggle && (
        <NavLink to="/todo" aria-label="Görevler" title="Görevler" className="inline-flex size-11 items-center justify-center rounded-[10px] text-muted transition-colors hover:bg-surface-2 hover:text-ink md:size-9 lg:hidden">
          <CheckSquare className="size-[18px]" />
        </NavLink>
      )}
    </header>
  );
}

function Sidebar({ onClose, onOpenHelp }: { onClose?: () => void; onOpenHelp: () => void }) {
  const { team, me, role, isAppAdmin, channels, conversations, todos, unread, aiStatus } = useApp();
  const { openQuick, openFeedback } = useShell();
  const nav = useNavigate();
  const convHeadingId = useId();
  const [newChannel, setNewChannel] = useState(false);
  const [showAllConvs, setShowAllConvs] = useState(false);
  const openCount = todos.filter(t => !t.done).length;
  const visibleConvs = useMemo(
    () => (showAllConvs ? conversations : conversations.slice(0, 5)),
    [conversations, showAllConvs],
  );
  const navItem = ({ isActive }: { isActive: boolean }) =>
    cx(
      'flex min-h-11 md:min-h-9 md:h-9 items-center gap-2.5 rounded-lg px-2.5 text-[13.5px] transition-colors',
      isActive ? 'bg-brand-soft font-medium text-brand' : 'text-sidebar-text hover:bg-surface/80 hover:text-ink',
    );

  return (
    <div className="flex w-full flex-col border-r border-line bg-sidebar text-sidebar-text">
      <div className="flex h-14 shrink-0 items-center gap-2.5 border-b border-line/70 px-3">
        <img src="/derinmavi-emblem.png" alt="DerinChat" className="size-7 shrink-0 rounded-lg object-contain" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13.5px] font-semibold leading-tight text-ink">{team?.name || 'DerinChat'}</p>
          <p className="truncate text-[11.5px] leading-tight text-muted">{role === 'captain' ? 'Kaptan' : 'Üye'}</p>
        </div>
        <button
          type="button"
          onClick={openQuick}
          aria-label="Hızlı geçiş"
          title="Hızlı geçiş"
          className="inline-flex min-h-11 md:min-h-8 shrink-0 items-center gap-1 rounded-lg border border-line bg-surface px-2 text-[11.5px] font-medium text-muted shadow-card transition-colors hover:bg-surface-2 hover:text-ink"
        >
          <Search className="size-3.5 shrink-0" />
          <kbd className="font-mono text-[11px] tabular-nums">{isMacPlatform() ? '⌘K' : 'Ctrl K'}</kbd>
        </button>
        {onClose && (
          <button
            type="button"
            aria-label="Kapat"
            onClick={onClose}
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface/80 hover:text-ink md:hidden"
          >
            <X className="size-5" />
          </button>
        )}
      </div>

      <nav className="scroll-thin flex-1 overflow-y-auto px-2.5 py-3">
        <NavLink to="/ai" end className={navItem}>
          <Sparkles className="size-4 shrink-0" />
          <span className="flex-1 truncate">Yeni sohbet</span>
          <Plus className="size-3.5 shrink-0 opacity-70" />
        </NavLink>

        {visibleConvs.length > 0 && (
          <div role="group" aria-labelledby={convHeadingId} className="mt-4">
            <div id={convHeadingId} className="px-2.5 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted">
              Son sohbetler
            </div>
            <div className="space-y-0.5">
              {visibleConvs.map(c => (
                <NavLink
                  key={c.id}
                  to={`/ai/${c.id}`}
                  className={({ isActive }) =>
                    cx(
                      'flex min-h-11 md:min-h-8 md:h-8 items-center gap-2 truncate rounded-lg px-2.5 text-[13px] transition-colors',
                      isActive ? 'bg-surface font-medium text-ink shadow-xs' : 'text-sidebar-text hover:bg-surface/80 hover:text-ink',
                    )
                  }
                >
                  <MessageSquare className="size-3.5 shrink-0 opacity-60" />
                  <span className="truncate">{c.title || 'Adsız sohbet'}</span>
                </NavLink>
              ))}
            </div>
            {conversations.length > 5 && (
              <button
                type="button"
                onClick={() => setShowAllConvs(v => !v)}
                className="mt-0.5 flex min-h-11 md:min-h-8 md:h-8 w-full items-center rounded-lg px-2.5 text-[12.5px] font-medium text-muted transition-colors hover:bg-surface/80 hover:text-ink"
              >
                {showAllConvs ? 'Daha az göster' : `Tümünü göster (${conversations.length})`}
              </button>
            )}
          </div>
        )}

        <div className="mt-5 mb-1 flex items-center justify-between px-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted">
          <span>Kanallar</span>
          {role === 'captain' && (
            <button
              type="button"
              aria-label="Kanal ekle"
              title="Kanal ekle"
              onClick={() => setNewChannel(true)}
              className="flex size-11 md:size-7 items-center justify-center rounded-md text-muted transition-colors hover:bg-surface/80 hover:text-ink"
            >
              <Plus className="size-3.5" />
            </button>
          )}
        </div>
        <div className="space-y-0.5">
          {channels.map(c => {
            const ChannelIcon = c.unit_id ? Lock : Hash;
            return (
              <NavLink key={c.id} to={`/kanal/${c.name}`} className={navItem}>
                <ChannelIcon className="size-4 shrink-0 opacity-75" aria-hidden="true" />
                <span className={cx('flex-1 truncate', unread[c.id] ? 'font-semibold text-ink' : '')}>{c.name}</span>
                {!!unread[c.id] && (
                  <span className="rounded-full bg-brand-solid px-1.5 py-0.5 text-[11px] font-semibold leading-none tabular-nums text-white">
                    {unread[c.id]}
                  </span>
                )}
              </NavLink>
            );
          })}
        </div>

        <div className="mt-5">
          <NavLink to="/todo" className={navItem}>
            <CheckSquare className="size-4 shrink-0" />
            <span className="flex-1 truncate">Görevler</span>
            {openCount > 0 && <span className="text-xs font-medium tabular-nums text-muted">{openCount}</span>}
          </NavLink>
        </div>
      </nav>

      <div className="flex items-center gap-1 border-t border-line p-2.5">
        <div className="min-w-0 flex-1">
          <Menu align="left" placement="up" trigger={(open, isOpen) => (
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={isOpen}
              onClick={open}
              className="flex min-h-11 md:min-h-10 w-full items-center gap-2.5 rounded-lg px-1.5 py-1 text-left transition-colors hover:bg-surface/80"
            >
              <Avatar name={me?.display_name || '?'} color={me?.avatar_color} size={30} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-medium text-ink">{me?.display_name || 'Kullanıcı'}</span>
                <span className="flex items-center gap-1.5 truncate text-[11.5px] text-muted">
                  <span className={cx('size-1.5 shrink-0 rounded-full', aiStatus?.online ? 'bg-ok-solid' : 'bg-muted/50')} />
                  <span className="truncate">{aiStatus?.online ? 'DerinAI · Çevrimiçi' : 'Bağlı değil'}</span>
                </span>
              </span>
            </button>
          )}>
            {close => (<>
              <MenuItem onClick={() => { close(); nav('/ayarlar'); }}><Settings className="size-4" />Ayarlar</MenuItem>
              <MenuItem onClick={() => { close(); openFeedback(); }}><MessageSquarePlus className="size-4" />Geri bildirim gönder</MenuItem>
              <MenuItem onClick={() => { close(); nav('/geri-bildirim'); }}><MessageSquare className="size-4" />{isAppAdmin ? 'Yönetim kutusu' : 'Geri bildirimlerim'}</MenuItem>
              <div role="separator" className="my-1 border-t border-line" />
              <ThemeItems close={close} />
              <div role="separator" className="my-1 border-t border-line" />
              <MenuItem onClick={() => { close(); onOpenHelp(); }}><Keyboard className="size-4" />Klavye kısayolları</MenuItem>
              <MenuItem danger onClick={() => supabase.auth.signOut()}><LogOut className="size-4" />Çıkış yap</MenuItem>
            </>)}
          </Menu>
        </div>
        <NavLink
          to="/ayarlar"
          aria-label="Ayarlar"
          title="Ayarlar"
          className={({ isActive }) =>
            cx(
              'inline-flex size-11 md:size-8 shrink-0 items-center justify-center rounded-lg transition-colors',
              isActive ? 'bg-brand-soft text-brand' : 'text-muted hover:bg-surface/80 hover:text-ink',
            )
          }
        >
          <Settings className="size-4" />
        </NavLink>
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

const QUICK_ACTIONS: readonly QuickSwitchItem[] = [
  { id: 'act:new-chat', kind: 'action', label: 'Yeni DerinAI sohbeti', to: '/ai', actionId: 'new-chat', keywords: ['ai', 'sohbet', 'yeni'] },
  { id: 'act:todo', kind: 'action', label: 'Yapılacaklar (Todo)', to: '/todo', keywords: ['todo', 'görev', 'liste'] },
  { id: 'act:memory', kind: 'action', label: 'Hafıza & Rüya', to: '/ayarlar/hafiza', keywords: ['hafıza', 'not', 'rüya'] },
  { id: 'act:toggle-panel', kind: 'action', label: 'Todo panelini aç / kapat', actionId: 'toggle-todo-panel', keywords: ['panel', 'todo', 'kenar'] },
  { id: 'act:toggle-theme', kind: 'action', label: 'Temayı değiştir (Açık / Koyu)', actionId: 'toggle-theme', keywords: ['tema', 'koyu', 'açık', 'dark'] },
  { id: 'act:open-help', kind: 'action', label: 'Klavye kısayolları', actionId: 'open-help', keywords: ['kısayol', 'yardım', 'klavye'] },
  { id: 'act:feedback', kind: 'action', label: 'Geri bildirim gönder', actionId: 'open-feedback', keywords: ['geri bildirim', 'feedback', 'hata', 'öneri', 'fikir'] },
  { id: 'act:feedback-list', kind: 'action', label: 'Geri bildirimler', to: '/geri-bildirim', keywords: ['geri bildirim', 'feedback', 'kutu'] },
];

const KIND_BADGE: Record<QuickSwitchItem['kind'], string> = {
  channel: 'Kanal',
  conversation: 'Sohbet',
  action: 'Eylem',
};

function QuickSwitchIcon({ item, locked }: { item: QuickSwitchItem; locked?: boolean }) {
  const cls = 'size-4 shrink-0 opacity-70';
  if (item.kind === 'channel') return locked ? <Lock className={cls} aria-hidden="true" /> : <Hash className={cls} aria-hidden="true" />;
  if (item.kind === 'conversation') return <MessageSquare className={cls} />;
  if (item.id === 'act:new-chat' || item.actionId === 'new-chat') return <Sparkles className={cls} />;
  if (item.id === 'act:todo' || item.actionId === 'toggle-todo-panel') return <CheckSquare className={cls} />;
  if (item.id === 'act:memory') return <Brain className={cls} />;
  if (item.actionId === 'toggle-theme') return <Moon className={cls} />;
  if (item.actionId === 'open-help') return <Keyboard className={cls} />;
  if (item.id === 'act:feedback' || item.id === 'act:feedback-list' || item.actionId === 'open-feedback') return <MessageSquarePlus className={cls} />;
  return <Zap className={cls} />;
}

function runQuickAction(
  actionId: QuickSwitchActionId | undefined,
  onTogglePanel: () => void,
  onOpenHelp: () => void,
  onOpenFeedback: () => void,
  navAi: () => void,
) {
  if (actionId === 'toggle-theme') applyTheme(isDarkResolved(getTheme()) ? 'light' : 'dark');
  else if (actionId === 'toggle-todo-panel') onTogglePanel();
  else if (actionId === 'open-help') onOpenHelp();
  else if (actionId === 'open-feedback') onOpenFeedback();
  else if (actionId === 'new-chat') navAi();
}

function QuickSwitchModal({ open, onClose, onTogglePanel, onOpenHelp, onOpenFeedback }: { open: boolean; onClose: () => void; onTogglePanel: () => void; onOpenHelp: () => void; onOpenFeedback: () => void }) {
  const { channels, conversations } = useApp();
  const nav = useNavigate();
  const listId = useId();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const lockedChannelIds = useMemo(
    () => new Set(channels.filter(c => c.unit_id).map(c => `ch:${c.id}`)),
    [channels],
  );

  const allItems = useMemo<QuickSwitchItem[]>(() => [
    ...channels.map(c => ({ id: `ch:${c.id}`, kind: 'channel' as const, label: c.name, to: `/kanal/${c.name}` })),
    ...conversations.map(c => ({ id: `cv:${c.id}`, kind: 'conversation' as const, label: c.title || 'Adsız sohbet', to: `/ai/${c.id}` })),
    ...QUICK_ACTIONS,
  ], [channels, conversations]);

  const filtered = useMemo(() => filterQuickSwitchItems(allItems, query), [allItems, query]);
  optionRefs.current.length = filtered.length;

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActive(0);
    const id = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(id);
  }, [open]);

  useEffect(() => { setActive(0); }, [query]);

  useEffect(() => {
    if (!open) return;
    optionRefs.current[active]?.scrollIntoView?.({ block: 'nearest' });
  }, [open, active, filtered.length]);

  function select(item: QuickSwitchItem) {
    onClose();
    if (item.to) {
      nav(item.to);
      return;
    }
    runQuickAction(item.actionId, onTogglePanel, onOpenHelp, onOpenFeedback, () => nav('/ai'));
  }

  function onInputKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!filtered.length) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive(i => (i + 1) % filtered.length); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(i => (i - 1 + filtered.length) % filtered.length); }
    else if (e.key === 'Home') { e.preventDefault(); setActive(0); }
    else if (e.key === 'End') { e.preventDefault(); setActive(filtered.length - 1); }
    else if (e.key === 'Enter') { e.preventDefault(); select(filtered[active] ?? filtered[0]); }
  }

  return (
    <Modal open={open} onClose={onClose} title="Hızlı geçiş">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
        <input
          ref={inputRef}
          name="quick-switch-search"
          role="combobox"
          aria-label="Sohbet, kanal veya eylem ara"
          aria-autocomplete="list"
          aria-expanded={filtered.length > 0}
          aria-controls={filtered.length > 0 ? listId : undefined}
          aria-activedescendant={filtered[active] ? `${listId}-opt-${active}` : undefined}
          value={query}
          onChange={e => setQuery(e.target.value)}
          onKeyDown={onInputKeyDown}
          placeholder="Sohbet, kanal veya eylem ara..."
          className="h-10 w-full rounded-lg border border-line bg-surface pl-9 pr-3 text-sm text-ink placeholder:text-muted outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/20"
        />
      </div>
      <div className="mt-3 max-h-72 overflow-y-auto">
        {filtered.length === 0 ? (
          <p role="status" aria-live="polite" className="py-6 text-center text-sm text-muted">Eşleşen sohbet, kanal veya eylem bulunamadı.</p>
        ) : (
          <ul id={listId} role="listbox" className="space-y-0.5">
            {filtered.map((item, i) => (
              <li key={item.id} role="presentation">
                <button
                  id={`${listId}-opt-${i}`}
                  ref={el => { optionRefs.current[i] = el; }}
                  role="option"
                  aria-selected={i === active}
                  tabIndex={-1}
                  type="button"
                  onMouseDown={e => e.preventDefault()}
                  onClick={() => select(item)}
                  onMouseEnter={() => setActive(i)}
                  className={cx(
                    'flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm transition-colors',
                    i === active ? 'bg-brand-soft text-brand' : 'text-ink hover:bg-surface-2',
                  )}
                >
                  <QuickSwitchIcon item={item} locked={lockedChannelIds.has(item.id)} />
                  <span className="min-w-0 flex-1 truncate">{item.label}</span>
                  <span className="text-xs text-muted">{KIND_BADGE[item.kind]}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  );
}
