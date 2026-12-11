# DerinChat Push Edge Function

Expo Push API (`https://exp.host/--/api/v2/push/send`) üzerinden mobil cihazlara anlık bildirim gönderir.

## Ortam Değişkenleri

Supabase Edge Functions otomatik olarak `SUPABASE_URL` ve `SUPABASE_SERVICE_ROLE_KEY` değişkenlerini sağlar.
Webhook doğrulaması için `PUSH_WEBHOOK_SECRET` tanımlanması **zorunludur** (tanımlı değilse fonksiyon `500` döner ve bildirim göndermez; `x-webhook-secret` başlığı eksik veya yanlışsa `401` döner):

```bash
supabase secrets set PUSH_WEBHOOK_SECRET="<rastgele-gizli-anahtar>"
```

Kod içinde hiçbir anahtar tutulmaz; tüm gizli bilgiler `Deno.env` üzerinden okunur.

## Dağıtım (Lider tarafından)

1. Migration'ları uygulayın:
   - `supabase/migrations/0005_push.sql`
   - `supabase/migrations/0007_push_triggers.sql` (Dashboard webhook yerine `pg_net` + Vault tetikleyicileri)
2. Edge Function sırrını tanımlayın (`PUSH_WEBHOOK_SECRET`) ve fonksiyonu `--no-verify-jwt` ile deploy edin:
   ```bash
   supabase secrets set PUSH_WEBHOOK_SECRET="<rastgele-gizli-anahtar>"
   supabase functions deploy push --no-verify-jwt
   ```
3. Supabase Vault'a iki gizli değer ekleyin (`push_webhook_secret`, yukarıdaki `PUSH_WEBHOOK_SECRET` ile birebir aynı olmalıdır):
   ```sql
   select vault.create_secret('https://<PROJECT_REF>.supabase.co/functions/v1/push', 'push_url');
   select vault.create_secret('<rastgele-gizli-anahtar>', 'push_webhook_secret');
   ```
   Bu değerlerden biri eksikse veya `net` şeması yoksa tetikleyici sessizce atlanır ve veritabanı yazma işlemlerini bozmaz.

## Veritabanı Tetikleyicileri (`0007_push_triggers.sql`)

Dashboard → Database Webhooks kurmaya gerek yoktur. `private.on_push_event()` fonksiyonu ilgili olaylarda `net.http_post` ile Edge Function'a `x-webhook-secret` başlığı ve standart webhook yükü (`{type, table, schema, record, old_record}`) gönderir:

| Tetikleyici | Tablo (`public`) | Olaylar | Koşul / Açıklama |
|---|---|---|---|
| `push_ai_reply` | `ai_messages` | `AFTER INSERT` | Yalnızca `role = 'assistant'` olduğunda sohbetin sahibine (`user_id`) bildirim gönderir. |
| `push_todo_assigned_insert`, `push_todo_assigned_update` | `todos` | `AFTER INSERT`, `AFTER UPDATE OF assignee_id` | Tamamlanmamış (`done = false`) todo'ya yeni `assignee_id` atandığında veya değiştiğinde bildirim gönderir. |
| `push_channel_mention` | `channel_messages` | `AFTER INSERT` | Yalnızca `@` içeren mesajlarda etiketlenen takım üyelerine (gönderen hariç) bildirim gönderir. |

## Deep Link Yönlendirmeleri

Fonksiyon bildirim `data.url` alanını `derinchat://` şemasıyla doldurur:
- DerinAI cevabı: `derinchat://sohbet/<conversation_id>`
- Atanan todo: `derinchat://todo?id=<todo_id>`
- Takım etiketi: `derinchat://takim?channel=<channel_id>`
