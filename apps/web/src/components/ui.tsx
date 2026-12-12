// Küçük, tutarlı arayüz parçaları
import { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type RefObject, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { createPortal } from 'react-dom';
import { Loader2, X, Check, CheckCircle2, AlertCircle, Info } from 'lucide-react';
import { cx, initials } from '../lib/format';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
const variants: Record<Variant, string> = {
  primary: 'bg-brand-solid text-white hover:bg-brand-solid-hover shadow-xs',
  secondary: 'bg-surface text-ink border border-line hover:bg-surface-2',
  ghost: 'text-ink hover:bg-surface-2',
  danger: 'bg-danger-solid text-white hover:bg-danger-solid-hover shadow-xs',
};

export function Button({ variant = 'primary', size = 'md', loading, className, children, disabled, type = 'button', ...p }:
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md'; loading?: boolean }) {
  return (
    <button {...p} type={type} disabled={disabled || loading}
      className={cx('inline-flex items-center justify-center gap-2 rounded-[10px] font-medium transition-[background-color,border-color,color,transform,box-shadow] duration-150 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100 whitespace-nowrap',
        size === 'sm' ? 'min-h-11 md:min-h-9 px-3 text-[13px]' : 'min-h-11 md:min-h-10 px-4 text-sm', variants[variant], className)}>
      {loading && <Loader2 className="size-4 animate-spin" />}{children}
    </button>
  );
}

export function IconButton({ label, className, children, active, type = 'button', ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; active?: boolean }) {
  return (
    <button {...p} type={type} aria-label={label} title={label}
      className={cx('inline-flex size-11 md:size-9 items-center justify-center rounded-[10px] text-muted transition-[background-color,color,transform] duration-150 hover:bg-surface-2 hover:text-ink active:scale-[0.95] disabled:opacity-40 disabled:pointer-events-none',
        active && 'bg-brand-soft text-brand', className)}>
      {children}
    </button>
  );
}

const field = 'w-full rounded-[10px] border border-line bg-surface px-3 py-2 text-ink placeholder:text-muted outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/20 disabled:cursor-not-allowed disabled:bg-surface-2 disabled:text-muted disabled:opacity-80';
export const Input = ({ className, ...p }: InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={cx(field, 'h-11 md:h-10', className)} />;
export const Textarea = ({ className, ...p }: TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea {...p} className={cx(field, className)} />;
export const Select = ({ className, ...p }: SelectHTMLAttributes<HTMLSelectElement>) => <select {...p} className={cx(field, 'h-11 md:h-10 pr-8', className)} />;

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="grid w-full gap-1.5">
      <span className="text-[13px] font-medium text-ink">{label}</span>
      {children}
      {hint && <span className="text-xs text-muted">{hint}</span>}
    </label>
  );
}

export function Avatar({ name, color, size = 32, ai, thinking }: { name: string; color?: string; size?: number; ai?: boolean; thinking?: boolean }) {
  if (ai) return (
    <span className={cx('inline-flex shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-[#0f2b66] to-[#081736] ring-1 ring-white/15 shadow-xs', thinking && 'dc-breathe')}
      style={{ width: size, height: size }}>
      <img src="/derinmavi-emblem.png" alt="" className="shrink-0 object-contain" style={{ width: size * 0.68, height: size * 0.68 }} />
    </span>
  );
  return (
    <span className="inline-flex shrink-0 items-center justify-center rounded-lg font-semibold text-white" title={name}
      style={{ width: size, height: size, background: color || '#64748b', fontSize: size * 0.38 }}>
      {initials(name)}
    </span>
  );
}

export function Badge({ tone = 'neutral', children, className }: { tone?: 'neutral' | 'brand' | 'ok' | 'warn' | 'danger'; children: ReactNode; className?: string }) {
  const t = { neutral: 'bg-surface-2 text-muted', brand: 'bg-brand-soft text-brand', ok: 'bg-ok-soft text-ok', warn: 'bg-warn-soft text-warn', danger: 'bg-danger-soft text-danger' }[tone];
  return <span className={cx('inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11.5px] font-medium', t, className)}>{children}</span>;
}

export const Spinner = ({ className }: { className?: string }) => <Loader2 className={cx('size-5 animate-spin text-muted', className)} />;

export const Skeleton = ({ className }: { className?: string }) => <div aria-hidden="true" className={cx('dc-shimmer rounded-lg bg-surface-2', className)} />;

export function SkeletonLines({ lines = 3, className }: { lines?: number; className?: string }) {
  const widths = ['w-full', 'w-11/12', 'w-4/5', 'w-3/4', 'w-2/3'];
  return (
    <div aria-hidden="true" className={cx('space-y-2', className)}>
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} className={cx('h-3.5', i === lines - 1 ? 'w-3/5' : widths[i % widths.length])} />
      ))}
    </div>
  );
}

