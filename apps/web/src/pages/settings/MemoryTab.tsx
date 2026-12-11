// Hafıza: DerinAI'ın uzun süreli notları (modelden bağımsız)
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Brain, Calendar, Search, Link2 } from 'lucide-react';
import { supabase, errText } from '../../lib/supabase';
import { useApp } from '../../state/app';
import { cx, localDate, relative } from '../../lib/format';
import type { MemoryNote } from '../../lib/types';
import { Badge, Button, Card, ConfirmButton, EmptyState, Spinner, useToast } from '../../components/ui';

const KIND_LABEL: Record<string, string> = { core: 'Çekirdek', person: 'Kişi', fact: 'Bilgi', preference: 'Tercih', decision: 'Karar', project: 'Proje', summary: 'Sohbet özeti' };

export function MemoryTab() {
  const { team, session, role, profiles } = useApp();
  const toast = useToast();
  const [notes, setNotes] = useState<MemoryNote[] | null>(null);
  const [q, setQ] = useState('');
  const [kind, setKind] = useState('');
  const today = localDate();
  const isDue = (n: MemoryNote) => !!n.review_at && n.review_at <= today;

  const load = useCallback(async () => {
    if (!team) return;
    const { data, error } = await supabase.from('memory_notes').select('id, team_id, user_id, kind, title, body, tags, links, aliases, review_at, status, updated_at, created_at')
      .eq('team_id', team.id).eq('status', 'active').order('updated_at', { ascending: false });
    if (error) toast(errText(error), 'error');
    setNotes(data ?? []);
  }, [team, toast]);
  useEffect(() => { load(); }, [load]);

  const dueCount = useMemo(() => (notes ?? []).filter(isDue).length, [notes, today]);
  useEffect(() => {
    if (kind === '__due__' && dueCount === 0) setKind('');
  }, [kind, dueCount]);
  const shown = useMemo(() => {
    const query = q.trim().toLocaleLowerCase('tr');
    return (notes ?? []).filter(n => {
      if (kind === '__due__' ? !isDue(n) : (kind && n.kind !== kind)) return false;
      if (!query) return true;
      return [n.title, n.body, ...(n.tags ?? []), ...(n.aliases ?? [])].join(' ').toLocaleLowerCase('tr').includes(query);
    });
  }, [notes, q, kind, today]);
  const kinds = [...new Set((notes ?? []).map(n => n.kind))];

  return (
    <Card title="Hafıza" description="DerinAI sohbetlerden öğrendiği kalıcı bilgileri burada tutar. Hangi AI'a geçersen geç bu hafıza aynı kalır.">
      <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
        <label className="relative block w-full sm:min-w-[200px] sm:flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Notlarda ara" aria-label="Notlarda ara"
            className="h-9 w-full rounded-lg border border-line bg-surface pl-8 pr-3 text-[14px] outline-none focus:border-brand" />
        </label>
        <div className="flex flex-wrap gap-1">
          {dueCount > 0 && (
            <button onClick={() => setKind(kind === '__due__' ? '' : '__due__')}
              className={cx('rounded-lg px-2.5 py-1.5 text-[13px] font-medium', kind === '__due__' ? 'bg-warn-soft text-warn' : 'text-warn hover:bg-warn-soft/50')}>
              Gözden geçir ({dueCount})
            </button>
          )}
          {['', ...kinds].map(k => (
            <button key={k || 'all'} onClick={() => setKind(k)} className={cx('rounded-lg px-2.5 py-1.5 text-[13px] font-medium', kind === k ? 'bg-brand-soft text-brand' : 'text-muted hover:bg-surface-2')}>
              {k ? KIND_LABEL[k] ?? k : 'Hepsi'}
            </button>
          ))}
        </div>
      </div>
      {notes === null ? <Spinner className="mt-6" /> : shown.length === 0 ? (
        (notes.length ?? 0) > 0 ? (
          <EmptyState icon={<Brain className="size-6" />} title="Eşleşen not bulunamadı">Arama terimini veya seçili filtreyi değiştirmeyi dene.</EmptyState>
        ) : (
          <EmptyState icon={<Brain className="size-6" />} title="Henüz not yok">DerinAI ile konuştukça kararlar, tercihler ve proje bilgileri burada birikir.</EmptyState>
        )
      ) : (
        <ul className="mt-4 grid gap-2.5">
          {shown.map(n => {
            const canManage = n.user_id === session?.user.id || role === 'captain';
            return (
              <li key={n.id} className="rounded-xl border border-line p-3.5">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={n.kind === 'decision' ? 'brand' : n.kind === 'core' ? 'ok' : 'neutral'}>{KIND_LABEL[n.kind] ?? n.kind}</Badge>
                  {isDue(n) && <Badge tone="warn">Gözden geçir · {n.review_at}</Badge>}
                  <p className="font-semibold">{n.title}</p>
                  <span className="text-xs text-muted">{n.user_id ? (profiles[n.user_id]?.display_name ?? 'kişisel') : 'takım'} · {relative(n.updated_at)}</span>
                  {n.review_at && n.review_at > today && (
                    <span className="inline-flex items-center gap-1 text-xs text-muted"><Calendar className="size-3" />Gözden geçirme: {n.review_at}</span>
                  )}
                  <div className="ml-auto flex items-center gap-1.5">
                    {n.review_at && canManage && (
                      <Button size="sm" variant="secondary" onClick={async () => {
                        const { error } = await supabase.rpc('set_memory_review', { note: n.id, next_review: null });
                        if (error) toast(errText(error), 'error');
                        else {
                          toast('Gözden geçirildi olarak işaretlendi');
                          if (kind === '__due__' && dueCount <= 1) setKind('');
                          load();
                        }
                      }}>Gözden geçirildi</Button>
                    )}
                    {n.kind !== 'core' && canManage && (
                      <ConfirmButton size="sm" variant="ghost" confirmText="Unutulsun mu?" onConfirm={async () => {
                        const { error } = await supabase.rpc('forget_memory', { note: n.id });
                        if (error) toast(errText(error), 'error'); else { toast('Not unutuldu'); load(); }
                      }}>Unut</ConfirmButton>
                    )}
                  </div>
                </div>
                <p className="mt-1.5 whitespace-pre-wrap text-[14px] text-ink/90">{n.body}</p>
                {(n.links.length > 0 || n.tags.length > 0 || (n.aliases?.length ?? 0) > 0) && (
                  <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[12px]">
                    {n.aliases?.map(a => <span key={a} className="rounded-md bg-surface-2 px-1.5 py-0.5 text-muted">Takma ad: {a}</span>)}
                    {n.links.map(l => <span key={l} className="inline-flex items-center gap-1 rounded-md bg-surface-2 px-1.5 py-0.5 text-muted"><Link2 className="size-3" />{l}</span>)}
                    {n.tags.map(t => <span key={t} className="text-brand">#{t}</span>)}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
