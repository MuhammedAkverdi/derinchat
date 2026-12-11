import type { AccountKind } from '@derinchat/core';

export interface Account {
  id: string;
  kind: AccountKind;
  label: string;
  model: string;
  base_url: string | null;
  secret_enc: string | null;
  is_main: boolean;
  is_fallback: boolean;
}

export type ChainResult =
  | { ok: true; accounts: Account[] }
  | { ok: false; error: string };

export const CLOUD_NO_FALLBACK_ERROR = 'Bulut AI çalışmadı ve yedek hesap yok';

const DEMO_ACCOUNT: Account = {
  id: 'demo',
  kind: 'demo',
  label: 'Deneme modu',
  model: '',
  base_url: null,
  secret_enc: null,
  is_main: true,
  is_fallback: false,
};

export function chain(accounts: Account[]): ChainResult {
  const main = accounts.find((a) => a.is_main);
  const fallbacks = accounts.filter((a) => a.is_fallback && !a.is_main);
  const list = [main, ...fallbacks].filter(
    (a): a is Account => a !== undefined && a.kind !== 'vertex',
  );
  if (list.length) return { ok: true, accounts: list };
  if (main?.kind === 'vertex') return { ok: false, error: CLOUD_NO_FALLBACK_ERROR };
  return { ok: true, accounts: [DEMO_ACCOUNT] };
}