export function SkeletonCard({ className }: { className?: string }) {
  return (
    <div aria-hidden="true" className={cx('rounded-xl border border-line bg-surface p-5 shadow-card', className)}>
      <div className="flex items-center gap-3">
        <Skeleton className="size-9 shrink-0 rounded-lg" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-3.5 w-1/3" />
          <Skeleton className="h-3 w-1/2" />
        </div>
      </div>
      <SkeletonLines lines={2} className="mt-4" />
    </div>
  );
}

export function EmptyState({ icon, title, children, action }: { icon?: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mx-auto flex max-w-sm flex-col items-center px-6 py-16 text-center">
      {icon && <div className="mb-4 flex size-12 items-center justify-center rounded-2xl bg-brand-soft text-brand">{icon}</div>}
      <h3 className="text-base font-semibold text-ink">{title}</h3>
      {children && <div className="mt-1.5 text-sm text-muted">{children}</div>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Card({ title, description, children, actions, className }: { title?: ReactNode; description?: ReactNode; children?: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <section className={cx('rounded-xl border border-line bg-surface shadow-card', className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-3.5">
          <div className="min-w-0">
            <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-ink">{title}</h2>
            {description && <p className="mt-0.5 text-[13px] text-muted">{description}</p>}
          </div>
          {actions}
        </header>
      )}
      <div className="px-5 py-4">{children}</div>
    </section>
  );
}

const FOCUSABLE_SELECTOR = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
const modalStack: HTMLElement[] = [];

/** Üst üste açılan diyalog/çekmece katmanları için yığın tabanlı odak tuzağı */
export function useFocusTrap(containerRef: RefObject<HTMLElement | null>, open: boolean, onClose: () => void) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const container = containerRef.current;
    if (!container) return;

    const previousFocus = document.activeElement as HTMLElement | null;
    modalStack.push(container);
    const getFocusables = () => Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));

    // Alt bileşenlerin kendi autofocus/requestAnimationFrame odağını ezmemek için bir kare bekleyip kontrol et
    const raf = requestAnimationFrame(() => {
      if (modalStack[modalStack.length - 1] !== container) return;
      if (container.contains(document.activeElement)) return;
      const focusables = getFocusables();
      if (focusables.length > 0) focusables[0].focus();
      else container.focus();
    });

    const k = (e: KeyboardEvent) => {
      if (modalStack[modalStack.length - 1] !== container) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (e.key !== 'Tab') return;
      const focusables = getFocusables();
      if (focusables.length === 0) {
        e.preventDefault();
        container.focus();
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement as HTMLElement | null;
      if (e.shiftKey) {
        if (!active || !container.contains(active) || active === first) {
          e.preventDefault();
          last.focus();
        }
      } else if (!active || !container.contains(active) || active === last) {
        e.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', k);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', k);
      const idx = modalStack.lastIndexOf(container);
      if (idx !== -1) modalStack.splice(idx, 1);
      if (previousFocus && previousFocus.isConnected) {
        previousFocus.focus();
      }
    };
  }, [containerRef, open]);
}

