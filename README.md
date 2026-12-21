# DerinChat

Takımın sohbeti ve DerinAI ile otomatik todo listesi.

- **DerinAI sohbeti**: Herkes AI ile kendi sohbetlerini yapar. Mesajda yapılacak bir iş geçerse AI onu kısa ve düzgün
  bir todo'ya çevirip takım listesine ekler. Kalıcı bilgileri (kararlar, kim neden sorumlu) hafızaya yazar.
- **Takım sohbeti**: Kanallar (#genel ile başlar). `@derinai` yazınca AI cevap verir, gerekirse todo ekler.
  `@` ile kişi etiketlenebilir.
- **Todo sekmesi**: Açık/bitti, herkes/eklediklerim/bana atanan filtreleri, arama, son tarih, atama, kaynak mesaja git.
  Her sayfada istenirse sağ panel olarak açılır (varsayılan kapalı, tercih hatırlanır).
  Todo'yu kimin eklediğini yalnızca **kaptan** ve ekleyen kişi görür; herkes yalnızca **kendi** todo'sunu işaretler ve siler
  (kendisine atanan todo'yu da işaretleyebilir).
- **DerinAI bulutta**: Google Cloud Vertex AI (Gemini) ile 7/24 cevap verir. Kaptan, **Ayarlar → Bağlayıcılar** bölümünden açar.
- **Kendi hafızası**: Hafıza modelde değil veritabanında durur; AI değiştirilince hiçbir şey kaybolmaz.
  Ayrıntılar: [docs/HAFIZA.md](docs/HAFIZA.md). Yol haritası: [docs/YOL_HARITASI.md](docs/YOL_HARITASI.md).

## Kurulum

Depoyu yeni indirdiysen: **[KURULUM.md](KURULUM.md)**. Kendi Supabase projeni bağlamadan uygulama açılmaz.

## Yapı

```
apps/web          React + Vite + Tailwind web uygulaması
apps/mobile       Expo (SDK 58) ile iOS ve Android: apps/mobile içinde `npx expo start`
packages/core     Ortak kod: AI talimatları, cevap ayrıştırma, şifreleme, hesap türleri
services/bridge   DerinAI köprüsü: AI işlerini alır, bağlı hesapla cevaplar
supabase/         Veritabanı şeması (tablolar, RLS, RPC'ler)
scripts/          Uçtan uca test betikleri
prototype-v1/     İlk deneme (Node + SQLite), yalnızca arşiv
```

## Çalıştırma

Node.js 24 önerilir (en az 22.18). Kökte `.env` dosyası dolu olmalı (`.env.example`).

```
npm install
npm run dev
```

Web uygulaması `http://localhost:5173` adresinde açılır.

### AI köprüsü (eski yol)

DerinAI artık bulutta çalışır. Köprü kodda duruyor ama ekranı şu an arayüzde kapalı; aşağıdaki adımlar o ekran açıkken geçerlidir.

1. Web'de kaptan hesabıyla **Ayarlar → AI köprüsü → Köprü ekle** ile bir jeton al.
2. Bu klasörde:

```powershell
npm run bridge -- --token dcb_...
```

Jeton ve köprünün şifreleme anahtarları `~/.derinchat-bridge/config.json` dosyasına kaydedilir; sonraki
çalıştırmalarda sadece `npm run bridge` yeterli. Hafıza her 5 dakikada bir `~/DerinChat-Hafiza/` altına
Obsidian kasası olarak yazılır.

3. ChatGPT hesabını kullanmak için o bilgisayarda bir kez `codex login` çalıştır, sonra
   **Ayarlar → AI hesapları → ChatGPT hesabı (Codex)** ekle.

## Testler

```powershell
npm test
```

Uçtan uca (gerçek Supabase'e karşı; test hesapları `scripts/test-users.local` dosyasında):

```powershell
node scripts/e2e.mjs setup
```

```powershell
node scripts/e2e.mjs run
```

`run` için köprünün çalışıyor olması gerekir.

## Güvenlik notları

- Tüm tablolarda satır güvenliği (RLS) açık. Kimin eklediği bilgisi ayrı tabloda (`todo_authors`) durur.
- Köprü giriş yapmaz; yalnızca jetonuyla `bridge_*` fonksiyonlarını çağırabilir. Jetonun yalnızca özeti saklanır.
- API anahtarları tarayıcıda köprünün açık anahtarıyla (RSA-OAEP 3072) şifrelenir; düz hali hiçbir yere yazılmaz.
- Claude Pro/Max ve Google AI Pro abonelikleri sağlayıcı kuralları gereği bağlanmaz (hesap kapatılma riski).
