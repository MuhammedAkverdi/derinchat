import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  FEEDBACK_ALLOWED_MIME_TYPES,
  FEEDBACK_BUCKET,
  FEEDBACK_KIND_META,
  FEEDBACK_KINDS,
  FEEDBACK_MAX_ADMIN_NOTE_LEN,
  FEEDBACK_MAX_IMAGE_BYTES,
  FEEDBACK_MAX_MESSAGE_LEN,
  FEEDBACK_MAX_SCREENSHOTS,
  FEEDBACK_MIN_MESSAGE_LEN,
  FEEDBACK_STATUS_META,
  FEEDBACK_STATUSES,
  buildFeedbackStoragePath,
  extensionForFeedbackMime,
  formatFeedbackTodoText,
  normalizeFeedbackMime,
  validateFeedbackImage,
  validateFeedbackMessage,
  validateFeedbackScreenshotCount,
} from './feedback.ts';

describe('feedback sabitleri ve meta tanımları', () => {
  it('sabit değerler beklenen sınırlara sahiptir', () => {
    assert.deepEqual(FEEDBACK_KINDS, ['bug', 'idea', 'other']);
    assert.deepEqual(FEEDBACK_STATUSES, ['open', 'planned', 'done', 'closed']);
    assert.equal(FEEDBACK_MIN_MESSAGE_LEN, 5);
    assert.equal(FEEDBACK_MAX_MESSAGE_LEN, 2000);
    assert.equal(FEEDBACK_MAX_ADMIN_NOTE_LEN, 500);
    assert.equal(FEEDBACK_MAX_SCREENSHOTS, 3);
    assert.equal(FEEDBACK_MAX_IMAGE_BYTES, 5 * 1024 * 1024);
    assert.deepEqual(FEEDBACK_ALLOWED_MIME_TYPES, ['image/png', 'image/jpeg', 'image/webp']);
    assert.equal(FEEDBACK_BUCKET, 'feedback-attachments');
  });

  it('tür ve durum meta sözlükleri tüm değerleri içerir', () => {
    assert.equal(FEEDBACK_KIND_META.bug.label, 'Hata bildir');
    assert.equal(FEEDBACK_KIND_META.bug.shortLabel, 'Hata');
    assert.equal(FEEDBACK_KIND_META.idea.label, 'Yeni fikir');
    assert.equal(FEEDBACK_KIND_META.idea.shortLabel, 'Fikir');
    assert.equal(FEEDBACK_KIND_META.other.label, 'Genel yorum');
    assert.equal(FEEDBACK_KIND_META.other.shortLabel, 'Yorum');

    assert.deepEqual(FEEDBACK_STATUS_META, {
      open: { label: 'Alındı', tone: 'brand' },
      planned: { label: 'Planlandı', tone: 'warn' },
      done: { label: 'Çözüldü', tone: 'ok' },
      closed: { label: 'Kapatıldı', tone: 'neutral' },
    });
  });
});

describe('normalizeFeedbackMime ve extensionForFeedbackMime', () => {
  it('MIME türlerini parametrelerden arındırıp kanonik biçime çevirir', () => {
    assert.equal(normalizeFeedbackMime('image/png'), 'image/png');
    assert.equal(normalizeFeedbackMime('  IMAGE/PNG ; charset=utf-8 '), 'image/png');
    assert.equal(normalizeFeedbackMime('image/jpeg;charset=binary'), 'image/jpeg');
    assert.equal(normalizeFeedbackMime('image/jpg'), 'image/jpeg');
    assert.equal(normalizeFeedbackMime('image/webp; codecs=vp8'), 'image/webp');
  });

  it('boş veya application/octet-stream MIME için dosya adına bakar', () => {
    assert.equal(normalizeFeedbackMime(null, 'ekran.png'), 'image/png');
    assert.equal(normalizeFeedbackMime(undefined, 'FOTO.JPG'), 'image/jpeg');
    assert.equal(normalizeFeedbackMime('', 'foto.jpeg'), 'image/jpeg');
    assert.equal(normalizeFeedbackMime('application/octet-stream', 'goruntu.webp'), 'image/webp');
    assert.equal(
      normalizeFeedbackMime('application/octet-stream; charset=binary', 'klasor/ekran.PNG?token=123#hash'),
      'image/png',
    );
    assert.equal(normalizeFeedbackMime('application/octet-stream', 'dosya.txt'), null);
    assert.equal(normalizeFeedbackMime('', 'uzantisiz'), null);
  });

  it('desteklenmeyen MIME türlerini dosya adı .png olsa bile reddeder', () => {
    assert.equal(normalizeFeedbackMime('image/svg+xml', 'sahte.png'), null);
    assert.equal(normalizeFeedbackMime('image/gif', 'animasyon.png'), null);
    assert.equal(normalizeFeedbackMime('application/pdf', 'belge.jpg'), null);
    assert.equal(normalizeFeedbackMime('text/plain', 'not.webp'), null);
  });

  it('prototip özelliği isimlerini MIME veya uzantı olarak reddeder', () => {
    for (const protoKey of ['constructor', 'toString', 'valueOf', '__proto__']) {
      assert.equal(normalizeFeedbackMime(protoKey), null);
      assert.equal(normalizeFeedbackMime(protoKey, 'dosya.png'), null);
      assert.equal(normalizeFeedbackMime('', `dosya.${protoKey}`), null);
      assert.equal(normalizeFeedbackMime('application/octet-stream', `dosya.${protoKey}`), null);
      assert.deepEqual(
        validateFeedbackImage({ type: protoKey, size: 1024, name: 'dosya.png' }),
        { ok: false, error: 'Yalnızca PNG, JPG veya WebP görselleri eklenebilir.' },
      );
      assert.deepEqual(
        validateFeedbackImage({ type: '', size: 1024, name: `dosya.${protoKey}` }),
        { ok: false, error: 'Yalnızca PNG, JPG veya WebP görselleri eklenebilir.' },
      );
    }
  });

  it('kanonik MIME türleri için doğru uzantıları döndürür, geçersizlerde hata fırlatır', () => {
    assert.equal(extensionForFeedbackMime('image/png'), 'png');
    assert.equal(extensionForFeedbackMime('image/jpeg'), 'jpg');
    assert.equal(extensionForFeedbackMime('image/webp'), 'webp');
    assert.throws(
      () => extensionForFeedbackMime('image/gif' as never),
      /Desteklenmeyen görsel türü: image\/gif/,
    );
    assert.throws(
      () => extensionForFeedbackMime('constructor' as never),
      /Desteklenmeyen görsel türü: constructor/,
    );
  });
});

