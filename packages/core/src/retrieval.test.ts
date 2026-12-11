import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ALIAS_RRF_BOOST,
  DEFAULT_MIN_SIMILARITY,
  RRF_K,
  VERTEX_DEFAULT_EMBED_LOCATION,
  VERTEX_DEFAULT_EMBED_MODEL,
  VERTEX_EMBED_DIMENSIONS,
  buildNoteEmbeddingText,
  buildVertexEmbedRequest,
  extractVertexEmbedding,
  formatPgVector,
  normalizeVector,
  resolveEmbedLocation,
  rrfFuse,
  sliceSurrogateSafe,
} from './index.ts';

function hasUnpairedSurrogate(s: string): boolean {
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c >= 0xD800 && c <= 0xDBFF) {
      const next = i + 1 < s.length ? s.charCodeAt(i + 1) : 0;
      if (next < 0xDC00 || next > 0xDFFF) return true;
      i += 1;
    } else if (c >= 0xDC00 && c <= 0xDFFF) {
      return true;
    }
  }
  return false;
}

test('retrieval 01: sabitler ve kök index.ts ihraçları doğru', () => {
  assert.equal(VERTEX_DEFAULT_EMBED_MODEL, 'gemini-embedding-001');
  assert.equal(VERTEX_DEFAULT_EMBED_LOCATION, 'us-central1');
  assert.equal(VERTEX_EMBED_DIMENSIONS, 768);
  assert.equal(RRF_K, 60);
  assert.equal(DEFAULT_MIN_SIMILARITY, 0.55);
  assert.equal(ALIAS_RRF_BOOST, 0.015);
});

test('retrieval 02: resolveEmbedLocation varsayılan, global reddi ve bölgesel fallback', () => {
  assert.equal(resolveEmbedLocation(), 'us-central1');
  assert.equal(resolveEmbedLocation(null, null), 'us-central1');
  assert.equal(resolveEmbedLocation('', '   '), 'us-central1');

  // 'global' (büyük/küçük harf duyarsız) asla döndürülmez
  assert.equal(resolveEmbedLocation('global', null), 'us-central1');
  assert.equal(resolveEmbedLocation('GLOBAL', 'global'), 'us-central1');
  assert.equal(resolveEmbedLocation(' Global ', 'europe-west1'), 'europe-west1');

  // Geçerli bölgesel embedLocation önceliklidir ve trimlenir
  assert.equal(resolveEmbedLocation('  europe-west4  ', 'us-east1'), 'europe-west4');

  // embedLocation geçersizse chatLocation fallback olarak kullanılır
  assert.equal(resolveEmbedLocation('US-CENTRAL1', 'europe-west3'), 'europe-west3');
  assert.equal(resolveEmbedLocation('bad/region', 'us-west1'), 'us-west1');
  assert.equal(resolveEmbedLocation('-invalid', 'asia-northeast1'), 'asia-northeast1');
  assert.equal(resolveEmbedLocation('a'.repeat(64), 'us-east4'), 'us-east4');

  // Her ikisi de geçersizse varsayılana düşer
  assert.equal(resolveEmbedLocation('bad region', 'invalid!'), 'us-central1');
});

test('retrieval 03: sliceSurrogateSafe UTF-16 surrogate çiftini bölmez', () => {
  const sample = 'abc😀def';
  assert.equal(sliceSurrogateSafe(sample, 10), sample);
  assert.equal(sliceSurrogateSafe(sample, 4), 'abc');
  assert.equal(sliceSurrogateSafe(sample, 5), 'abc😀');
  assert.equal(sliceSurrogateSafe('😀', 1), '');
  assert.equal(sliceSurrogateSafe(sample, 0), '');
  assert.equal(hasUnpairedSurrogate(sliceSurrogateSafe(sample, 4)), false);
});