export function Modal({ open, onClose, title, children, footer, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useFocusTrap(dialogRef, open, onClose);

  if (!open) return null;
  return createPortal(
    <div className="dc-backdrop fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-0 backdrop-blur-[2px] sm:items-center sm:p-4" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}
        className={cx('dc-pop max-h-[90vh] w-full overflow-hidden rounded-t-2xl border border-line bg-surface shadow-float outline-none sm:rounded-2xl', wide ? 'sm:max-w-2xl' : 'sm:max-w-md')}>
        <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
          <h2 id={titleId} className="text-[16px] font-semibold tracking-[-0.01em]">{title}</h2>
          <IconButton type="button" label="Kapat" onClick={onClose}><X className="size-4" /></IconButton>
        </div>
        <div className="scroll-thin max-h-[65vh] overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-line bg-surface-2/50 px-5 py-3">{footer}</div>}
      </div>
    </div>, document.body);
}

/** İki adımlı onay: ilk tık "Emin misin?" der, ikincisi çalıştırır */
export function ConfirmButton({ onConfirm, children, confirmText = 'Emin misin?', className, ...p }: Omit<Parameters<typeof Button>[0], 'onClick'> & { onConfirm: () => void | Promise<void>; confirmText?: string }) {
  const [armed, setArmed] = useState(false);
  const t = useRef<number>(0);
  useEffect(() => () => window.clearTimeout(t.current), []);
  return (
    <Button {...p} variant={armed ? 'danger' : p.variant ?? 'secondary'} aria-live="polite"
      className={cx(armed && 'relative overflow-hidden', className)}
      onClick={async () => {
        window.clearTimeout(t.current);
        if (!armed) { setArmed(true); t.current = window.setTimeout(() => setArmed(false), 3000); return; }
        setArmed(false); await onConfirm();
      }}>
      {armed ? confirmText : children}
      {armed && <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-0.5 bg-white/60 dc-countdown" />}
    </Button>
  );
}

// ---------- Bildirimler (toast)
type Toast = { id: number; tone: 'ok' | 'error' | 'info'; text: string };
const ToastCtx = createContext<(text: string, tone?: Toast['tone']) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const timers = useRef(new Map<number, number>());

  const dismiss = useCallback((id: number) => {
    const timer = timers.current.get(id);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      timers.current.delete(id);
    }
    setItems(x => x.filter(i => i.id !== id));
  }, []);

  useEffect(() => {
    const map = timers.current;
    return () => {
      map.forEach(timer => window.clearTimeout(timer));
      map.clear();
    };
  }, []);

  const push = useCallback((text: string, tone: Toast['tone'] = 'ok') => {
    const id = Date.now() + Math.random();
    setItems(x => {
      const overflow = x.length - 3;
      if (overflow > 0) {
        x.slice(0, overflow).forEach(old => {
          const oldTimer = timers.current.get(old.id);
          if (oldTimer !== undefined) {
            window.clearTimeout(oldTimer);
            timers.current.delete(old.id);
          }
        });
      }
      return [...x.slice(-3), { id, tone, text }];
    });
    const timer = window.setTimeout(() => {
      timers.current.delete(id);
      setItems(x => x.filter(i => i.id !== id));
    }, tone === 'error' ? 6000 : 3500);
    timers.current.set(id, timer);
  }, []);

  const alertItems = items.filter(t => t.tone === 'error');
  const politeItems = items.filter(t => t.tone !== 'error');
  const renderToast = (t: Toast) => (
    <div key={t.id} className="dc-toast-in pointer-events-auto flex items-start gap-2.5 rounded-xl border border-line bg-surface px-3.5 py-3 text-sm shadow-float">
      {t.tone === 'ok' ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-ok" /> : t.tone === 'error' ? <AlertCircle className="mt-0.5 size-4 shrink-0 text-danger" /> : <Info className="mt-0.5 size-4 shrink-0 text-brand" />}
      <span className="flex-1 text-ink">{t.text}</span>
      <button type="button" onClick={() => dismiss(t.id)} aria-label="Bildirimi kapat"
        className="-mr-1 -mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-md text-muted transition-colors hover:bg-surface-2 hover:text-ink">
        <X className="size-3.5" />
      </button>
    </div>
  );

  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed bottom-20 left-1/2 z-[60] flex w-[min(92vw,380px)] -translate-x-1/2 flex-col gap-2 sm:bottom-4 sm:left-auto sm:right-4 sm:translate-x-0">
        <div role="status" aria-live="polite" className="flex flex-col gap-2">
          {politeItems.map(renderToast)}
        </div>
        <div role="alert" aria-live="assertive" className="flex flex-col gap-2">
          {alertItems.map(renderToast)}
        </div>
      </div>
    </ToastCtx.Provider>
  );
}

