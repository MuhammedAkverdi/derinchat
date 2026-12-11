// AI hesabı ekleme: anahtar varsa köprünün açık anahtarıyla tarayıcıda şifrelenir, sonra kaydedilir.
import { accountInfo, encryptSecret, isValidOpenCodeModel, isValidVertexModel, type AccountKind } from '@derinchat/core';
import { supabase } from './supabase';
import type { Bridge } from './types';

export async function latestBridgeKey(teamId: string): Promise<JsonWebKey | null> {
  const { data } = await supabase.from('bridges').select('id, public_key, last_seen, created_at').eq('team_id', teamId)
    .not('public_key', 'is', null).order('last_seen', { ascending: false, nullsFirst: false }).limit(1);
  return (data?.[0] as Bridge | undefined)?.public_key ?? null;
}

export async function addAccount(teamId: string, input: { kind: AccountKind; label?: string; model?: string; base_url?: string; secret?: string }) {
  const info = accountInfo(input.kind);
  const model = (input.model?.trim() || info.defaultModel).trim();
  if (input.kind === 'opencode' && !isValidOpenCodeModel(model)) {
    throw new Error('Geçersiz OpenCode model kimliği (örn: google/gemini-2.5-pro).');
  }
  if (input.kind === 'vertex' && !isValidVertexModel(model)) {
    throw new Error('Geçersiz Vertex AI model adı (örn: gemini-3.8-flash).');
  }
  let secret_enc: string | null = null; let key_hint: string | null = null;
  if (info.connect !== 'cloud' && input.secret?.trim()) {
    const pub = await latestBridgeKey(teamId);
    if (!pub) throw new Error('Önce AI köprüsünü kurup bir kez çalıştır; anahtar köprünün şifreleme anahtarıyla saklanır.');
    secret_enc = await encryptSecret(pub, input.secret.trim());
    key_hint = `…${input.secret.trim().slice(-4)}`;
  }
  const [{ count }, { count: vertexMainCount }] = await Promise.all([
    supabase.from('ai_accounts').select('id', { count: 'exact', head: true }).eq('team_id', teamId),
    supabase.from('ai_accounts').select('id', { count: 'exact', head: true }).eq('team_id', teamId).eq('kind', 'vertex').eq('is_main', true),
  ]);
  const { data: { user } } = await supabase.auth.getUser();
  const { data: inserted, error } = await supabase.from('ai_accounts').insert({
    team_id: teamId, kind: input.kind, label: input.label?.trim() || info.label,
    model, base_url: input.base_url?.trim() || info.baseUrl || null,
    secret_enc, key_hint, is_main: (count ?? 0) === 0, created_by: user?.id,
  }).select('id, is_main').single();
  if (error) throw error;
  if (input.kind === 'vertex' && (!inserted.is_main && (vertexMainCount ?? 0) === 0)) {
    const { error: mainErr } = await supabase.rpc('set_main_account', { acc: inserted.id });
    if (mainErr) throw mainErr;
  }
}
