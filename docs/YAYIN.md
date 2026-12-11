# DerinChat Web Yayınlama (Vercel)

## 1. Vercel Proje Ayarları

Vercel'de depoyu bağladıktan sonra aşağıdaki ayarları yapın:

- **Root Directory:** `apps/web`
- **Framework Preset:** `Vite`
- **Build Command:** `npm run build`
- **Output Directory:** `dist`

SPA yönlendirmesi ve `/assets/*` önbellek başlıkları `apps/web/vercel.json` dosyasında tanımlıdır.

## 2. Ortam Değişkenleri

İsteğe bağlı olarak Vercel → **Project Settings → Environment Variables** altından tanımlanabilir (boş bırakılırsa `@derinchat/core` varsayılanları kullanılır):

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
