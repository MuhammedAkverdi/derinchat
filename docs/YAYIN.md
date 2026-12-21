# DerinChat Web Yayınlama (Vercel)

## 1. Vercel Proje Ayarları

Yayın depo kökünden yapılır: `npx vercel deploy --prod`. Kurulum, derleme ve çıktı ayarları, SPA yönlendirmesi ve
önbellek başlıkları kökteki `vercel.json` dosyasındadır; panelde **Root Directory** boş kalmalıdır.

## 2. Ortam Değişkenleri

Vercel → **Project Settings → Environment Variables** altında **zorunludur**; eksikse derleme hata verip durur:

- `VITE_SUPABASE_URL` — Supabase proje URL'si
- `VITE_SUPABASE_KEY` — Supabase yayınlanabilir (anon/publishable) anahtar

> Gizli anahtarları (`SUPABASE_SERVICE_ROLE_KEY`, `PUSH_WEBHOOK_SECRET`) web ortamına eklemeyin.

## 3. Supabase Auth URL Ayarları

Oturum açma ve OAuth dönüşlerinin çalışması için Supabase Dashboard → **Authentication → URL Configuration** bölümünü güncelleyin:

- **Site URL:** `https://<alan-adiniz>` (ör. `https://derinchat.vercel.app`)
- **Redirect URLs:**
  - `https://<alan-adiniz>/**`
  - `https://<proje>-*.vercel.app/**` (Vercel önizleme dağıtımları için)
  - `http://localhost:5173/**` (yerel geliştirme için)
