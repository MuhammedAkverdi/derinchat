// Uygulama iskeleti: sol menü, sayfa, isteğe bağlı sağ todo paneli
import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Sparkles, Hash, CheckSquare, Settings, Plus, Menu as MenuIcon, PanelRightOpen, PanelRightClose, LogOut, Moon, Sun, Monitor, MessageSquare, MessageSquarePlus, Search, X, Keyboard, Brain, Zap } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useApp } from '../state/app';
import { cx } from '../lib/format';
import { applyTheme, getTheme, isDarkResolved, useTheme } from '../lib/theme';
import { SHORTCUTS, filterQuickSwitchItems, formatShortcutKeys, isMacPlatform, matchShortcut, type QuickSwitchActionId, type QuickSwitchItem } from '../lib/shortcuts';
import { groupConversationsByDate } from '../lib/sidebar';
import { Avatar, IconButton, Menu, MenuItem, Modal, useFocusTrap } from './ui';
import { Logo } from './Brand';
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
        <aside className="hidden w-[264px] shrink-0 md:flex"><Sidebar onOpenHelp={openHelp} /></aside>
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
  const { panelOpen, togglePanel, openNav, openQuick } = useShell();
  return (
    <header className="flex h-14 shrink-0 items-center gap-2 border-b border-line bg-surface px-3 md:px-5">
      <IconButton label="Menüyü aç" className="md:hidden" onClick={openNav}><MenuIcon className="size-5" /></IconButton>
      {icon && <span className="text-muted">{icon}</span>}
      <div className="min-w-0 flex-1">
        <h1 className="truncate text-[16px] font-semibold tracking-[-0.01em]">{title}</h1>
        {subtitle && <p className="truncate text-xs text-muted">{subtitle}</p>}
      </div>
      {actions}
      <IconButton label="Hızlı geçiş" className="lg:hidden" onClick={openQuick}><Search className="size-[18px]" /></IconButton>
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

function Sidebar({ onClose, onOpenHelp }: { onClose?: () => void; onOpenHelp: () => void }) {
  const { team, me, role, channels, conversations, todos, unread, aiStatus, session } = useApp();
  const { openQuick, openFeedback } = useShell();
  const nav = useNavigate();
  const sidebarId = useId();
  const [newChannel, setNewChannel] = useState(false);
  const [showAllConvs, setShowAllConvs] = useState(false);
  const openCount = todos.filter(t => !t.done).length;
  const convGroups = useMemo(() => {
    const visible = showAllConvs ? conversations : conversations.slice(0, 12);
    return groupConversationsByDate(visible);
  }, [conversations, showAllConvs]);
  const item = ({ isActive }: { isActive: boolean }) =>
    cx('flex min-h-11 md:min-h-9 md:h-9 items-center gap-2.5 rounded-lg px-2.5 text-[14px] transition-colors', isActive ? 'bg-sidebar-2 text-white' : 'text-sidebar-text hover:bg-white/5 hover:text-white');

  const statusText = aiStatus?.online
    ? (aiStatus.main?.kind === 'vertex' ? 'DerinAI · Vertex AI (7/24)' : 'DerinAI çevrimiçi')
    : 'DerinAI bağlı değil';
  const aiStatusContent = (
    <>
      <span className={cx('size-2 shrink-0 rounded-full', aiStatus?.online ? 'bg-emerald-400' : 'bg-zinc-500')} />
      <span className="truncate">{statusText}</span>
    </>
  );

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
        <button
          type="button"
          onClick={openQuick}
          className="mt-2 flex min-h-11 md:min-h-9 md:h-9 w-full items-center gap-2 rounded-lg border border-white/10 bg-white/5 px-2.5 text-[13px] text-sidebar-text/90 transition-colors hover:bg-white/10 hover:text-white"
        >
          <Search className="size-3.5 shrink-0 opacity-75" />
          <span className="flex-1 truncate text-left">Hızlı geçiş…</span>
          <kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[11px] font-medium tabular-nums text-sidebar-text/85">
            {isMacPlatform() ? '⌘K' : 'Ctrl K'}
          </kbd>
        </button>
      </div>

      <nav className="scroll-thin flex-1 overflow-y-auto px-3 pb-3">
        <NavLink to="/ai" end className={item}><Sparkles className="size-4" /><span className="flex-1">Yeni sohbet</span><Plus className="size-3.5 opacity-70" /></NavLink>
        {convGroups.length > 0 && (
          <div className="mt-1 space-y-0.5">
            {convGroups.map((group, gi) => {
              const groupId = `${sidebarId}-cg-${gi}`;
              return (
                <div key={group.label} role="group" aria-labelledby={groupId}>
                  <div id={groupId} className="px-2.5 pt-2.5 pb-1 text-[11px] font-medium text-sidebar-text/75">{group.label}</div>
                  <div className="space-y-0.5">
                    {group.items.map(c => (
                      <NavLink key={c.id} to={`/ai/${c.id}`} className={({ isActive }) => cx('flex min-h-11 md:min-h-8 md:h-8 items-center gap-2 truncate rounded-lg px-2.5 text-[13px] transition-colors', isActive ? 'bg-sidebar-2 text-white' : 'hover:bg-white/5 hover:text-white')}>
                        <MessageSquare className="size-3.5 shrink-0 opacity-60" /><span className="truncate">{c.title || 'Adsız sohbet'}</span>
                      </NavLink>
                    ))}
                  </div>
                </div>
              );
            })}
            {conversations.length > 12 && (
              <button
                type="button"
                onClick={() => setShowAllConvs(v => !v)}
                className="mt-1 flex min-h-11 md:min-h-8 md:h-8 w-full items-center rounded-lg px-2.5 text-[12.5px] font-medium text-sidebar-text/80 transition-colors hover:bg-white/5 hover:text-white"
              >
                {showAllConvs ? 'Daha az göster' : `Tümünü göster (${conversations.length})`}
              </button>
            )}
          </div>
        )}

        <div className="mt-5 mb-1 flex items-center justify-between px-2.5 text-[11.5px] font-semibold uppercase tracking-wide text-sidebar-text/75">
          <span>Kanallar</span>
          {role === 'captain' && <button aria-label="Kanal ekle" title="Kanal ekle" onClick={() => setNewChannel(true)} className="flex size-11 md:size-8 items-center justify-center rounded-md hover:bg-white/10 hover:text-white"><Plus className="size-3.5" /></button>}
        </div>
        {channels.map(c => (
          <NavLink key={c.id} to={`/kanal/${c.name}`} className={item}>
            <Hash className="size-4" /><span className={cx('flex-1 truncate', unread[c.id] ? 'font-semibold text-white' : '')}>{c.name}</span>
            {!!unread[c.id] && <span className="rounded-full bg-brand-solid px-1.5 text-[11px] font-semibold tabular-nums text-white">{unread[c.id]}</span>}
          </NavLink>
        ))}

        <div className="mt-5 space-y-0.5">
          <NavLink to="/todo" className={item}><CheckSquare className="size-4" /><span className="flex-1">Todo</span>{openCount > 0 && <span className="text-xs tabular-nums">{openCount}</span>}</NavLink>
          <NavLink to="/geri-bildirim" className={item}><MessageSquarePlus className="size-4" />Geri bildirim</NavLink>
          <NavLink to="/ayarlar" className={item}><Settings className="size-4" />Ayarlar</NavLink>
        </div>
      </nav>

      <button
        type="button"
        onClick={openFeedback}
        className="mx-3 mb-1 flex min-h-11 md:min-h-9 items-center gap-2.5 rounded-lg px-2.5 text-left text-[13px] text-sidebar-text/85 transition-colors hover:bg-white/5 hover:text-white"
      >
        <MessageSquarePlus className="size-4 shrink-0" />
        <span>Hızlı geri bildirim</span>
      </button>

      {role === 'captain' ? (
        <button type="button" onClick={() => nav('/ayarlar/ai')} aria-label={`${statusText} — bağlayıcı ayarlarını aç`} title="Bağlayıcı ayarlarını aç" className="mx-3 mb-2 flex items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[12.5px] transition-colors hover:bg-white/5 hover:text-white">
          {aiStatusContent}
        </button>
      ) : (
        <div role="status" className="mx-3 mb-2 flex items-center gap-2 rounded-lg px-2.5 py-2 text-[12.5px] text-sidebar-text/80">
          {aiStatusContent}
        </div>
      )}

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
            <MenuItem onClick={() => { close(); openFeedback(); }}><MessageSquarePlus className="size-4" />Geri bildirim gönder</MenuItem>
            <MenuItem onClick={() => { close(); onOpenHelp(); }}><Keyboard className="size-4" />Klavye kısayolları</MenuItem>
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

function QuickSwitchIcon({ item }: { item: QuickSwitchItem }) {
  const cls = 'size-4 shrink-0 opacity-70';
  if (item.kind === 'channel') return <Hash className={cls} />;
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
                  <QuickSwitchIcon item={item} />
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
