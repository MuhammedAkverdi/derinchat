// API anahtarlarını tarayıcıda köprünün açık anahtarıyla şifreler; yalnızca köprü çözebilir.
// RSA-OAEP (3072 bit, SHA-256): en fazla ~318 bayt düz metin, API anahtarları için yeterli.
// Hem tarayıcıda hem Node'da (globalThis.crypto.subtle) çalışır.

const ALG = { name: 'RSA-OAEP', hash: 'SHA-256' } as const;

const b64 = (buf: ArrayBuffer) => {
  let s = ''; const bytes = new Uint8Array(buf);
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
};
const unb64 = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0));

export async function generateBridgeKeys(): Promise<{ publicJwk: JsonWebKey; privateJwk: JsonWebKey }> {
  const pair = await crypto.subtle.generateKey(
    { ...ALG, modulusLength: 3072, publicExponent: new Uint8Array([1, 0, 1]) }, true, ['encrypt', 'decrypt']);
  return {
    publicJwk: await crypto.subtle.exportKey('jwk', pair.publicKey),
    privateJwk: await crypto.subtle.exportKey('jwk', pair.privateKey),
  };
}

export async function encryptSecret(publicJwk: JsonWebKey, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey('jwk', publicJwk, ALG, false, ['encrypt']);
  return 'v1:' + b64(await crypto.subtle.encrypt(ALG, key, new TextEncoder().encode(secret)));
}

export async function decryptSecret(privateJwk: JsonWebKey, packed: string): Promise<string> {
  if (!packed.startsWith('v1:')) throw new Error('Bilinmeyen şifre biçimi');
  const key = await crypto.subtle.importKey('jwk', privateJwk, ALG, false, ['decrypt']);
  return new TextDecoder().decode(await crypto.subtle.decrypt(ALG, key, unb64(packed.slice(3))));
}
