# Gece raporu — 2026-12-08

## Kısaca
DerinChat'in web uygulaması, AI köprüsü ve mobil uygulamanın ilk sürümü hazır, uçtan uca çalışıyor.
DerinAI **senin ChatGPT hesabınla** (Codex üzerinden) gerçekten cevap veriyor: işi düzgün bir todo cümlesine
çeviriyor, sohbete başlık koyuyor, kararları hafızaya yazıyor.

## Neler var
| Parça | Durum |
|---|---|
| Supabase projesi `derinchat` (eu-central-1, ücretsiz) | Şema, satır güvenliği, AI iş kuyruğu, hafıza fonksiyonları kurulu |
| Web (`apps/web`) | Giriş/kayıt/şifre sıfırlama, takım kur/katıl/davet bağlantısı, DerinAI sohbetleri, kanallar ve @derinai, **ayrı Todo sekmesi**, **istenirse açılan sağ todo paneli** (varsayılan kapalı), ayarlar, açık/koyu tema, telefon görünümü |
| AI köprüsü (`services/bridge`) | ChatGPT (Codex), OpenRouter, Claude, OpenAI, Gemini, Ollama; ana AI + yedekler; Obsidian kasası |
| Mobil (`apps/mobile`, Expo SDK 58) | Giriş, takım, DerinAI sohbetleri, takım sohbeti, todo, ayarlar |
| Hafıza | Modelden bağımsız; orkestrasyon skill'i, Obsidian, MemGPT ve mem0'dan dersler: [docs/HAFIZA.md](docs/HAFIZA.md) |

## Nasıl denersin
1. Bu klasörde `npm run dev` çalıştır, `http://localhost:5173` adresini aç (geliştirme sunucusu şu an açık bırakıldı).
2. Kayıt ol. **Önemli:** Supabase yeni kayıtlara varsayılan olarak onay e-postası gönderiyor ve ücretsiz e-posta
   gönderimi saatte birkaç taneyle sınırlı. Supabase panelinde Authentication → Sign In / Providers → Email →
   "Confirm email" seçeneğini kapatırsan kayıt anında açılır.
3. Takımını kur (kaptan sen olursun). Ayarlar → AI köprüsü → Köprü ekle → çıkan komutu bu klasörde çalıştır.
4. Ayarlar → AI hesapları → "ChatGPT hesabı (Codex)". Bu bilgisayarda Codex zaten ChatGPT'yle girişli.
5. DerinAI'a yaz ya da #genel'de `@derinai` ile seslen.

Hazır deneme hesapları da var: `kaptan@derinchat.test` ve `uye@derinchat.test`, şifreleri
`scripts/test-users.local` dosyasında (git'e girmez). "DerinMavi Test" takımı bu hesaplara ait; istersen silebilirsin.

Mobil: `apps/mobile` klasöründe `npx expo start` ve telefonda Expo Go ile QR kodu okut.

## "Hesapla bağlama" hakkında (önemli)
Araştırdım: opencode'un yöntemi artık sağlayıcıya göre değişiyor.
- **ChatGPT Plus/Pro:** Çalışıyor. OpenAI'ın kendi Codex aracı üzerinden bağlandık ve gerçek hesabınla test ettim.
- **Claude Pro/Max:** Anthropic Ocak 2026'dan beri yasaklıyor; opencode bu özelliği Anthropic'in hukuki talebiyle
  kaldırdı. Hesabın kapatılabileceği için eklemedim. Claude için API anahtarı gerekir.
- **Gemini (Google AI Pro):** Google da yasaklıyor ve ihlalde hesap askıya alınıyor. Eklemedim; Google AI Studio'nun
  ücretsiz anahtarı kullanılabilir.
- **OpenRouter:** Resmi "hesabınla bağlan" (OAuth) akışı var, ekledim. Gerçek hesapla denemedim.
Kaynaklar: [docs/YOL_HARITASI.md](docs/YOL_HARITASI.md).

## Verdiğim kararlar (istersen değiştiririz)
- Web için Next.js yerine **Vite + React** kullandım: giriş arkasındaki bir uygulama için daha sade ve hızlı.
- Todo'yu **kimin eklediği** ayrı bir tabloda tutuluyor: yalnızca kaptan ve ekleyen görüyor. Bu sadece arayüzde
  gizlenmiyor; veritabanı başkasına bu bilgiyi hiç vermiyor.
- Todo'yu ekleyen kişiye ek olarak, **todo kime atandıysa o da işaretleyebiliyor**. Silme sadece ekleyende.
- Kişiler hakkındaki bilgiler ("Zeynep tasarımdan sorumlu") takımın ortak hafızasına yazılıyor.
- AI'ın cevapları **köprü** üzerinden üretiliyor: abonelik hesapları sadece kendi bilgisayarında oturum açık
  olarak kullanılabildiği için şart. Bilgisayar kapalıyken mesajlar sıraya alınıyor.

## Bir hatam
Test hesaplarını ilk denemede `gmail.com` uzantılı uydurma adreslerle açtım ve Supabase bu iki adrese onay
e-postası gönderdi. Bu adresler gerçek birilerine ait olabilir. Hesapları hemen sildim; yeni test hesaplarını
e-posta gitmeyen `derinchat.test` alanıyla, e-posta göndermeden oluşturdum.

## Denenenler
- Birim testleri: `npm test` → 7/7 geçti.
- Uçtan uca (`scripts/e2e.mjs`, gerçek Supabase + gerçek ChatGPT): AI cevabı (5–8 sn), todo ekleme, başlık,
  hafıza, @derinai, ve yetki kuralları (üye başkasının todo'sunu göremez/işaretleyemez/silemez, kaptan ekleyeni
  görür, özel AI sohbetleri gizli, jeton özeti istemciye kapalı) → hepsi geçti.
- Tarayıcıda web (masaüstü, telefon boyutu, açık/koyu tema) ve mobilin web önizlemesi elle denendi.

## Denenmeyenler / eksikler
- OpenRouter, Claude, OpenAI, Gemini ve Ollama gerçek hesapla denenmedi (kod yazıldı, şifreleme birim testli).
- Mobil gerçek iPhone/Android cihazda denenmedi; bildirimler, uygulama ikonu ve mağaza derlemesi (EAS) yok.
- Google ile giriş yok (Supabase panelinde Google OAuth istemcisi gerekiyor).
- Yayın (Vercel, alan adı) yapılmadı.
- Supabase güvenlik denetçisi, kasıtlı olarak herkese açık bıraktığım fonksiyonlar için uyarı veriyor
  (köprü fonksiyonları jeton ister, kullanıcı fonksiyonları üyelik denetler).

## Sıradaki önerim
1. Supabase'de e-posta onayını kapat, kendi hesabınla dene.
2. Mobil: bildirimler + ikon + gerçek cihaz (Expo Go) denemesi.
3. Web'i Vercel'e yayınla, Google ile giriş ekle.