describe('validateFeedbackMessage', () => {
  it('boş ve 5 karakterden kısa mesajları reddeder', () => {
    assert.deepEqual(validateFeedbackMessage(''), {
      ok: false,
      error: 'En az 5 karakterlik bir açıklama yaz.',
    });
    assert.deepEqual(validateFeedbackMessage('   \n\t  '), {
      ok: false,
      error: 'En az 5 karakterlik bir açıklama yaz.',
    });
    assert.deepEqual(validateFeedbackMessage('  abcd  '), {
      ok: false,
      error: 'En az 5 karakterlik bir açıklama yaz.',
    });
  });

  it('5 ile 2000 karakter arasındaki mesajları kırparak kabul eder', () => {
    assert.deepEqual(validateFeedbackMessage('  12345  '), { ok: true, text: '12345' });
    const exactMax = 'a'.repeat(FEEDBACK_MAX_MESSAGE_LEN);
    assert.deepEqual(validateFeedbackMessage(`  ${exactMax}  `), { ok: true, text: exactMax });
  });

  it('2000 karakterden uzun mesajları reddeder', () => {
    const tooLong = 'a'.repeat(FEEDBACK_MAX_MESSAGE_LEN + 1);
    assert.deepEqual(validateFeedbackMessage(tooLong), {
      ok: false,
      error: 'Açıklama en fazla 2000 karakter olabilir.',
    });
  });
});

describe('validateFeedbackImage', () => {
  it('geçersiz veya 0 byte boyutları reddeder', () => {
    assert.deepEqual(validateFeedbackImage({ type: 'image/png', size: 0 }), {
      ok: false,
      error: 'Görsel dosyası boş veya okunamıyor.',
    });
    assert.deepEqual(validateFeedbackImage({ type: 'image/png', size: -10 }), {
      ok: false,
      error: 'Görsel dosyası boş veya okunamıyor.',
    });
    assert.deepEqual(validateFeedbackImage({ type: 'image/png', size: Number.NaN }), {
      ok: false,
      error: 'Görsel dosyası boş veya okunamıyor.',
    });
    assert.deepEqual(validateFeedbackImage({ type: 'image/png', size: Number.POSITIVE_INFINITY }), {
      ok: false,
      error: 'Görsel dosyası boş veya okunamıyor.',
    });
  });

  it('tam 5 MB kabul eder, 5 MB + 1 byte reddeder', () => {
    assert.deepEqual(
      validateFeedbackImage({ type: 'image/jpg', size: FEEDBACK_MAX_IMAGE_BYTES, name: 'test.jpg' }),
      { ok: true, mime: 'image/jpeg', ext: 'jpg' },
    );
    assert.deepEqual(
      validateFeedbackImage({ type: 'image/png', size: FEEDBACK_MAX_IMAGE_BYTES + 1, name: 'big.png' }),
      { ok: false, error: 'Her ekran görüntüsü en fazla 5 MB olabilir.' },
    );
  });

  it('geçersiz MIME türlerini reddeder ve octet-stream fallback destekler', () => {
    assert.deepEqual(
      validateFeedbackImage({ type: 'image/svg+xml', size: 1024, name: 'fake.png' }),
      { ok: false, error: 'Yalnızca PNG, JPG veya WebP görselleri eklenebilir.' },
    );
    assert.deepEqual(
      validateFeedbackImage({ type: 'application/octet-stream', size: 2048, name: 'photo.webp' }),
      { ok: true, mime: 'image/webp', ext: 'webp' },
    );
  });
});

