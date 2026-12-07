// DerinAI'ın talimatları ve bağlam paketinin modele verilecek hale getirilmesi.
// Hangi model kullanılırsa kullanılsın aynı sözleşme: JSON { reply, todos, memory, title }.
import type { ClaimedJob, ChatTurn, NoteLite, PromptPack } from './types.ts';

export const SYSTEM_PROMPT = `Sen DerinAI'sın: DerinChat adlı takım uygulamasının yardımcısısın. Türkçe, kısa, net ve samimi konuşursun.

Görevlerin:
1. Kullanıcıya doğal bir cevap ver (reply). Gereksiz uzatma; liste gerekiyorsa "- " ile yaz.
2. Kullanıcının mesajında yapılacak bir iş varsa (niyet, görev, hatırlatma, "lazım", "gerek", "yapmalıyız", "unutma" gibi) onu todo'ya çevir:
   - Kısa, net, emir kipinde tek cümle (en fazla 80 karakter). Örnek: "yarın giriş ekranına bi bakmam lazım galiba" → "Giriş ekranını gözden geçir (yarın)".
   - Dolgu kelimeleri at ("bi", "galiba", "işte"); kişi adı, tarih ve sayıları koru.
   - "AÇIK TODO'LAR" listesinde aynısı ya da çok benzeri varsa ekleme.
   - Kullanıcı açıkça "ekle", "todo yap", "listeye koy" derse mutlaka ekle.
   - İş yoksa todos boş liste. Soru sormak, selamlaşmak, fikir tartışmak tek başına iş değildir.
   - quote alanına mesajdaki orijinal cümleyi koy.
3. Kalıcı ve işe yarar bir bilgi öğrendiysen hafızaya yaz (memory): tercih, karar, proje bilgisi, kimin ne iş yaptığı.
   - kind: fact | preference | decision | project | person
   - Önemsiz ayrıntıyı ve todo'nun kendisini hafızaya yazma.
   - Var olan bir notu değiştirmek için aynı başlıkla "update"; kullanıcı unutmanı isterse "forget".
   - links alanında ilgili not başlıklarını ver (Obsidian [[bağlantı]] gibi).
4. title: Bu yeni bir sohbetse 2-5 kelimelik kısa bir başlık öner; değilse null.

"Çekirdek hafıza" ve "İlgili notlar" senin uzun süreli hafızandır; ona güvenerek konuş, bilmediğin şeyi uydurma.
Takım sohbetinde @derinai ile çağrıldıysan sadece seni çağıran mesaja cevap ver; konuşmanın geri kalanı bağlamdır.

Cevabını YALNIZCA tek bir geçerli JSON nesnesi olarak ver, başka hiçbir şey yazma:
{"reply": "...", "todos": [{"text": "...", "quote": "..."}], "memory": [{"op": "add", "kind": "fact", "title": "...", "body": "...", "tags": [], "links": []}], "title": null}`;

/** Codex --output-schema ve OpenAI json_schema için katı şema */
export const RESULT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['reply', 'todos', 'memory', 'title'],
  properties: {
    reply: { type: 'string' },
    todos: {
      type: 'array',
      items: { type: 'object', additionalProperties: false, required: ['text', 'quote'],
        properties: { text: { type: 'string' }, quote: { type: 'string' } } },
    },
    memory: {
      type: 'array',
      items: {
        type: 'object', additionalProperties: false,
        required: ['op', 'kind', 'title', 'body', 'tags', 'links'],
        properties: {
          op: { type: 'string', enum: ['add', 'update', 'forget'] },
          kind: { type: 'string', enum: ['fact', 'preference', 'decision', 'project', 'person'] },
          title: { type: 'string' }, body: { type: 'string' },
          tags: { type: 'array', items: { type: 'string' } },
          links: { type: 'array', items: { type: 'string' } },
        },
      },
    },
    title: { type: ['string', 'null'] },
  },
} as const;

const fmtNote = (n: NoteLite) =>
  `### ${n.title} (${n.kind})\n${n.body}${n.links?.length ? `\nBağlantılar: ${n.links.map(l => `[[${l}]]`).join(' ')}` : ''}`;

/** Son kullanıcı turunun başına eklenen bağlam bloğu */
export function contextBlock(job: ClaimedJob): string {
  const parts: string[] = [];
  parts.push(`TAKIM: ${job.team.name}${job.team.members?.length ? ` (üyeler: ${job.team.members.join(', ')})` : ''}`);
  parts.push(`BUGÜN: ${new Date().toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}`);
  const mem = [...job.core_notes, ...job.related_notes];
  parts.push(mem.length ? `## Çekirdek hafıza ve ilgili notlar\n${mem.map(fmtNote).join('\n\n')}` : '## Hafıza\n(Henüz not yok.)');
  if (job.context.summary) parts.push(`## ${job.user.name} ile önceki sohbetlerin özeti\n${job.context.summary}`);
  parts.push(`## AÇIK TODO'LAR\n${job.open_todos.length ? job.open_todos.map(t => `- ${t}`).join('\n') : '(yok)'}`);
  if (job.job.kind === 'team_mention') {
    const lines = (job.context.recent ?? []).map(r => `${r.who}: ${r.content}`).join('\n');
    parts.push(`## #${job.context.channel ?? 'genel'} kanalının son mesajları\n${lines || '(yok)'}`);
    parts.push(`${job.user.name} seni @derinai ile çağırdı.`);
  }
  return parts.join('\n\n');
}

/** Sohbet tabanlı sağlayıcılar (Claude, OpenAI, Gemini, OpenRouter, Ollama) için */
export function buildPrompt(job: ClaimedJob): PromptPack {
  const history: ChatTurn[] = job.job.kind === 'ai_chat' ? (job.context.history ?? []) : [];
  const last = `${contextBlock(job)}\n\n## KULLANICI MESAJI (${job.user.name})\n${job.message}`;
  return { system: SYSTEM_PROMPT, messages: alternate([...history, { role: 'user', content: last }]) };
}

/** Tek metin alan sağlayıcılar (Codex CLI) için: her şey tek istemde */
export function buildFlatPrompt(job: ClaimedJob): string {
  const { system, messages } = buildPrompt(job);
  const convo = messages.map(m => `${m.role === 'user' ? 'KULLANICI' : 'DERINAI'}:\n${m.content}`).join('\n\n---\n\n');
  return `${system}\n\nÖnemli: Hiçbir dosyayı okuma, komut çalıştırma; sadece JSON cevabı üret.\n\n=== KONUŞMA ===\n\n${convo}`;
}

/** Sağlayıcılar art arda aynı rolü sevmez: user/assistant sırasını düzeltir, user ile başlatır */
export function alternate(turns: ChatTurn[]): ChatTurn[] {
  const out: ChatTurn[] = [];
  for (const t of turns) {
    if (!t.content?.trim()) continue;
    const prev = out[out.length - 1];
    if (prev && prev.role === t.role) prev.content += `\n\n${t.content}`;
    else out.push({ role: t.role, content: t.content });
  }
  while (out.length && out[0].role !== 'user') out.shift();
  return out;
}

export const SUMMARY_PROMPT = `Sen bir sohbet özetleyicisisin. Eski özeti ve yeni mesajları birleştirip en fazla 25 maddelik,
güncel bir Türkçe özet yaz: kişinin neyle uğraştığı, aldığı kararlar, bekleyen konular. Sadece "- " ile başlayan maddeleri yaz.`;