test('retrieval 04: buildVertexEmbedRequest doğrulama, 6000 sınırı ve title kuralları', () => {
  assert.throws(() => buildVertexEmbedRequest('', 'RETRIEVAL_QUERY'), /boş olamaz/);
  assert.throws(() => buildVertexEmbedRequest('   \n\t  ', 'RETRIEVAL_DOCUMENT'), /boş olamaz/);

  // 6000 karakter sınırında surrogate çifti bölünmez
  const boundaryText = `${'a'.repeat(5999)}😀devamı`;
  const boundedReq = buildVertexEmbedRequest(boundaryText, 'RETRIEVAL_QUERY') as {
    instances: Array<{ content: string; task_type: string; title?: string }>;
    parameters: { outputDimensionality: number; autoTruncate: boolean };
  };
  assert.equal(boundedReq.instances[0].content.length, 5999);
  assert.equal(hasUnpairedSurrogate(boundedReq.instances[0].content), false);
  assert.equal(boundedReq.instances[0].task_type, 'RETRIEVAL_QUERY');
  assert.equal(boundedReq.parameters.outputDimensionality, 768);
  assert.equal(boundedReq.parameters.autoTruncate, true);

  // RETRIEVAL_QUERY ile title ASLA eklenmez
  const queryWithTitle = buildVertexEmbedRequest('yedekleme planı nedir?', 'RETRIEVAL_QUERY', {
    title: 'Bu başlık gönderilmemeli',
  }) as { instances: Array<Record<string, unknown>> };
  assert.equal('title' in queryWithTitle.instances[0], false);

  // RETRIEVAL_DOCUMENT ile title eklenir (max 200 karakter, surrogate-safe)
  const docTitle = `${'B'.repeat(199)}🚀ek`;
  const docReq = buildVertexEmbedRequest('  Belge içeriği  ', 'RETRIEVAL_DOCUMENT', {
    title: `  ${docTitle}  `,
    outputDimensionality: 256,
  }) as {
    instances: Array<{ content: string; task_type: string; title?: string }>;
    parameters: { outputDimensionality: number; autoTruncate: boolean };
  };
  assert.equal(docReq.instances[0].content, 'Belge içeriği');
  assert.equal(docReq.instances[0].task_type, 'RETRIEVAL_DOCUMENT');
  assert.equal(docReq.instances[0].title, 'B'.repeat(199));
  assert.equal(hasUnpairedSurrogate(docReq.instances[0].title ?? ''), false);
  assert.equal(docReq.parameters.outputDimensionality, 256);

  // Boş title RETRIEVAL_DOCUMENT ile eklenmez
  const docEmptyTitle = buildVertexEmbedRequest('İçerik', 'RETRIEVAL_DOCUMENT', {
    title: '   ',
  }) as { instances: Array<Record<string, unknown>> };
  assert.equal('title' in docEmptyTitle.instances[0], false);
});

test('retrieval 05: normalizeVector ve extractVertexEmbedding birim vektör ve hata kontrolleri', () => {
  const unit = normalizeVector([3, -0, 4]);
  assert.equal(unit.length, 3);
  assert.ok(Math.abs(unit[0] - 0.6) < 1e-12);
  assert.equal(Object.is(unit[1], 0), true);
  assert.equal(Object.is(unit[1], -0), false);
  assert.ok(Math.abs(unit[2] - 0.8) < 1e-12);

  const normCheck = Math.sqrt(unit.reduce((acc, v) => acc + v * v, 0));
  assert.ok(Math.abs(normCheck - 1) < 1e-12);

  assert.throws(() => normalizeVector([]), /boş olamaz/);
  assert.throws(() => normalizeVector([1, Number.NaN]), /geçersiz sayı/);
  assert.throws(() => normalizeVector([1, Number.POSITIVE_INFINITY]), /geçersiz sayı/);
  assert.throws(() => normalizeVector([0, 0, 0]), /Sıfır/);
  assert.throws(() => normalizeVector([1e-13, 0]), /Sıfır/);

  const raw768 = Array.from({ length: 768 }, (_, i) => (i === 0 ? 3 : i === 1 ? 4 : 0));
  const extracted = extractVertexEmbedding({ predictions: [{ embeddings: { values: raw768 } }] });
  assert.equal(extracted.length, 768);
  assert.ok(Math.abs(extracted[0] - 0.6) < 1e-12);
  assert.ok(Math.abs(extracted[1] - 0.8) < 1e-12);
  const extractedNorm = Math.sqrt(extracted.reduce((acc, v) => acc + v * v, 0));
  assert.ok(Math.abs(extractedNorm - 1) < 1e-12);

  assert.throws(() => extractVertexEmbedding(null), /geçersiz yanıt/);
  assert.throws(() => extractVertexEmbedding({ predictions: [] }), /predictions/);
  assert.throws(() => extractVertexEmbedding({ predictions: [{}] }), /embeddings\.values/);
  assert.throws(
    () => extractVertexEmbedding({ predictions: [{ embeddings: { values: [1, 2, 3] } }] }),
    /beklenen=768, gelen=3/,
  );
});

test('retrieval 06: formatPgVector 768 boyut, -0 temizliği ve boyut hatası', () => {
  const vec = Array.from({ length: 768 }, (_, i) => {
    if (i === 0) return -0;
    if (i === 1) return -1e-10; // toFixed(7) -> -0.0000000 -> '0'
    if (i === 2) return 0.5;
    if (i === 3) return 1e-8; // bilimsel gösterim yok, '0' olur
    if (i === 4) return -0.1234567;
    return 0;
  });
  const pg = formatPgVector(vec);
  assert.ok(pg.startsWith('[') && pg.endsWith(']'));
  assert.ok(!pg.includes('e-'));
  assert.ok(!pg.includes('-0,'));
  const parts = pg.slice(1, -1).split(',');
  assert.equal(parts.length, 768);
  assert.equal(parts[0], '0');
  assert.equal(parts[1], '0');
  assert.equal(parts[2], '0.5');
  assert.equal(parts[3], '0');
  assert.equal(parts[4], '-0.1234567');

  assert.throws(() => formatPgVector([0.1, 0.2]), /hatalı/);
  assert.throws(
    () => formatPgVector([Number.NaN, ...new Array(767).fill(0)]),
    /geçersiz sayı/,
  );
});

