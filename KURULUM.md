# DerinChat'i kendi hesaplarınla kurma

Bu depoda yalnızca kod var. Veritabanı, AI kredisi ve site adresi kurulumun sahibine aittir; bu yüzden kendi
hesaplarını bağlaman gerekir. Ayar yapmadan çalıştırırsan uygulama başka bir sisteme bağlanmaz, hata verip durur.

| Bölüm | Ne kazandırır | Gerekli hesap |
|---|---|---|
| 1–3 | Web uygulaması bilgisayarında çalışır: giriş, takım, sohbet, todo | Supabase |
| 4 | DerinAI cevap verir, todo çıkarır, sesli mesajı yazıya çevirir | Google Cloud (faturalandırma açık) |
| 5 | Siteyi internete açar | Vercel |
| 6 | Telefon uygulaması ve bildirimler | Expo |

## 1. Kodu indir

Gerekenler: [Git](https://git-scm.com) ve [Node.js](https://nodejs.org) 24 (en az 22.18).

```
git clone https://github.com/MuhammedAkverdi/derinchat.git
cd derinchat
npm install
```

Depo özeldir; `git clone` "not found" derse depo sahibinden GitHub erişimi iste.

## 2. Supabase projeni aç

1. [supabase.com](https://supabase.com/dashboard) üzerinde yeni bir proje oluştur. Veritabanı şifresini sakla.
2. Proje adresindeki 20 harflik kimliği not al (`https://<proje-kimligi>.supabase.co`).
3. Tabloları ve fonksiyonları kur:

```
npx supabase login
npx supabase link <proje-kimligi>
npx supabase db push --remote
npx supabase functions deploy --use-api
```

`db push`, `supabase/migrations` içindeki dosyaları sırayla uygular. **Bu komutları çalıştırmadan önce `link` ile
bağlandığın projenin kendi projen olduğunu kontrol et.**

4. Panelde **Authentication → URL Configuration**:
   - Site URL: `http://localhost:5173` (siteyi yayınlayınca gerçek adresinle değiştir)
   - Redirect URLs: `http://localhost:5173/**`

## 3. Ayar dosyasını doldur ve çalıştır

`.env.example` dosyasını `.env` adıyla kopyala, panelde **Project Settings → API Keys** bölümündeki değerleri yaz:

```
VITE_SUPABASE_URL=https://<proje-kimligi>.supabase.co
VITE_SUPABASE_KEY=sb_publishable_...
```

Buraya asla `sb_secret_...` anahtarını yazma; bu değerler tarayıcıya gider. `.env` git'e girmez.

```
npm run dev
```

`http://localhost:5173` adresini aç, kayıt ol, e-postandaki bağlantıyla onayla ve takımını kur. İlk kuran kişi kaptandır.

**Geri bildirim ekranının yöneticisi ol (isteğe bağlı).** Kayıt olduktan sonra Supabase → SQL Editor:

```sql
insert into private.app_admins (user_id, note)
select id, 'Kurucu' from auth.users where email = 'senin@epostan.com'
on conflict (user_id) do nothing;
```

## 4. DerinAI'ı aç

DerinAI, Supabase üzerindeki `ai-worker` fonksiyonunda çalışır ve Google Cloud Vertex AI (Gemini) kullanır.
Ayrıntılar: [docs/BULUT_AI.md](docs/BULUT_AI.md).

1. Google Cloud'da bir proje aç, **Vertex AI API**'yi etkinleştir ve **bütçe uyarısı** kur.
2. Yalnızca **Vertex AI User** rolü olan bir servis hesabı oluştur, JSON anahtarını indir. Bu dosyayı depoya koyma.
3. İki ayrı rastgele şifre üret (komutu iki kez çalıştır):

```
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

4. Supabase paneli → **Edge Functions → Secrets**:

| Ad | Değer |
|---|---|
| `AI_WORKER_SECRET` | birinci şifre |
| `PUSH_WEBHOOK_SECRET` | ikinci şifre |
| `VERTEX_PROJECT` | Google Cloud proje kimliğin |
| `VERTEX_LOCATION` | `global` |
| `VERTEX_SA_JSON` | JSON dosyasının tüm içeriği |

5. Veritabanının fonksiyonları çağırabilmesi için Supabase → **SQL Editor**:

```sql
select vault.create_secret('https://<proje-kimligi>.supabase.co/functions/v1/ai-worker', 'ai_worker_url');
select vault.create_secret('<birinci şifre>', 'ai_worker_secret');
select vault.create_secret('https://<proje-kimligi>.supabase.co/functions/v1/push', 'push_url');
select vault.create_secret('<ikinci şifre>', 'push_webhook_secret');
```

6. DerinChat'te kaptan hesabıyla **Ayarlar → Bağlayıcılar → Vertex AI Bağla**. Sonra DerinAI'a bir mesaj yaz.

Cevap gelmezse Supabase → **Edge Functions → ai-worker → Logs** bölümüne bak. `403` rolün eksik olduğunu, `404` modelin
o konumda bulunmadığını gösterir.

### Claude kullanmak istersen

- **Kodu geliştirmek için:** Claude Code'u kendi Claude aboneliğinle kullanabilirsin. Depodaki [CLAUDE.md](CLAUDE.md) projeyi ona tanıtır.
- **DerinAI'ın cevaplarını Claude versin diye:** Claude Pro/Max aboneliği kullanılamaz; Anthropic üçüncü taraf uygulamalarda
  [buna izin vermiyor](https://code.claude.com/docs/en/legal-and-compliance). [Claude Console](https://platform.claude.com)'dan API anahtarı
  gerekir. Bulut fonksiyonunda Claude desteği henüz yok, eklenmesi gerekir (`supabase/functions/ai-worker/index.ts`).

## 5. Siteyi yayınla (Vercel)

Depo kökünde:

```
npx vercel login
npx vercel link
npx vercel env add VITE_SUPABASE_URL production --type config
npx vercel env add VITE_SUPABASE_KEY production --type config
npx vercel deploy --prod
```

Vercel anahtar için "herkese açık olur" diye uyarır; yayımlanabilir anahtarda bu normaldir.
Derleme ayarları kökteki `vercel.json` içindedir. Sonra Supabase'de:

- **Authentication → URL Configuration:** Site URL'yi yeni adresin yap, Redirect URLs'e `https://<adresin>/**` ekle.
- **Edge Functions → Secrets:** `ALLOWED_ORIGINS` = `https://<adresin>`. Bu olmadan sesli mesaj ve hesap silme sitende çalışmaz.

Kullanıcı almadan önce `apps/web/src/pages/Legal.tsx` içindeki gizlilik ve KVKK metnini ve iletişim e-postasını kendine göre düzenle.

## 6. Telefon uygulaması

`apps/mobile/.env.example` dosyasını `apps/mobile/.env` adıyla kopyalayıp doldur.

`apps/mobile/app.json` hâlâ ilk sahibin Expo projesini gösterir. **Derleme almadan önce** değiştir:

1. `owner`, `extra.eas` ve `updates.url` alanlarını sil. `updates.url` kalırsa derlediğin uygulama güncellemeleri başkasının projesinden arar.
2. `ios.bundleIdentifier` ve `android.package` değerlerini kendine özel bir adla değiştir.
3. `apps/mobile` içinde:

```
npx eas-cli@latest login
npx eas-cli@latest init
npx eas-cli@latest update:configure
```

Bulutta derleme `.env` dosyanı görmez. Aynı üç `EXPO_PUBLIC_...` değerini Expo panelinde **Environment variables** bölümüne de ekle,
sonra derle:

```
npx eas-cli@latest build --profile preview --platform android
```

Bilgisayarda denemek için `npx expo start`. Uygulama Expo Go'da bulunmayan yerel modüller kullandığı için telefonda
geliştirme derlemesi gerekebilir. Android bildirimleri ayrıca Expo'ya bir Firebase (FCM) anahtarı eklemeni ister.

## Kontrol

```
npm test
npm run typecheck
npm run build
```
