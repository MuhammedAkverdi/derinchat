# DerinChat

Takım sohbeti + DerinAI: mesajlardan todo çıkarır, takımın hafızasını tutar. Web, mobil ve Supabase arka ucu tek depoda (npm workspaces).
Arayüz, hata metinleri ve belgeler **Türkçe**dir. Sıfırdan kurulum: `KURULUM.md`.

## Yapı

- `apps/web` — React 19, Vite, Tailwind v4. Supabase ayarı `src/lib/config.ts`.
- `apps/mobile` — Expo SDK 58, expo-router (`src/app`). Çalışmadan önce `apps/mobile/AGENTS.md` dosyasını oku. Ayar: `src/lib/config.ts`.
- `packages/core` — ortak kod: AI talimatları (`prompt.ts`), cevap ayrıştırma (`parse.ts`), bağlayıcı türleri (`accounts.ts`), hafıza.
  Hem Node'da hem tarayıcıda hem Deno'da çalışır: `node:` modülü kullanma, içe aktarmaları `.ts` uzantısıyla yaz.
- `supabase/migrations` — şema, RLS ve RPC'ler. `supabase/functions` — `ai-worker` (DerinAI), `push`, `transcribe`, `delete-account`.
- `services/bridge` — bilgisayarda çalışan eski AI köprüsü. Arayüzde şu an yalnızca Vertex açık (`ACTIVE_CONNECTOR_KINDS`).
- `prototype-v1` — arşiv, dokunma.

## Bir mesaj nasıl cevaplanır

Mesaj eklenir → tetikleyici `ai_jobs` satırı açar → `pg_net`, `ai-worker`'ı çağırır → `cloud_claim_job` işi ve bağlamı verir →
`buildPrompt` → Vertex → `parseResult` → `cloud_complete_job` cevabı, todo'ları ve hafızayı yazar.

## Komutlar

```
npm run dev         # web, http://localhost:5173
npm test            # core + bridge
npm run typecheck   # tüm paketler
npm run build       # web
```

Bir işi bitti saymadan önce üçünü de (test, typecheck, build) çalıştır.

## Kurallar

- Uygulanmış bir migration'ı değiştirme; sıradaki numarayla yeni dosya ekle.
- Her yeni tabloda RLS açık olsun. `security definer` fonksiyonlarda `set search_path = ''` kullan; `cloud_*` fonksiyonlarını yalnızca `service_role` çağırabilir.
- Gizli değer koda ya da `VITE_` / `EXPO_PUBLIC_` değişkenlerine yazılmaz. Yeri: Supabase Edge Functions → Secrets ve Vault.
- Supabase adresini koda sabitleme; ayar yoksa uygulama hata verip durmalı (`supabaseConfig`).
- `supabase db push --remote`, `functions deploy`, `vercel deploy --prod` ve `eas update` canlıyı değiştirir. Önce hangi projeye bağlı olduğunu kontrol et ve kullanıcıya sor.
- `supabase config push` çalıştırma; canlı projenin panel ayarlarını ezer.
- `todo_authors`: todo'yu kimin eklediğini yalnızca kaptan ve ekleyen görür. Bu bilgiyi başka yerden sızdırma.
- Claude Pro/Max aboneliğini DerinAI'a bağlama; Anthropic üçüncü taraf uygulamalarda izin vermiyor. API anahtarı gerekir.