test('retrieval 07: buildNoteEmbeddingText biçimlendirme ve 3000 karakter sınırı', () => {
  const formatted = buildNoteEmbeddingText({
    title: '  Yedekleme Politikası  ',
    aliases: ['yedek', '  ', 'snapshot'],
    tags: ['altyapı', 'ops'],
    body: '  Her gece saat 03:00 UTC tarihinde otomatik anlık görüntü alınır.  ',
  });
  assert.equal(
    formatted,
    [
      'Yedekleme Politikası',
      'Diğer adlar: yedek, snapshot',
      'Etiketler: altyapı, ops',
      'Her gece saat 03:00 UTC tarihinde otomatik anlık görüntü alınır.',
    ].join('\n'),
  );

  // Boş alias ve etiket listeleri atlanır
  const minimal = buildNoteEmbeddingText({
    title: 'Kısa Not',
    aliases: ['  '],
    tags: null,
    body: 'Sadece gövde.',
  });
  assert.equal(minimal, 'Kısa Not\nSadece gövde.');

  // 3000 karakter sınırı surrogate çiftini bölmez
  const longNote = buildNoteEmbeddingText({
    title: 'Başlık',
    body: `${'X'.repeat(2992)}🎉sonu`,
  });
  assert.ok(longNote.length <= 3000);
  assert.equal(hasUnpairedSurrogate(longNote), false);
});

test('retrieval 08: rrfFuse iki kanalda eşleşen notu tek kanalda eşleşenden öne çıkarır', () => {
  const lexical = [
    { id: 'only-lex', title: 'Sadece Sözcüksel' },
    { id: 'both', title: 'Her İki Kanal' },
  ];
  const semantic = [
    { id: 'only-sem', title: 'Sadece Anlamsal', similarity: 0.92 },
    { id: 'both', title: 'Her İki Kanal', similarity: 0.78 },
  ];

  const fused = rrfFuse(lexical, semantic);
  assert.equal(fused[0].id, 'both');
  assert.equal(fused[0].lexRank, 2);
  assert.equal(fused[0].semRank, 2);
  assert.ok(Math.abs(fused[0].rrfScore - (1 / 62 + 1 / 62)) < 1e-12);
  assert.equal(fused[1].id, 'only-lex');
  assert.equal(fused[1].semRank, undefined);
  assert.equal(fused[2].id, 'only-sem');
  assert.equal(fused[2].lexRank, undefined);
});

test('retrieval 09: rrfFuse Türkçe paraphrase senaryosu (sıfır ortak kelime, sadece anlamsal eşik >= 0.55)', () => {
  const fused = rrfFuse(
    [],
    [
      { id: 'note-backup', title: 'Veritabanı Anlık Görüntü', similarity: 0.68 },
      { id: 'note-noise', title: 'Alakasız Not', similarity: 0.42 },
    ],
  );
  assert.equal(fused.length, 1);
  assert.equal(fused[0].id, 'note-backup');
  assert.equal(fused[0].semRank, 1);
  assert.equal(fused[0].lexRank, undefined);
});

test('retrieval 10: rrfFuse alakasız sorguda similarity < minSimilarity ise [] döner (abstain)', () => {
  const fused = rrfFuse(
    [],
    [
      { id: 'n1', title: 'Not 1', similarity: 0.549 },
      { id: 'n2', title: 'Not 2', similarity: 0.21 },
      { id: 'n3', title: 'Not 3', similarity: Number.NaN },
    ],
  );
  assert.deepEqual(fused, []);
});

test('retrieval 11: rrfFuse aliasHit boost ve updatedAt eşitlik bozma', () => {
  const boosted = rrfFuse(
    [
      { id: 'plain', title: 'Düz Not', aliasHit: false, updatedAt: '2026-12-01T00:00:00Z' },
      { id: 'aliased', title: 'Takma Adlı Not', aliasHit: true, updatedAt: '2026-11-01T00:00:00Z' },
    ],
    [],
  );
  // 1/61 ≈ 0.01639, 1/62 + 0.015 ≈ 0.03113 -> aliased öne geçer
  assert.equal(boosted[0].id, 'aliased');
  assert.ok(Math.abs(boosted[0].rrfScore - (1 / 62 + ALIAS_RRF_BOOST)) < 1e-12);

  // Eşit rrfScore durumunda daha yeni updatedAt öne geçer
  const tieBroken = rrfFuse(
    [{ id: 'older', updatedAt: '2026-01-01T00:00:00Z' }],
    [{ id: 'newer', similarity: 0.8, updatedAt: '2026-06-01T00:00:00Z' }],
  );
  assert.equal(tieBroken[0].id, 'newer');
  assert.equal(tieBroken[1].id, 'older');
});
