// Klavye kısayolları: saf yardımcı fonksiyonlar ve kısayol tanımları

export type ShortcutAction =
  | 'quick-switch'
  | 'toggle-todo-panel'
  | 'nav-ai'
  | 'nav-team'
  | 'nav-todo'
  | 'help'
  | 'escape';

export interface ShortcutDef {
  action: ShortcutAction;
  keys: string[];
  macKeys?: string[];
  label: string;
  description: string;
}

export interface TargetLike {
  tagName?: string;
  isContentEditable?: boolean;
  getAttribute?: (name: string) => string | null;
  closest?: (selector: string) => unknown;
}

export interface KeyEventLike {
  key: string;
  code?: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  target?: EventTarget | TargetLike | null;
  defaultPrevented?: boolean;
  isComposing?: boolean;
}

export type QuickSwitchActionId = 'new-chat' | 'toggle-theme' | 'toggle-todo-panel' | 'open-help' | 'open-feedback';

export interface QuickSwitchItem {
  id: string;
  kind: 'channel' | 'conversation' | 'action';
  label: string;
  description?: string;
  keywords?: string[];
  to?: string;
  actionId?: QuickSwitchActionId;
}

export const SHORTCUTS: readonly ShortcutDef[] = [
  {
    action: 'quick-switch',
    keys: ['Ctrl', 'K'],
    macKeys: ['⌘', 'K'],
    label: 'Hızlı geçiş',
    description: 'Sohbet veya kanal ara ve geç',
  },
  {
    action: 'toggle-todo-panel',
    keys: ['Ctrl', 'J'],
    macKeys: ['⌘', 'J'],
    label: 'Todo paneli',
    description: 'Sağdaki todo panelini aç veya kapat',
  },
  {
    action: 'nav-ai',
    keys: ['Alt', '1'],
    label: 'DerinAI',
    description: 'DerinAI sohbet sekmesine geç',
  },
  {
    action: 'nav-team',
    keys: ['Alt', '2'],
    label: 'Takım',
    description: 'Takım kanallarına geç',
  },
  {
    action: 'nav-todo',
    keys: ['Alt', '3'],
    label: 'Todo',
    description: 'Todo sayfasına geç',
  },
  {
    action: 'help',
    keys: ['?'],
    label: 'Kısayol yardımı',
    description: 'Klavye kısayolları penceresini aç',
  },
  {
    action: 'escape',
    keys: ['Esc'],
    label: 'Kapat',
    description: 'Açık pencereyi kapat',
  },
];

const TYPING_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT']);

/** Olay hedefinin yazı yazılan bir alan (input/textarea/select/contenteditable) olup olmadığını döner */
export function isTypingTarget(target: EventTarget | TargetLike | null | undefined): boolean {
  if (!target || typeof target !== 'object') return false;
  const el = target as TargetLike;
  if (typeof el.tagName === 'string' && TYPING_TAGS.has(el.tagName.toUpperCase())) return true;
  if (el.isContentEditable === true) return true;
  if (typeof el.getAttribute === 'function') {
    const attr = el.getAttribute('contenteditable');
    if (attr !== null && attr.toLowerCase() !== 'false') return true;
  }
  if (typeof el.closest === 'function') {
    if (el.closest('[contenteditable="true"], [contenteditable=""], [contenteditable="plaintext-only"]')) return true;
  }
  return false;
}

/** Klavye olayını uygulama kısayol eylemine eşler; eşleşme yoksa null döner */
export function matchShortcut(event: KeyEventLike): ShortcutAction | null {
  if (!event || event.defaultPrevented || event.isComposing) return null;

  const key = event.key ?? '';
  const lower = key.toLowerCase();
  const mod = Boolean(event.ctrlKey || event.metaKey);
  const alt = Boolean(event.altKey);
  const shift = Boolean(event.shiftKey);

  if (key === 'Escape' && !mod && !alt) return 'escape';

  if (mod && !alt && !shift) {
    if (lower === 'k' || event.code === 'KeyK') return 'quick-switch';
    if (lower === 'j' || event.code === 'KeyJ') return 'toggle-todo-panel';
  }

  if (isTypingTarget(event.target)) return null;

  if (alt && !mod && !shift) {
    if (key === '1' || event.code === 'Digit1') return 'nav-ai';
    if (key === '2' || event.code === 'Digit2') return 'nav-team';
    if (key === '3' || event.code === 'Digit3') return 'nav-todo';
  }

  if (key === '?' && !mod && !alt) return 'help';

  return null;
}

export function isMacPlatform(platform?: string): boolean {
  const p = platform ?? (typeof navigator !== 'undefined' ? navigator.platform : '');
  return /Mac|iPhone|iPad|iPod/i.test(p);
}

export function formatShortcutKeys(def: ShortcutDef, isMac = isMacPlatform()): string[] {
  return isMac && def.macKeys ? def.macKeys : def.keys;
}

/** Hızlı geçiş listesini sorguya göre filtreler */
export function filterQuickSwitchItems(items: readonly QuickSwitchItem[], query: string): QuickSwitchItem[] {
  const q = query.trim().toLocaleLowerCase('tr');
  if (!q) return [...items];
  return items.filter(item => {
    if (item.label.toLocaleLowerCase('tr').includes(q)) return true;
    if (item.description?.toLocaleLowerCase('tr').includes(q)) return true;
    if (item.keywords?.some(kw => kw.toLocaleLowerCase('tr').includes(q))) return true;
    return false;
  });
}
