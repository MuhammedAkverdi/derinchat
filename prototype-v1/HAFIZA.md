# DerinChat hafıza sistemi

Amaç: ana AI istenen an değiştirilebilsin (Claude, Gemini, OpenAI, yerel model) ve hiçbir şey kaybolmasın.
Bu yüzden hafıza modelin içinde değil, DerinChat'in veritabanında durur; her istekte modele küçük bir
"bağlam paketi" olarak verilir. Kod: `src/memory.js`, kullanımı: `src/brain.js`.

## Nereden ders alındı

| Kaynak | Ders | DerinChat'te karşılığı |
|---|---|---|
| Orkestrasyon skill'i ("memory lives in files, not in context") | Durum modelin bağlamında değil, kalıcı depoda yaşar; model değişse de iş kaldığı yerden sürer | Tüm notlar SQLite'ta; sağlayıcı katmanı (`src/providers.js`) hafızayı hiç bilmez |
| Orkestrasyon: `lead-ops-handoff.md` (en fazla 40 satır) | Uzun geçmiş yerine kısa, sürekli güncellenen bir devir notu | Kişi başına "Sohbet özeti" notu, en fazla 40 satır, 8 mesajda bir tazelenir |
| Orkestrasyon: `status-board -LeadPacket` (tek okuma) | Her oturum başında tek, derli toplu bir okuma | `contextPacket()`: çekirdek + özet + ilgili notlar tek metin |
| Orkestrasyon: `decisions.md` ("eskisini silme, yerine geçti yaz") | Kararlar silinmez, yenisi eskisinin yerine geçer | Not güncellenince eskisi `superseded` olur, yenisi `supersedes` ile ona bağlanır |
| Orkestrasyon: "diğer dosyalar sadece gerektiğinde (grep)" | Her şeyi her seferinde okuma | FTS5 araması: yalnızca mesajla ilgili 6 not modele gider |
| Obsidian | Küçük notlar, `[[bağlantılar]]`, geri bağlantılar, ön bilgi (frontmatter), düz markdown | Her not başlık + gövde + etiket + `[[bağlantı]]`; `data/vault/takim-<id>/` altına Obsidian kasası olarak yazılır, doğrudan Obsidian'da açılabilir |
| GitHub: MemGPT / Letta | "Çekirdek hafıza" her zaman bağlamda, "arşiv hafızası" aranarak çağrılır | `core` + `person` notları her istekte; geri kalanı aramayla |
| GitHub: mem0 | Model her konuşmadan sonra ekle / güncelle / sil kararı verir | Model cevabıyla birlikte `memory: [{op: add/update/forget}]` döndürür, uygulama doğrulayıp yazar |

## Katmanlar

1. **Çekirdek** — `Takım profili` (takımın ortak notu) ve `Kişi: <ad>` (o kişinin kartı). Her istekte gider.
2. **Devir notu** — `Sohbet özeti: <ad>`. Kayan özet; eski mesajlar silinse de bağlam kalır.
3. **Arşiv** — `fact`, `decision`, `project`, `preference`, `person` notları. Mesajdaki kelimelerle FTS5 araması yapılır.

## Kurallar

- Model hafızaya doğrudan yazamaz: önerir, uygulama doğrular (tür, uzunluk, en fazla 5 işlem) ve yazar.
- AI çağrısı hata verirse ne todo ne hafıza yazılır.
- `forget` notu silmez, `forgotten` yapar; geçmiş `data/vault/.../_arsiv/` altında durur.
- Kişiye özel notları (kişi kartı, özet, tercih) yalnızca sahibi ve kaptan görür.
- Model değiştirmek için: Ayarlar → AI sağlayıcıları → başka bir hesabı "Ana AI yap". Hafızaya dokunmak gerekmez.
