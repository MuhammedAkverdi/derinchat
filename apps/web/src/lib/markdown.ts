// Saf TypeScript markdown blok ayrıştırıcısı (React/DOM bağımlılığı yok)

export type MarkdownBlock =
  | { type: 'code'; lang: string; content: string }
  | { type: 'heading'; level: 1 | 2 | 3; text: string }
  | { type: 'blockquote'; lines: string[] }
  | { type: 'hr' }
  | { type: 'list'; ordered: boolean; items: string[] }
  | { type: 'paragraph'; lines: string[] };

const SINGLE_LINE_FENCE = /^[ \t]*```(.+?)```[ \t]*$/;
const OPEN_FENCE = /^[ \t]*```([a-zA-Z0-9_+#.-]*)[ \t]*$/;
const CLOSE_FENCE = /^[ \t]*```[ \t]*$/;

export function parseMarkdownBlocks(text: string): MarkdownBlock[] {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const blocks: MarkdownBlock[] = [];
  let current: Extract<MarkdownBlock, { type: 'paragraph' | 'list' | 'blockquote' }> | null = null;

  const flush = () => {
    if (!current) return;
    blocks.push(current);
    current = null;
  };

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i]!;

    const singleFence = raw.match(SINGLE_LINE_FENCE);
    if (singleFence) {
      flush();
      blocks.push({
        type: 'code',
        lang: '',
        content: singleFence[1]!.trim().replace(/\n$/, ''),
      });
      continue;
    }

    const openFence = raw.match(OPEN_FENCE);
    if (openFence) {
      let closeIdx = -1;
      for (let j = i + 1; j < lines.length; j++) {
        if (CLOSE_FENCE.test(lines[j]!)) {
          closeIdx = j;
          break;
        }
      }
      if (closeIdx !== -1) {
        flush();
        blocks.push({
          type: 'code',
          lang: openFence[1] ?? '',
          content: lines.slice(i + 1, closeIdx).join('\n').replace(/\n$/, ''),
        });
        i = closeIdx;
        continue;
      }
      // Kapanmamış fence: çökmeden düz metin/paragraf olarak işle
    }

    const line = raw.trimEnd();
    if (!line.trim()) {
      flush();
      continue;
    }

    const heading = line.match(/^(#{1,6})\s+(.+)$/);
    if (heading) {
      flush();
      const level = Math.min(heading[1]!.length, 3) as 1 | 2 | 3;
      blocks.push({ type: 'heading', level, text: heading[2]! });
      continue;
    }

    if (/^(?:---|___|\*\*\*)\s*$/.test(line)) {
      flush();
      blocks.push({ type: 'hr' });
      continue;
    }

    const bq = line.match(/^>\s?(.*)$/);
    if (bq) {
      if (current?.type !== 'blockquote') {
        flush();
        current = { type: 'blockquote', lines: [] };
      }
      current.lines.push(bq[1]!);
      continue;
    }

    const ul = line.match(/^\s*[-*•]\s+(.*)$/);
    const ol = ul ? null : line.match(/^\s*\d+[.)]\s+(.*)$/);
    if (ul || ol) {
      const ordered = !!ol;
      const item = (ul ?? ol)![1]!;
      if (current?.type !== 'list' || current.ordered !== ordered) {
        flush();
        current = { type: 'list', ordered, items: [] };
      }
      current.items.push(item);
      continue;
    }

    if (current?.type !== 'paragraph') {
      flush();
      current = { type: 'paragraph', lines: [] };
    }
    current.lines.push(line);
  }

  flush();
  return blocks;
}
