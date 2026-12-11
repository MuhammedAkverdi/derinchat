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

1. Migration'ı uygulayın:
   - `supabase/migrations/0005_push.sql`
2. Fonksiyonu deploy edin (Database Webhook çağrısı için `--no-verify-jwt` + zorunlu `PUSH_WEBHOOK_SECRET` kullanılır):
   ```bash
   supabase functions deploy push --no-verify-jwt
   ```

## Database Webhook Kurulumu

Supabase Dashboard → **Database → Webhooks → Create a new hook** üzerinden aşağıdaki 3 webhook'u oluşturun.
Hepsi aynı Edge Function URL'sine (`https://<PROJECT_REF>.supabase.co/functions/v1/push`) `POST` isteği gönderir.
Her webhook'a zorunlu olarak `x-webhook-secret: <aynı-anahtar>` HTTP başlığını ekleyin.

| Webhook Adı | Tablo (`public`) | Olaylar | Açıklama |
|---|---|---|---|
| `push-ai-reply` | `ai_messages` | `INSERT` | `role = 'assistant'` olduğunda sohbetin sahibine (`user_id`) bildirim gönderir. |
| `push-todo-assigned` | `todos` | `INSERT`, `UPDATE` | `assignee_id` yeni atandığında veya değiştiğinde atanan kişiye bildirim gönderir. |
| `push-channel-mention` | `channel_messages` | `INSERT` | Mesajda `@Ad` ile etiketlenen takım üyelerine (gönderen hariç) bildirim gönderir. |

## Deep Link Yönlendirmeleri

Fonksiyon bildirim `data.url` alanını `derinchat://` şemasıyla doldurur:
- DerinAI cevabı: `derinchat://sohbet/<conversation_id>`
- Atanan todo: `derinchat://todo?id=<todo_id>`
- Takım etiketi: `derinchat://takim?channel=<channel_id>`