/** Basit açılır menü */
export function Menu({ trigger, children, align = 'right', placement = 'auto' }: { trigger: (toggle: () => void, isOpen: boolean) => ReactNode; children: (close: () => void) => ReactNode; align?: 'left' | 'right'; placement?: 'auto' | 'down' | 'up' }) {
  const [open, setOpen] = useState(false);
  const [dir, setDir] = useState<'down' | 'up'>(placement === 'up' ? 'up' : 'down');
  const ref = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const triggerElRef = useRef<HTMLElement | null>(null);

  const closeMenu = useCallback((restoreFocus = false) => {
    setOpen(false);
    if (restoreFocus && triggerElRef.current?.isConnected) {
      triggerElRef.current.focus();
    }
  }, []);

  const toggle = useCallback(() => {
    setOpen(o => {
      if (!o) {
        const active = document.activeElement as HTMLElement | null;
        triggerElRef.current = active && ref.current?.contains(active)
          ? active
          : (ref.current?.querySelector<HTMLElement>('button, [href], [tabindex]:not([tabindex="-1"])') ?? null);
      }
      return !o;
    });
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    if (placement !== 'auto') { setDir(placement); return; }
    const rect = ref.current?.getBoundingClientRect();
    if (!rect) return;
    setDir(window.innerHeight - rect.bottom < 220 ? 'up' : 'down');
  }, [open, placement]);

  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const focusIn = (e: FocusEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeMenu(true);
        return;
      }
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
      const items = Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled), [role="menuitemradio"]:not(:disabled)') ?? []);
      if (items.length === 0) return;
      e.preventDefault();
      const idx = items.indexOf(document.activeElement as HTMLButtonElement);
      if (e.key === 'Home') items[0].focus();
      else if (e.key === 'End') items[items.length - 1].focus();
      else if (e.key === 'ArrowDown') items[idx === -1 ? 0 : (idx + 1) % items.length].focus();
      else items[idx <= 0 ? items.length - 1 : idx - 1].focus();
    };
    document.addEventListener('mousedown', h);
    document.addEventListener('focusin', focusIn);
    document.addEventListener('keydown', k);
    return () => {
      document.removeEventListener('mousedown', h);
      document.removeEventListener('focusin', focusIn);
      document.removeEventListener('keydown', k);
    };
  }, [open, closeMenu]);

  return (
    <div ref={ref} className="relative">
      {trigger(toggle, open)}
      {open && (
        <div ref={menuRef} role="menu"
          className={cx('dc-pop scroll-thin absolute z-40 max-h-72 min-w-48 overflow-y-auto rounded-xl border border-line bg-surface py-1 shadow-float',
            dir === 'up' ? 'bottom-full mb-1.5' : 'top-full mt-1.5',
            align === 'right' ? 'right-0' : 'left-0')}>
          {children(() => closeMenu(true))}
        </div>
      )}
    </div>
  );
}

export const MenuItem = ({ onClick, children, danger, active }: { onClick: () => void; children: ReactNode; danger?: boolean; active?: boolean }) => (
  <button
    type="button"
    role={active !== undefined ? 'menuitemradio' : 'menuitem'}
    aria-checked={active !== undefined ? active : undefined}
    onClick={onClick}
    className={cx('flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm transition-colors hover:bg-surface-2 focus-visible:bg-surface-2',
      danger ? 'text-danger' : active ? 'font-medium text-brand' : 'text-ink')}>
    {children}
    {active && <Check className="ml-auto size-4 shrink-0 text-brand" />}
  </button>
);
