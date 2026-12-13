import type { AccountKind, MemoryKind } from '@derinchat/core';

export interface Profile { id: string; display_name: string; avatar_color: string }
export interface Team { id: string; name: string; invite_code: string; created_by: string; created_at: string }
export interface Member { team_id: string; user_id: string; role: 'captain' | 'member'; joined_at: string }
export interface Unit { id: string; team_id: string; name: string; created_at: string }
export interface UnitMember { unit_id: string; team_id: string; user_id: string; role: 'unit_captain' | 'member' }
export interface Conversation { id: string; team_id: string; user_id: string; title: string; created_at: string; updated_at: string }
export interface AddedTodo { id: string; text: string }
export interface MsgMeta { provider?: string; added?: AddedTodo[]; error?: boolean; for?: string; for_id?: string; reply_to?: string; job_id?: string }
export interface AiMessage { id: string; conversation_id: string; team_id: string; user_id: string; role: 'user' | 'assistant'; content: string; meta: MsgMeta; created_at: string }
export interface Channel { id: string; team_id: string; name: string; topic: string; created_at: string; unit_id?: string | null }
export interface ChannelMessage { id: string; channel_id: string; team_id: string; user_id: string | null; content: string; meta: MsgMeta; created_at: string }
export interface Todo {
  id: string; team_id: string; text: string; raw_text: string | null; source: 'ai_chat' | 'team_chat' | 'manual';
  source_ref: { conversation_id?: string; channel_id?: string; message_id?: string };
  assignee_id: string | null; due_date: string | null; done: boolean; done_at: string | null; created_at: string;
}
export interface TodoAuthor { todo_id: string; team_id: string; user_id: string }
export interface AiJob { id: string; kind: string; message_id: string; conversation_id: string | null; channel_id: string | null; status: 'queued' | 'running' | 'done' | 'error'; error: string | null; created_at: string }
export interface Bridge { id: string; team_id: string; name: string; public_key: JsonWebKey | null; providers: { kind: string; ok: boolean; detail: string }[]; version: string | null; last_seen: string | null; created_at: string }
export interface AiAccount { id: string; team_id: string; kind: AccountKind; label: string; model: string; base_url: string | null; secret_enc: string | null; key_hint: string | null; is_main: boolean; is_fallback: boolean; last_error: string | null; created_at: string }
export interface MemoryNote { id: string; team_id: string; user_id: string | null; kind: MemoryKind; title: string; body: string; tags: string[]; links: string[]; aliases?: string[]; review_at?: string | null; status: string; updated_at: string; created_at: string }
export interface AiStatus { online: boolean; last_seen: string | null; main: { label: string; kind: AccountKind; model: string } | null }

export type MemoryReviewStatus = 'queued' | 'running' | 'done' | 'error';
export type MemoryReviewAction = 'merge' | 'update' | 'archive' | 'review_clear' | 'add_todo';
export type MemoryReviewItemStatus = 'pending' | 'applied' | 'dismissed';

export interface MemoryReview {
  id: string;
  team_id: string;
  requested_by: string;
  status: MemoryReviewStatus;
  summary: string | null;
  error: string | null;
  provider: string | null;
  note_count: number;
  todo_count: number;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
}

export interface MemoryReviewItem {
  id: string;
  review_id: string;
  team_id: string;
  action: MemoryReviewAction;
  status: MemoryReviewItemStatus;
  reason: string;
  target_note_id: string | null;
  secondary_note_ids: string[];
  proposed_kind: string | null;
  proposed_title: string | null;
  proposed_body: string | null;
  proposed_tags: string[];
  proposed_aliases: string[];
  proposed_review_at: string | null;
  proposed_todo_text: string | null;
  created_at: string;
}
