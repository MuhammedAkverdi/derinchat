// Supabase bağlantı ayarı. Adres ve anahtar kodda durmaz; her kurulum kendi .env dosyasından verir (KURULUM.md).
// Ayar yoksa başka birinin sistemine bağlanmak yerine açık bir hata verilir.

export interface SupabaseConfig {
  url: string;
  key: string;
}

/** Adresi ve yayımlanabilir anahtarı doğrular. `where`: hatada gösterilecek ayar dosyası ve değişken adları. */
export function supabaseConfig(url: string | undefined, key: string | undefined, where: string): SupabaseConfig {
  const u = (url ?? '').trim().replace(/\/+$/, '');
  const k = (key ?? '').trim();
  if (!u || !k) throw new Error(`Supabase ayarı eksik: ${where}. Kurulum adımları: KURULUM.md`);
  if (!/^https?:\/\/[^\s/<>]+$/.test(u)) throw new Error(`Supabase adresi geçersiz: ${where}. Örnek: https://proje-kimligin.supabase.co`);
  if (/[\s<>]/.test(k)) throw new Error(`Supabase anahtarı geçersiz: ${where}.`);
  // Bu değer tarayıcıya ve telefona gider; gizli anahtar asla burada olmamalı
  if (k.startsWith('sb_secret_')) throw new Error(`Gizli anahtar (sb_secret_) kullanılamaz: ${where}. Yayımlanabilir anahtarı (sb_publishable_) yaz.`);
  return { url: u, key: k };
}
