// OpenRouter "hesabınla bağlan" (OAuth PKCE): kullanıcı OpenRouter'da onay verir, uygulama bir anahtar alır.
const b64url = (buf: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export async function startOpenRouterLogin() {
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(48)).buffer);
  const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  sessionStorage.setItem('dc-or-verifier', verifier);
  const cb = `${location.origin}/oauth/openrouter`;
  location.assign(`https://openrouter.ai/auth?callback_url=${encodeURIComponent(cb)}&code_challenge=${challenge}&code_challenge_method=S256`);
}

export async function finishOpenRouterLogin(code: string): Promise<string> {
  const verifier = sessionStorage.getItem('dc-or-verifier');
  if (!verifier) throw new Error('Oturum bilgisi bulunamadı; bağlanmayı yeniden başlat.');
  const r = await fetch('https://openrouter.ai/api/v1/auth/keys', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ code, code_verifier: verifier, code_challenge_method: 'S256' }),
  });
  const d = await r.json().catch(() => ({}));
  sessionStorage.removeItem('dc-or-verifier');
  if (!r.ok || !d.key) throw new Error(d?.error?.message || `OpenRouter anahtar vermedi (${r.status})`);
  return d.key as string;
}
