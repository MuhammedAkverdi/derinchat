// Güvenli, küçük markdown: paragraf, liste, kod, kalın, italik, bağlantı, @etiket. HTML üretmez, React öğesi üretir.
import { Fragment, type ReactNode } from 'react';

const INLINE = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*\s][^*]*\*|https?:\/\/[^\s<>()]+[^\s<>().,!?;:'"]|(?:^|(?<=\s))@[\p{L}\p{N}_-]+)/gu;

function inline(text: string, keyBase: string): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0; let i = 0;
  for (const m of text.matchAll(INLINE)) {
    const s = m[0]; const at = m.index!;
    if (at > last) out.push(text.slice(last, at));
    const k = `${keyBase}-${i++}`;
    if (s.startsWith('`')) out.push(<code key={k}>{s.slice(1, -1)}</code>);
    else if (s.startsWith('**')) out.push(<strong key={k}>{s.slice(2, -2)}</strong>);
    else if (s.startsWith('*')) out.push(<em key={k}>{s.slice(1, -1)}</em>);
    else if (s.startsWith('http')) out.push(<a key={k} href={s} target="_blank" rel="noreferrer noopener">{s}</a>);
    else if (s.startsWith('@')) out.push(<span key={k} className="rounded bg-brand-soft px-1 font-medium text-brand">{s}</span>);
    last = at + s.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export function Markdown({ text }: { text: string }) {
  const blocks: ReactNode[] = [];
  const parts = text.split(/```[a-zA-Z]*\n?([\s\S]*?)```/g);
  parts.forEach((part, pi) => {
    if (pi % 2 === 1) { blocks.push(<pre key={`c${pi}`}><code>{part.replace(/\n$/, '')}</code></pre>); return; }
    const lines = part.split('\n');
    let para: string[] = []; let list: { ordered: boolean; items: string[] } | null = null;
    const flushPara = () => { if (para.length) { const k = `p${pi}-${blocks.length}`; blocks.push(<p key={k}>{para.map((l, i) => <Fragment key={i}>{i > 0 && <br />}{inline(l, `${k}-${i}`)}</Fragment>)}</p>); para = []; } };
    const flushList = () => {
      if (!list) return; const k = `l${pi}-${blocks.length}`; const L = list.ordered ? 'ol' : 'ul';
      blocks.push(<L key={k}>{list.items.map((it, i) => <li key={i}>{inline(it, `${k}-${i}`)}</li>)}</L>); list = null;
    };
    for (const raw of lines) {
      const line = raw.trimEnd();
      const ul = line.match(/^\s*[-*•]\s+(.*)$/); const ol = line.match(/^\s*\d+[.)]\s+(.*)$/);
      if (ul || ol) {
        flushPara();
        const ordered = !!ol; const item = (ul ?? ol)![1];
        if (!list || list.ordered !== ordered) { flushList(); list = { ordered, items: [] }; }
        list.items.push(item);
      } else if (!line.trim()) { flushPara(); flushList(); }
      else { flushList(); para.push(line.replace(/^#{1,6}\s+/, '')); }
    }
    flushPara(); flushList();
  });
  return <div className="md">{blocks}</div>;
}
