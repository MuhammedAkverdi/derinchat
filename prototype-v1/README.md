# DerinChat

Takım için sade bir sohbet uygulaması:

- **DerinAI sohbeti** — herkes AI ile kendi sohbetini yapar. Mesajda yapılacak bir iş geçerse AI onu kısa,
  düzgün bir todo cümlesine çevirip takımın todo listesine ekler.
- **Takım sohbeti** — üyeler kendi aralarında yazışır. `@derinai` ile başlayan ya da içeren mesaj AI'ı çağırır;
  AI cevap verir ve gerekirse todo ekler.
- **Todo listesi** — her todo'yu kimin eklediği kayıtlı. Kaptan herkesinkini görür; herkes kendi todo'sunu
  işaretler ve siler.
- **Hesaplar ve takım** — kayıt ol, takım kur (kaptan olursun) ya da davet koduyla katıl.
- **AI sağlayıcıları** — kaptan (ya da ilk kayıt olan sistem yöneticisi) Ayarlar'dan Claude, OpenAI, Gemini,
  OpenRouter ya da yerel Ollama hesabı ekler ve birini ana AI yapar. Anahtarlar sunucuda şifreli durur.
- **Kendi hafızası** — modelden bağımsız; ayrıntılar `HAFIZA.md`.

Hesap eklenmeden de denenebilir: DerinAI "deneme modunda" kural tabanlı çalışır ("lazım", "gerek", "-malı" gibi
ifadeleri yakalar). Gerçek sohbet için bir AI hesabı ekleyin.

## Çalıştırma

Node.js 22.13 veya üstü gerekir (yerleşik SQLite kullanılır).

```powershell
npm install
npm start
```

Tarayıcıda `http://localhost:3000` adresini açın. Port için `PORT`, veri klasörü için `DERINCHAT_DATA`
ortam değişkenleri kullanılabilir. Veriler `data/` klasöründedir (`derinchat.db`, `secret.key`, `vault/`);
`secret.key` silinirse kayıtlı API anahtarları çözülemez.

## Dosyalar

| Dosya | Ne yapar |
|---|---|
| `server.js` | HTTP API, oturumlar, canlı akış (SSE), statik dosyalar |
| `src/db.js` | Tablolar |
| `src/secure.js` | Şifre özeti, oturum belirteci, API anahtarı şifreleme |
| `src/providers.js` | AI sağlayıcı katmanı (Anthropic SDK + OpenAI uyumlu uçlar + deneme modu) |
| `src/brain.js` | DerinAI: bağlam paketi, cevap, todo çıkarma, hafıza işlemleri |
| `src/memory.js` | Hafıza sistemi ve Obsidian kasası |
| `public/` | Arayüz |
| `test/` | `npm test` |

## Bilinen sınırlar

- Bir kullanıcı tek takımda olabilir.
- Şifre sıfırlama yok.
- Tek sunucu sürecidir; internete açmadan önce HTTPS arkasına alın.
