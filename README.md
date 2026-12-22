# DerinChat

DerinChat, yapay zekâ yardımcısı DerinAI'ın mesajlardan todo çıkardığı bir takım sohbeti uygulamasıdır (web ve mobil).
Yapılacak işlerin ve alınan kararların sohbet arasında kaybolmasını istemeyen takımlar içindir.

Depoda yalnızca kod var: çalıştırmak için kendi Supabase projeni, DerinAI için de Google Cloud hesabını bağlaman gerekir.

## Özellikler

- **DerinAI sohbeti**: Herkes AI ile kendi sohbetlerini yapar. Mesajda yapılacak bir iş geçerse AI onu kısa ve düzgün
  bir todo'ya çevirip takım listesine ekler. Kalıcı bilgileri (kararlar, kim neden sorumlu) hafızaya yazar.
- **Takım sohbeti**: Kanallar (#genel ile başlar; yeni kanalı kaptan açar). `@derinai` yazınca AI cevap verir, gerekirse
  todo ekler. `@` ile kişi etiketlenebilir.
- **Birimler**: Kaptan "Yazılım", "Mekanik" gibi birimler açar; her birime özel bir kanal oluşur. Kanalı birim üyeleri
  ve takım kaptanı görür.
- **Todo sekmesi**: Açık/bitti ve herkes/benimkiler (eklediklerim veya bana atanan) filtreleri, arama, son tarih, atama.
  Web'de ayrıca kaynak mesaja gitme, kaptan için kişiye göre süzme ve geniş ekranda açılıp kapanan sağ panel
  (varsayılan kapalı, yan yana panelde tercih hatırlanır).
  Todo'yu kimin eklediğini yalnızca **kaptan** ve ekleyen kişi görür. Todo'yu ekleyen ve atanan kişi işaretleyebilir;
  yalnızca ekleyen silebilir.
- **Sesle yazma**: Ses kaydı Vertex AI ile Türkçe metne çevrilir.
- **DerinAI bulutta**: Google Cloud Vertex AI (Gemini) ile cevap verir; kimsenin bilgisayarının açık olması gerekmez.
  Kaptan, web'de **Ayarlar → Bağlayıcılar** bölümünden açar. Arayüzde şu an başka bağlayıcı yok.
- **Kendi hafızası**: Hafıza modelde değil veritabanında durur; AI değiştirilince kaybolmaz. Kaptan web'de
  **Ayarlar → Hafıza** bölümünden AI'a ortak notlar ve açık todo'lar için düzenleme önerisi hazırlatabilir; öneriler
  onaylanmadan uygulanmaz. Ayrıntılar: [docs/HAFIZA.md](docs/HAFIZA.md).
- **Geri bildirim**: Uygulama içinden gönderilir; yönetici gelen kutusu vardır.
- **Mobil**: DerinAI, takım sohbeti, todo, ayarlar ve anlık bildirimler. Hafıza ve bağlayıcı ekranları yalnızca web'de.

## Bilinen sınırlar

- Birim kanalı özeldir, ama orada `@derinai` ile eklenen todo'ları ve ortak hafıza notlarını **tüm takım görür**.
- Web'deki "Google ile devam et" düğmesi, Supabase projesinde Google girişi ayrıca açılmadan çalışmaz.
- `apps/mobile/app.json` ilk sahibin Expo projesini gösterir; derleme almadan önce değiştirilmelidir
  ([KURULUM.md](KURULUM.md), 6. bölüm).
- [docs/YOL_HARITASI.md](docs/YOL_HARITASI.md) ve `SABAH_RAPORU.md` 2026-12-08 tarihli notlardır; köprüyü ana yol
  olarak anlatan kısımları eskidir.

## Kurulum

Depoyu yeni indirdiysen: **[KURULUM.md](KURULUM.md)** (Supabase, DerinAI, Vercel ve mobil adımları).
Kendi Supabase projeni bağlamadan uygulama açılmaz.

## Yapı

```
apps/web          React + Vite + Tailwind web uygulaması
apps/mobile       Expo (SDK 58) ile iOS ve Android: apps/mobile içinde `npx expo start`
packages/core     Ortak kod: AI talimatları, cevap ayrıştırma, şifreleme, hesap türleri
services/bridge   Eski AI köprüsü (bilgisayarda çalışır, arayüzde kapalı)
supabase/         Veritabanı şeması (tablolar, RLS, RPC'ler) ve Edge Functions
scripts/          Uçtan uca test betikleri
prototype-v1/     İlk deneme (Node + SQLite), yalnızca arşiv
```

## Çalıştırma

Node.js 24 önerilir (en az 22.18). Kökte `.env` dosyası dolu olmalı (`.env.example`):
`VITE_SUPABASE_URL`, `VITE_SUPABASE_KEY`. Mobil için `apps/mobile/.env` (`apps/mobile/.env.example`):
`EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `EXPO_PUBLIC_WEB_URL`.

```
npm install
npm run dev
```

Web uygulaması `http://localhost:5173` adresinde açılır.

### AI köprüsü (eski yol)

DerinAI artık bulutta çalışır. Köprü (`npm run bridge`) kodda duruyor ama köprü ekleme ve köprüyle çalışan AI hesabı
ekleme ekranları arayüzde kapalı.

## Testler

```powershell
npm test
npm run typecheck
npm run build
```

Uçtan uca testler gerçek bir Supabase projesine yazar; canlı veriyle değil, deneme projesiyle çalıştır.

```powershell
node scripts/test-users.mjs
node scripts/e2e.mjs setup
node scripts/e2e.mjs run
```

İlk komut deneme hesaplarını oluşturup `scripts/test-users.local` dosyasına yazar (e-posta onayı açıksa hesapları
ayrıca onaylaman gerekir). `setup` köprü jetonunu `scripts/bridge-token.local` dosyasına yazar. `run` eski köprü yoluna
göre yazılmıştır: test takımında Vertex bağlı değilse köprünün o jetonla çalışıyor olması gerekir
(`npm run bridge -- --token <jeton>`; bağlı hesap yoksa deneme modunda cevap verir).

## Güvenlik notları

- `public` şemasındaki tüm tablolarda satır güvenliği (RLS) açık. Kimin eklediği bilgisi ayrı tabloda (`todo_authors`) durur.
- Köprü giriş yapmaz; yalnızca jetonuyla `bridge_*` fonksiyonlarını çağırabilir. Jetonun yalnızca özeti saklanır.
- Köprü hesaplarının API anahtarları tarayıcıda köprünün açık anahtarıyla (RSA-OAEP 3072) şifrelenir; düz hali hiçbir yere yazılmaz.
- Claude Pro/Max ve Google AI Pro abonelikleri sağlayıcı kuralları gereği bağlanmaz (hesap kapatılma riski).
