-- OpenCode (Gemini – Google AI Ultra) hesap türünü ai_accounts.kind kısıtına ekle
alter table public.ai_accounts drop constraint if exists ai_accounts_kind_check;
alter table public.ai_accounts add constraint ai_accounts_kind_check
  check (kind in ('codex', 'opencode', 'anthropic', 'openai', 'gemini', 'openrouter', 'ollama', 'demo'));
