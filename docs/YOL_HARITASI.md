# DerinChat yol haritası

Hedef: önce profesyonel bir web uygulaması, ardından aynı altyapıyı kullanan iOS ve Android uygulamaları.
Kararlar (2026-12-08 gecesi, kullanıcıyla): React + Expo, Supabase, AI hesap bağlama, todo ayrı sekmede.

## Mimari (tek bakışta)

```
 Web (React, Vite)          Mobil (Expo, iOS + Android)        ← Faz 3
        │                              │
        └──────────────┬───────────────┘
                       ▼
              Supabase (eu-central-1)
   giriş · Postgres · canlı mesaj · RLS · iş kuyruğu (ai_jobs)
                       ▲
                       │  yalnızca kendi jetonuyla, RPC üzerinden
                       ▼
          DerinAI köprüsü (bridge) — kaptanın bilgisayarında ya da sunucuda
   ChatGPT hesabı (Codex) · Claude/OpenAI/Gemini/OpenRouter anahtarı · Ollama
```

- Uygulama (web/mobil) AI'a hiç doğrudan bağlanmaz. Mesaj gelince veritabanı bir **AI işi** oluşturur.
- **Köprü** işi alır, bağlamı (hafıza, açık todo'lar, sohbet geçmişi) veritabanından okur, seçili AI hesabıyla
  cevabı üretir ve sonucu geri yazar. Cevap, todo'lar ve hafıza notları canlı olarak herkese düşer.
- Köprü abonelik hesaplarının yaşadığı yerde çalıştığı için "hesapla bağlama" mümkün olur ve anahtarlar
  hiçbir zaman tarayıcıya ya da veritabanına düz metin olarak girmez (köprünün açık anahtarıyla şifrelenir).
- Hafıza Supabase'de durur (modelden bağımsız); köprü onu ayrıca Obsidian kasası olarak diske yazar.

## "Hesapla bağlama" gerçeği (araştırma, 2026-12-08)

opencode gibi araçların yöntemi sağlayıcıya göre değişiyor ve bazıları artık yasak:

| Hesap | Durum | DerinChat'te |
|---|---|---|
| **ChatGPT Plus/Pro** | opencode resmi olarak destekliyor; OpenAI'ın kendi Codex CLI'ı ChatGPT hesabıyla giriş yapıyor | **Var.** Köprü, bu bilgisayarda ChatGPT ile giriş yapılmış resmi Codex CLI'ı kullanır |
| **Claude Pro/Max** | Anthropic Ocak 2026'dan beri üçüncü taraf araçlarda abonelik girişini engelliyor; opencode bu özelliği Anthropic'in hukuki talebiyle kaldırdı | **Yok.** Hesap kapatılma riski var. Claude için API anahtarı (Console) kullanılır |
| **Gemini (Google AI Ultra)** | Google 9 Ara 2026 – 9 Oca 2027 pilotunda onaylı uygulamalarda (OpenCode dahil) plan girişi açtı; AI Pro hâlâ kapalı | **Var (pilot).** Köprü resmi `opencode` CLI'ı kullanır (`opencode auth login` → Google). Pilot 9 Ocak 2027'de bitebilir; yedek AI olarak ChatGPT önerilir. AI Pro için Google AI Studio anahtarı kullanılır |
| **OpenRouter** | Resmi OAuth (PKCE) "hesabınla bağlan" akışı var; Claude, GPT, Gemini dahil yüzlerce model | **Var.** Ayarlar'da "OpenRouter ile bağlan" butonu, anahtar kopyalamak yok |
| **Ollama** | Yerel model, hesap gerekmez | **Var** |

Kaynaklar: [Anthropic'in üçüncü taraf OAuth yasağı](https://winbuzzer.com/2026/02/19/anthropic-bans-claude-subscription-oauth-in-third-party-apps-xcxwbn/),
[opencode'un Claude girişini kaldırması](https://www.zbuild.io/resources/news/opencode-blocked-anthropic-2026),
[opencode sağlayıcı belgeleri (ChatGPT Plus/Pro)](https://opencode.ai/docs/providers/),
[Gemini aboneliği ve üçüncü taraf uygulamalar](https://bringyoursubs.com/guides/can-i-use-my-gemini-subscription-in-other-apps).
Not: Bu kaynakların bir kısmı ikincil (blog); karar vermeden önce sağlayıcıların kendi koşullarına bakılmalı.

## Fazlar

### Faz 0 — Temel (bu gece)
- [x] Prototip v1 (Node + SQLite) → `prototype-v1/`
- [x] Araştırma: abonelik girişleri
- [x] Supabase projesi `derinchat`
- [x] Monorepo: `apps/web`, `packages/core`, `services/bridge`, `supabase/`
- [x] Veritabanı şeması + RLS + AI iş kuyruğu + hafıza fonksiyonları

### Faz 1 — Profesyonel web (MVP) — büyük kısmı bitti (2026-12-08)
Yapılanlar: aşağıdakilerin hepsi, Google ile giriş ve klavye kısayolları hariç.
- Giriş: e-posta + şifre, şifre sıfırlama; sonra Google ile giriş
- Takım: kur, davet bağlantısı/kodu, roller (kaptan, üye), üye çıkarma, kaptanlığı devretme
- **DerinAI sohbeti**: birden çok sohbet (sol listede), yeniden adlandırma, silme, "yazıyor" göstergesi,
  mesajın altında eklenen todo'lar, eklenen todo'ya tıklayınca todo'ya gitme
- **Takım sohbeti**: kanallar (#genel ile başlar), `@derinai` çağırma, @ ile kişi etiketleme, okunmamış sayısı
- **Todo sekmesi** (ayrı sayfa): Açık / Bitti / Benimkiler / Herkes filtreleri, arama, kaynak mesaja git,
  son tarih, kişiye atama; kaptan kimin eklediğini görür, herkes kendi todo'sunu işaretler ve siler
- **Sağ panel**: istenirse her sekmede açılıp kapanan todo paneli (varsayılan kapalı, tercih hatırlanır)
- Ayarlar: profil, takım, AI hesapları, köprü durumu, hafıza (görüntüle / unut)
- Açık ve koyu tema, klavye kısayolları, telefon tarayıcısında düzgün görünüm, boş/yükleniyor/hata durumları

### Faz 2 — AI köprüsü ve hafıza — çalışıyor (2026-12-08)
Yapılanlar: köprü, ChatGPT (Codex) gerçek hesapla denendi; OpenRouter, Claude, OpenAI, Gemini, Ollama yazıldı ama gerçek hesapla denenmedi. pgvector sonraya kaldı.
- Köprü: jetonla bağlanma, sağlık/çevrimiçi göstergesi, iş kuyruğu, yeniden deneme
- Sağlayıcılar: ChatGPT (Codex CLI), Gemini AI Ultra (OpenCode CLI pilotu), OpenRouter OAuth, Claude/OpenAI/Gemini anahtarı, Ollama
- Ana AI seçimi ve yedek AI (ana çalışmazsa)
- Hafıza: Postgres tam metin arama (Türkçe), kayan sohbet özeti, notlar silinmez yerine geçer,
  Obsidian kasası dışa aktarımı; sonra pgvector ile anlam araması

### Faz 3 — Mobil (iOS + Android, Expo) — ilk sürüm hazır (2026-12-08)
Yapılanlar: giriş/kayıt, takım kur/katıl, DerinAI sohbetleri, takım sohbeti, todo, ayarlar (web önizlemesinde denendi). Kalanlar: bildirimler, ikon/açılış ekranı, gerçek cihazda deneme, EAS build.
- Aynı Supabase, aynı `packages/core`
- Sekmeler: DerinAI, Takım, Todo, Ayarlar
- Anlık bildirimler (Expo Push): @derinai cevabı, sana atanan todo, etiketlenme
- Mağaza hazırlığı: ikon, açılış ekranı, gizlilik politikası, TestFlight ve Play iç test

### Faz 4 — Yayın
- Web: Vercel (alan adı), Supabase üretim ayarları (e-posta SMTP, Google giriş)
- Köprü: tek komutla kurulum (`npx`), Windows hizmeti olarak çalışma
- KVKK metni, yedekleme, hata izleme (Sentry)

### Faz 5 — Sonrası
- Sesli mesajdan todo, dosya/görsel ekleme, takvim (son tarihler), haftalık özet raporu

## Sabah senden gerekenler
1. Supabase panelinde e-posta onayını kapatmak ya da SMTP ayarlamak (yoksa yeni kayıtlar onay e-postası bekler).
2. İstersen Google ile giriş için Supabase'e Google OAuth istemcisi eklemek.
3. AI için: bu bilgisayarda Codex zaten ChatGPT hesabınla girişli; köprüyü çalıştırınca hazır.
