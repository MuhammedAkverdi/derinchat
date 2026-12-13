// Web, mobil ve köprünün paylaştığı tipler

export type AccountKind = 'vertex' | 'codex' | 'opencode' | 'anthropic' | 'openai' | 'gemini' | 'openrouter' | 'ollama' | 'demo';
export type MemoryKind = 'core' | 'person' | 'fact' | 'preference' | 'decision' | 'project' | 'summary';

export interface TodoSuggestion { text: string; quote: string | null }
export interface MemoryOp {
  op: 'add' | 'update' | 'forget';
  kind?: MemoryKind;
  title: string;
  body?: string;
  tags?: string[];
  links?: string[];
  aliases?: string[];
  review_at?: string | null;
}

/** Modelden beklenen cevap (her sağlayıcıda aynı sözleşme) */
export interface AiResult {
  reply: string;
  todos: TodoSuggestion[];
  memory: MemoryOp[];
  title: string | null;
}

export interface NoteLite {
  kind: MemoryKind;
  title: string;
  body: string;
  links?: string[];
  aliases?: string[];
  review_at?: string | null;
}

/** bridge_claim_job RPC'sinin döndürdüğü paket */
export interface ClaimedJob {
  job: { id: string; kind: 'ai_chat' | 'team_mention'; attempt: number };
  user: { id: string; name: string };
  team: { id: string; name: string; members: string[] | null; captain?: string | null; units?: { name: string; captains?: string[]; members: string[] }[] | null };
  message: string;
  context: {
    history?: { role: 'user' | 'assistant'; content: string }[];
    conversation_title?: string;
    summary?: string | null;
    user_message_count?: number;
    channel?: string;
    recent?: { who: string; content: string }[];
  };
  open_todos: string[];
  core_notes: NoteLite[];
  related_notes: NoteLite[];
}

export interface ChatTurn { role: 'user' | 'assistant'; content: string }
export interface PromptPack { system: string; messages: ChatTurn[] }
