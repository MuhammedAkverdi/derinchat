# DerinChat hafıza sistemi

Amaç: Ana AI istenen an değiştirilebilsin (ChatGPT, Claude, Gemini, OpenRouter, yerel model) ve hiçbir şey kaybolmasın.
Bu yüzden hafıza modelde değil Supabase'de (Postgres) durur. Her AI çağrısından önce küçük bir
**bağlam paketi** hazırlanır ve modele verilir. Kod: `supabase/migrations/0002_bridge.sql` (`bridge_claim_job`,
`bridge_complete_job`, `private.memory_write`), `supabase/migrations/0008_memory_v2.sql`,
`supabase/migrations/0009_memory_embeddings.sql`, `supabase/migrations/0010_memory_dream.sql`, `packages/core/src/prompt.ts`,
`packages/core/src/retrieval.ts`, `packages/core/src/dream.ts`, `supabase/functions/ai-worker/index.ts`, `services/bridge/src/vault.ts`.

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
3. **Arşiv**: `fact`, `decision`, `project`, `person`, `preference` notları mesajdaki kelimelerle ve anlam benzerliğiyle aranır
   (ağırlıklı Türkçe tam metin araması + `pgvector` hibrit anlamsal arama).

## Hafıza v2

`supabase/migrations/0008_memory_v2.sql` ile not yapısı ve Türkçe metin araması güçlendirildi:

- **Diğer adlar (`aliases`)**: Notlara alternatif adlar/kısaltmalar eklenebilir; mesajda geçen bir diğer ad da notu eşleştirir.
- **Gözden geçirme tarihi (`review_at`)**: Notlara güncelliğini kontrol etmek için isteğe bağlı bir gözden geçirme tarihi atanabilir.
- **Ağırlıklı Türkçe FTS tetikleyicisi**: `fts` sütunu her ekleme/güncellemede tetikleyici ile ağırlıklı olarak güncellenir: **`A` = başlık + diğer adlar (`aliases`), `B` = etiketler (`tags`), `C` = gövde (`body`)**.

## Hibrit anlamsal arama (Paket 2)

Kelime eşleşmesi olmasa bile ilgili notları bulabilmek için metin araması vektör aramasıyla birleştirildi
(`supabase/migrations/0009_memory_embeddings.sql`, `packages/core/src/retrieval.ts`, `supabase/functions/ai-worker/index.ts`):

- **Vektör indeksi ve model**: `pgvector` uzantısı ile notlar `vector(768)` olarak saklanır ve **HNSW cosine** indeksiyle aranır. Vektörler Google Cloud Vertex AI **`gemini-embedding-001`** modeliyle üretilir.
- **Reciprocal Rank Fusion (`RRF_K = 60`)**: Ağırlıklı Türkçe tam metin araması ile vektör aramasından gelen sonuçlar `RRF_K = 60` sabitiyle birleştirilip sıralanır.
- **Abstain eşiği (`0.55`)**: Cosine benzerliği **`0.55`** eşiğinin altında kalan zayıf vektör eşleşmeleri elenir; ilgisiz notların bağlamı kirletmesi önlenir.
- **Otomatik vektörleme ve `backfill`**: Normal sohbetlerde yeni eklenen veya güncellenen notlar arka planda otomatik olarak vektörlenir. Eski notlar için `ai-worker` üzerinden `backfill` çalıştırılabilir.

## "Rüya" (Onaylı Hafıza & Todo Bakımı)

Zamanla biriken ortak hafıza notlarını ve açık görevleri düzenlemek için kaptana özel onaylı bir bakım akışı eklendi
(`supabase/migrations/0010_memory_dream.sql`, `packages/core/src/dream.ts`, `apps/web/src/pages/settings/MemoryTab.tsx`):

- **Tetikleme**: Kaptan **Ayarlar → Hafıza → Hafızayı Gözden Geçir (Rüya)** butonuna tıkladığında `start_memory_review` RPC'si ile bir inceleme kaydı (`memory_reviews`) kuyruğa alınır ve arka planda DerinAI tarafından işlenir.
- **Kapsam ve mahremiyet sınırı**: Yalnızca takımın ortak notları (`user_id is null`) ve açık görevleri incelenir. Üyelerin kişisel tercihleri (`preference`), kişisel sohbet özetleri (`summary`) ve `core` (çekirdek) notlar asla hedef alınmaz.
- **Onaylı uygulama**: AI tek başına hiçbir notu silmez, birleştirmez veya değiştirmez; yalnızca `memory_review_items` tablosuna öneriler (`merge`, `update`, `archive`, `review_clear`, `add_todo`) yazar. Her öneri kaptan tarafından **Uygula** (`apply_memory_review_item`) veya **Yoksay** (`dismiss_memory_review_item`) ile onaylanarak uygulanır.

## Kurallar

- Model hafızaya doğrudan yazamaz: önerir; veritabanı türü, uzunluğu ve sayıyı (en fazla 5 işlem) doğrular, sonra yazar.
- AI çağrısı hata verirse ne todo ne hafıza yazılır.
- `forget` notu silmez, durumunu `forgotten` yapar; eski sürümler kasada `_arsiv/` altında durur.
- Kişiye özel olanlar sadece sohbet özeti ve tercihlerdir; bunları sahibi ve kaptan görür. Kişiler hakkındaki bilgiler
  ("Zeynep tasarımdan sorumlu") takımın ortak hafızasıdır.
- Model değiştirmek için: **Ayarlar → AI hesapları → Ana AI yap**. Hafızaya dokunmak gerekmez.

## Sonraki adımlar

- Kasadan geri okuma: Obsidian'da düzenlenen notların hafızaya geri dönmesi (şimdilik tek yönlü)
