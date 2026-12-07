# DerinChat hafıza sistemi

Amaç: Ana AI istenen an değiştirilebilsin (ChatGPT, Claude, Gemini, OpenRouter, yerel model) ve hiçbir şey kaybolmasın.
Bu yüzden hafıza modelde değil Supabase'de (Postgres) durur. Her AI çağrısından önce küçük bir
**bağlam paketi** hazırlanır ve modele verilir. Kod: `supabase/migrations/0002_bridge.sql` (`bridge_claim_job`,
`bridge_complete_job`, `private.memory_write`), `packages/core/src/prompt.ts`, `services/bridge/src/vault.ts`.

## Nereden ders alındı

| Kaynak | Ders | DerinChat'te karşılığı |
|---|---|---|
| Orkestrasyon skill'i: "memory lives in files, not in context" | Durum modelin bağlamında değil kalıcı depoda yaşar; model değişse de iş kaldığı yerden sürer | Notlar Postgres'te; köprünün sağlayıcı katmanı hafızayı hiç bilmez |
| Orkestrasyon: `lead-ops-handoff.md` (en fazla 40 satır) | Uzun geçmiş yerine kısa ve sürekli güncellenen bir devir notu | Kişi başına "Sohbet özeti" notu: en fazla 40 satır, 8 mesajda bir tazelenir |
| Orkestrasyon: `status-board -LeadPacket` (tek okuma) | Her oturumun başında tek, derli toplu bir okuma | `bridge_claim_job` işi ve bağlamı tek pakette döndürür |
| Orkestrasyon: `decisions.md` ("eskisini silme, yerine geçti yaz") | Kararlar silinmez, yenisi eskinin yerine geçer | Güncellenen not eskisini `superseded` yapar ve `supersedes` ile ona bağlanır |
| Orkestrasyon: "diğer dosyalar sadece gerektiğinde (grep)" | Her şeyi her seferinde okuma | Türkçe tam metin arama: mesajla ilgili en fazla 6 not modele gider |
| Obsidian | Küçük notlar, `[[bağlantılar]]`, geri bağlantılar, ön bilgi, düz markdown | Her not başlık + gövde + etiket + `[[bağlantı]]`; köprü `~/DerinChat-Hafiza/` altına Obsidian kasası yazar |
| MemGPT / Letta (GitHub) | Çekirdek hafıza her zaman bağlamda; arşiv aranarak çağrılır | `core` notları her istekte; diğerleri aramayla |
| mem0 (GitHub) | Model her konuşmadan sonra ekle/güncelle/unut kararı verir | Model cevapla birlikte `memory: [{op: add/update/forget}]` döndürür; veritabanı doğrulayıp yazar |

## Katmanlar

1. **Çekirdek**: `Takım profili` notu her istekte modele gider.
2. **Devir notu**: `Sohbet özeti: <ad>` kişiye özeldir; eski mesajlar bağlamdan düşse de özet kalır.
3. **Arşiv**: `fact`, `decision`, `project`, `person`, `preference` notları mesajdaki kelimelerle aranır
   (`to_tsvector('turkish', …)` + önek eşleşmesi).

## Kurallar

- Model hafızaya doğrudan yazamaz: önerir; veritabanı türü, uzunluğu ve sayıyı (en fazla 5 işlem) doğrular, sonra yazar.
- AI çağrısı hata verirse ne todo ne hafıza yazılır.
- `forget` notu silmez, durumunu `forgotten` yapar; eski sürümler kasada `_arsiv/` altında durur.
- Kişiye özel olanlar sadece sohbet özeti ve tercihlerdir; bunları sahibi ve kaptan görür. Kişiler hakkındaki bilgiler
  ("Zeynep tasarımdan sorumlu") takımın ortak hafızasıdır.
- Model değiştirmek için: **Ayarlar → AI hesapları → Ana AI yap**. Hafızaya dokunmak gerekmez.

## Sonraki adımlar

- pgvector ile anlam araması (kelime eşleşmesi olmadan da ilgili notu bulmak)
- Kasadan geri okuma: Obsidian'da düzenlenen notların hafızaya geri dönmesi (şimdilik tek yönlü)