describe('validateFeedbackScreenshotCount', () => {
  it('negatif veya tam sayı olmayan değerleri reddeder', () => {
    assert.equal(validateFeedbackScreenshotCount(-1, 1).ok, false);
    assert.equal(validateFeedbackScreenshotCount(0, -1).ok, false);
    assert.equal(validateFeedbackScreenshotCount(1.5, 1).ok, false);
    assert.equal(validateFeedbackScreenshotCount(1, Number.NaN).ok, false);
  });

  it('3 görsel sınırını aşan eklemeleri engeller', () => {
    assert.deepEqual(validateFeedbackScreenshotCount(0, 0), { ok: true, allowedToAdd: 0 });
    assert.deepEqual(validateFeedbackScreenshotCount(2, 0), { ok: true, allowedToAdd: 0 });
    assert.deepEqual(validateFeedbackScreenshotCount(2, 1), { ok: true, allowedToAdd: 1 });
    assert.deepEqual(validateFeedbackScreenshotCount(0, 3), { ok: true, allowedToAdd: 3 });

    assert.deepEqual(validateFeedbackScreenshotCount(3, 0), {
      ok: false,
      error: 'En fazla 3 ekran görüntüsü ekleyebilirsin.',
    });
    assert.deepEqual(validateFeedbackScreenshotCount(3, 1), {
      ok: false,
      error: 'En fazla 3 ekran görüntüsü ekleyebilirsin.',
    });
    assert.deepEqual(validateFeedbackScreenshotCount(2, 2), {
      ok: false,
      error: 'En fazla 3 ekran görüntüsü ekleyebilirsin.',
    });
  });
});

describe('buildFeedbackStoragePath', () => {
  it('güvenli segmentlerle beklenen yolu üretir', () => {
    assert.equal(
      buildFeedbackStoragePath('user_123', 'fb-456', 'file_789', 'image/jpeg'),
      'user_123/fb-456/file_789.jpg',
    );
    assert.equal(
      buildFeedbackStoragePath('u1', 'f1', 'img1', 'image/png'),
      'u1/f1/img1.png',
    );
    assert.equal(
      buildFeedbackStoragePath('a'.repeat(64), 'b'.repeat(64), 'c'.repeat(64), 'image/webp'),
      `${'a'.repeat(64)}/${'b'.repeat(64)}/${'c'.repeat(64)}.webp`,
    );
  });

  it('path traversal ve geçersiz karakter içeren segmentlerde hata fırlatır', () => {
    assert.throws(() => buildFeedbackStoragePath('../admin', 'fb1', 'file1', 'image/png'));
    assert.throws(() => buildFeedbackStoragePath('user1', 'fb/../../x', 'file1', 'image/png'));
    assert.throws(() => buildFeedbackStoragePath('user1', 'fb1', 'file\\1', 'image/png'));
    assert.throws(() => buildFeedbackStoragePath('', 'fb1', 'file1', 'image/png'));
    assert.throws(() => buildFeedbackStoragePath('user 1', 'fb1', 'file1', 'image/png'));
    assert.throws(() => buildFeedbackStoragePath('a'.repeat(65), 'fb1', 'file1', 'image/png'));
  });
});

describe('formatFeedbackTodoText', () => {
  it('tür ön ekini ekler ve çok satırlı boşlukları tek satıra indirger', () => {
    assert.equal(
      formatFeedbackTodoText('bug', '  Giriş ekranında\n\n  buton   kayıyor \r\n '),
      '[Hata] Giriş ekranında buton kayıyor',
    );
    assert.equal(
      formatFeedbackTodoText('idea', 'Karanlık tema kısayolu eklensin'),
      '[Fikir] Karanlık tema kısayolu eklensin',
    );
    assert.equal(
      formatFeedbackTodoText('other', 'Genel performans çok iyi'),
      '[Yorum] Genel performans çok iyi',
    );
  });

  it('300 karakter sınırını aşmaz ve taşarsa sonuna … ekler', () => {
    const prefixLen = '[Hata] '.length;
    const exactMessage = 'x'.repeat(300 - prefixLen);
    const exactTodo = formatFeedbackTodoText('bug', exactMessage);
    assert.equal(exactTodo.length, 300);
    assert.equal(exactTodo.endsWith('…'), false);

    const longMessage = 'y'.repeat(400);
    const truncated = formatFeedbackTodoText('idea', longMessage);
    assert.equal(truncated.length, 300);
    assert.equal(truncated.endsWith('…'), true);
    assert.equal(truncated.startsWith('[Fikir] '), true);
  });

  it('300 karakter sınırında emoji surrogate çiftini bölmez', () => {
    const prefixLen = '[Yorum] '.length; // 8
    const body = 'a'.repeat(299 - prefixLen - 1) + '😀' + 'sonrası';
    const formatted = formatFeedbackTodoText('other', body);
    assert.ok(formatted.length <= 300);
    assert.equal(formatted.endsWith('…'), true);
    // Son karakter öncesi yalnız kalmış high-surrogate olmamalı
    const beforeEllipsis = formatted.charCodeAt(formatted.length - 2);
    assert.equal(beforeEllipsis >= 0xD800 && beforeEllipsis <= 0xDBFF, false);
  });
});
