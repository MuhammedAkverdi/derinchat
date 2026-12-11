// Güvenli, küçük markdown: kod bloğu, başlık, alıntı, ayraç, paragraf, liste, kalın, italik, bağlantı, @etiket. HTML üretmez, React öğesi üretir.
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { Check, Copy } from 'lucide-react';
import { cx } from '../lib/format';
import { parseMarkdownBlocks } from '../lib/markdown';

const INLINE = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*\s][^*]*\*|https?:\/\/[^\s<>()]+[^\s<>().,!?;:'"]|(?:^|(?<=\s))@[\p{L}\p{N}_-]+)/gu;

function inline(text: string, keyBase: string): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  let i = 0;
  for (const m of text.matchAll(INLINE)) {
    const s = m[0];
    const at = m.index!;
    if (at > last) out.push(text.slice(last, at));
    const k = `${keyBase}-${i++}`;
    if (s.startsWith('`')) out.push(<code key={k}>{s.slice(1, -1)}</code>);
    else if (s.startsWith('**')) out.push(<strong key={k}>{s.slice(2, -2)}</strong>);
    else if (s.startsWith('*')) out.push(<em key={k}>{s.slice(1, -1)}</em>);
    else if (s.startsWith('http://') || s.startsWith('https://')) {
      out.push(<a key={k} href={s} target="_blank" rel="noreferrer noopener">{s}</a>);
    } else if (s.startsWith('@')) {
      out.push(<span key={k} className="rounded bg-brand-soft px-1 font-medium text-brand">{s}</span>);
    }
    last = at + s.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

function renderLines(lines: string[], keyBase: string): ReactNode {
  return (
    <p>
      {lines.map((l, i) => (
        <Fragment key={i}>
          {i > 0 && <br />}
          {inline(l, `${keyBase}-${i}`)}
        </Fragment>
      ))}
    </p>
  );
}

function CodeBlock({ lang, content }: { lang: string; content: string }) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (timerRef.current !== null) clearTimeout(timerRef.current);
    };
  }, []);

  const copy = async () => {
    try {
      if (!navigator.clipboard?.writeText) return;
      await navigator.clipboard.writeText(content);
      if (!mountedRef.current) return;
      setCopied(true);
      if (timerRef.current !== null) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        setCopied(false);
        timerRef.current = null;
      }, 2000);
    } catch {}
  };

  return (
    <div className="my-2.5 overflow-hidden rounded-xl border border-line bg-surface-2/80">
      <div className="flex items-center justify-between border-b border-line/70 px-3 py-1.5">
        <span className="font-mono text-[11px] uppercase tracking-wider text-muted">{lang || 'kod'}</span>
        <button
          type="button"
          onClick={copy}
          className="inline-flex items-center gap-1 min-h-11 sm:min-h-7 px-2 rounded-md text-[12px] text-muted hover:bg-surface hover:text-ink transition-colors"
        >
          {copied ? <Check className="size-3.5 text-ok" /> : <Copy className="size-3.5" />}
          <span>{copied ? 'Kopyalandı' : 'Kopyala'}</span>
        </button>
      </div>
      <pre className="scroll-thin m-0 overflow-x-auto border-0 bg-transparent px-3.5 py-3 text-[13px] leading-relaxed">
        <code className="bg-transparent p-0 font-mono text-ink">{content}</code>
      </pre>
    </div>
  );
}

export function Markdown({ text }: { text: string }) {
  const blocks = parseMarkdownBlocks(text);

  return (
    <div className="md">
      {blocks.map((b, idx) => {
        const k = `b-${idx}`;
        switch (b.type) {
          case 'code':
            return <CodeBlock key={k} lang={b.lang} content={b.content} />;
          case 'heading':
            return (
              <p
                key={k}
                className={cx('md-h', b.level === 1 ? 'text-[16px]' : b.level === 2 ? 'text-[15px]' : 'text-[14.5px]')}
              >
                {inline(b.text, k)}
              </p>
            );
          case 'blockquote':
            return (
              <blockquote key={k} className="my-2 border-l-2 border-brand/50 pl-3 text-muted">
                {renderLines(b.lines, k)}
              </blockquote>
            );
          case 'hr':
            return <hr key={k} className="my-3 border-line" />;
          case 'list': {
            const Tag = b.ordered ? 'ol' : 'ul';
            return (
              <Tag key={k}>
                {b.items.map((item, i) => (
                  <li key={i}>{inline(item, `${k}-${i}`)}</li>
                ))}
              </Tag>
            );
          }
          case 'paragraph':
            return <Fragment key={k}>{renderLines(b.lines, k)}</Fragment>;
        }
      })}
    </div>
  );
}
