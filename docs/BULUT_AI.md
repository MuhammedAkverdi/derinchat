# Bulut AI Kurulumu (Supabase Edge Function + Google Cloud Vertex AI)

Bulut AI etkinleştirildiğinde DerinAI 7/24 sunucusuz çalışır; kaptanın bilgisayarı kapalı olsa da mesajlar yanıtlanır. Vertex AI başarısız olursa iş kuyruğa geri bırakılır ve çalışır durumdaki AI köprüsü yedek hesapla devralır.

## 1. Google Cloud servis hesabı
1. Google Cloud projesinde **Vertex AI API** (`aiplatform.googleapis.com`) servisini etkinleştir.
2. **IAM & Admin → Service Accounts** bölümünden yeni bir servis hesabı oluştur (örn. `derinchat-ai-worker`).
3. Sadece **`Vertex AI User`** (`roles/aiplatform.user`) rolünü ver (fazla yetki verme).
4. Servis hesabı için **JSON anahtarı** oluşturup indir. Bu dosyayı repoya asla koyma.

## 2. Migration ve Edge Function
1. `supabase/migrations/0006_cloud_ai.sql`, `supabase/migrations/0008_memory_v2.sql` ve `supabase/migrations/0009_memory_embeddings.sql` migration'larını uygula (`supabase db push`). `pgvector` uzantısı `0009_memory_embeddings.sql` ile otomatik olarak açılır.
2. `ai-worker` fonksiyonunu `--no-verify-jwt` bayrağıyla dağıt (`pg_net` tetikleyicisi Supabase JWT göndermez; fonksiyonun kimlik doğrulaması `x-worker-secret` başlığıyla fail-closed olarak yapılır):
   ```bash
   supabase functions deploy ai-worker --no-verify-jwt
   ```
3. Rastgele güçlü bir sır üret (örn. `openssl rand -hex 32`) ve Edge Function gizli ayarlarını tanımla:
   ```bash
   supabase secrets set \
     AI_WORKER_SECRET="<uretilen-guclu-sir>" \
     VERTEX_PROJECT="<gcp-proje-id>" \
     VERTEX_LOCATION="global" \
     VERTEX_SA_JSON='{"type":"service_account",...}'
   ```
   > `VERTEX_LOCATION` varsayılanı `global`'dır (`global` konumda Google veriyi AB dışında da işleyebilir; yeni Gemini modelleri `global` uç noktasında sunulur).
   > İsteğe bağlı `VERTEX_THINKING_LEVEL` gizli ayarı ile düşünme seviyesi belirlenebilir (`LOW`, `MEDIUM`, `HIGH`; varsayılan `MEDIUM`). Geçersiz değer girilirse uyarı loglanır ve `MEDIUM` kullanılır; `thinkingConfig` desteklemeyen eski modellerde istek otomatik olarak düşünme ayarı olmadan bir kez tekrar denenir.
   > İsteğe bağlı embedding (vektörleme) ayarları:
   > - `VERTEX_EMBED_LOCATION` (varsayılan `us-central1`): **`gemini-embedding-001` modeli `global` uç noktasını desteklemez**, bu nedenle bölgesel bir konum gerekir. `VERTEX_LOCATION` zaten bölgesel bir değerse onu kullanır; `global` ise otomatik olarak `us-central1`'e geçer.
   > - `VERTEX_EMBED_MODEL` (varsayılan `gemini-embedding-001`): Hibrit anlamsal arama için kullanılan embedding modeli.

## 3. Supabase Vault değerleri
Veritabanı tetikleyicisinin (`ai_job_cloud_dispatch`) fonksiyonu çağırabilmesi için Supabase SQL Editor'de Vault'a iki değer ekle:

```sql
select vault.create_secret(
  'https://<proje-ref>.supabase.co/functions/v1/ai-worker',
  'ai_worker_url'
);
select vault.create_secret(
  '<uretilen-guclu-sir>',
  'ai_worker_secret'
);
```

> Bu iki değer tanımlı değilse tetikleyici sessizce hiçbir şey yapmaz; iş kuyrukta kalır ve 60 saniye sonra köprü tarafından alınabilir.

## 4. DerinChat ayarları
1. Web arayüzünde **Ayarlar → AI hesapları → Gemini – Google Cloud Vertex AI (bulut, 7/24)** seçip ekle (API anahtarı istenmez; varsayılan model `gemini-3.8-flash`; Model Garden'daki başka bir Gemini model kimliği de girilebilir).
2. Hesabı **Ana AI yap**.
3. İsteğe bağlı: köprüdeki bir hesabı (örn. ChatGPT / Codex) **Yedek yap**; Vertex AI hata verirse iş otomatik olarak köprüye devredilir.

## 5. Hafıza notlarını vektörleme (`backfill`)
Normal sohbet akışında yeni eklenen veya güncellenen hafıza notları arka planda otomatik olarak vektörlenir. `0009_memory_embeddings.sql` uygulanmadan önce eklenmiş eski notları topluca vektörlemek için `ai-worker` uç noktasına `x-worker-secret` başlığıyla `{"action":"backfill","limit":20}` gövdeli bir `POST` isteği gönderebilirsiniz:

```bash
curl -X POST "https://<proje-ref>.supabase.co/functions/v1/ai-worker" \
  -H "content-type: application/json" \
  -H "x-worker-secret: <uretilen-guclu-sir>" \
  -d '{"action":"backfill","limit":20}'
```

## 6. Maliyet koruması (önerilir)
Google Cloud Console → **Billing → Budgets & alerts** bölümünden aylık bir bütçe sınırı (örn. $20 / %50-%90-%100 e-posta uyarısı) oluşturun. `gemini-3.8-flash` düşük maliyetlidir; beklenmedik kullanım artışlarını erken fark etmek için uyarı önemlidir.
