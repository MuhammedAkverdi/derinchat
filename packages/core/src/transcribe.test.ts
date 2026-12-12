import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ALLOWED_AUDIO_MIMES,
  MAX_AUDIO_BYTES,
  MAX_RECORDING_MS,
  MIN_RECORDING_MS,
  buildTranscribePrompt,
  buildVertexTranscribeRequest,
  bytesToBase64,
  cleanTranscriptText,
  formatRecordingTime,
  mergeTranscriptIntoInput,
  normalizeAudioMime,
  normalizeTranscribeContext,
} from './transcribe.ts';

describe('transcribe sabitleri ve normalizeTranscribeContext', () => {
  it('sabit değerler beklenen sınırlara sahiptir', () => {
    assert.equal(MAX_AUDIO_BYTES, 6 * 1024 * 1024);
    assert.equal(MAX_RECORDING_MS, 120_000);
    assert.equal(MIN_RECORDING_MS, 500);
    assert.deepEqual(ALLOWED_AUDIO_MIMES, [
      'audio/webm',
      'audio/mp4',
      'audio/ogg',
      'audio/wav',
      'audio/mpeg',
      'audio/aac',
    ]);
  });

  it('geçerli bağlamları korur, diğerlerini ai_chat döndürür', () => {
    assert.equal(normalizeTranscribeContext('ai_chat'), 'ai_chat');
    assert.equal(normalizeTranscribeContext('channel'), 'channel');
    assert.equal(normalizeTranscribeContext('todo'), 'todo');
    assert.equal(normalizeTranscribeContext('unknown'), 'ai_chat');
    assert.equal(normalizeTranscribeContext(''), 'ai_chat');
    assert.equal(normalizeTranscribeContext(null), 'ai_chat');
    assert.equal(normalizeTranscribeContext(undefined), 'ai_chat');
    assert.equal(normalizeTranscribeContext(42), 'ai_chat');
  });
});

describe('normalizeAudioMime', () => {
  it('parametreleri ayırır ve izin verilen MIME türlerini döndürür', () => {
    assert.equal(normalizeAudioMime('audio/webm;codecs=opus'), 'audio/webm');
    assert.equal(normalizeAudioMime('  AUDIO/OGG ; codecs=vorbis '), 'audio/ogg');
    assert.equal(normalizeAudioMime('audio/aac'), 'audio/aac');
  });

  it('eşanlamlı MIME türlerini kanonik biçime eşler', () => {
    assert.equal(normalizeAudioMime('audio/x-m4a'), 'audio/mp4');
    assert.equal(normalizeAudioMime('audio/m4a; charset=binary'), 'audio/mp4');
    assert.equal(normalizeAudioMime('audio/mp4a-latm'), 'audio/mp4');
    assert.equal(normalizeAudioMime('audio/x-wav'), 'audio/wav');
    assert.equal(normalizeAudioMime('audio/wave'), 'audio/wav');
    assert.equal(normalizeAudioMime('audio/mp3'), 'audio/mpeg');
    assert.equal(normalizeAudioMime('video/webm;codecs=vp8,opus'), 'audio/webm');
  });

  it('desteklenmeyen veya boş değerler için null döndürür', () => {
    assert.equal(normalizeAudioMime('application/pdf'), null);
    assert.equal(normalizeAudioMime('text/plain'), null);
    assert.equal(normalizeAudioMime(''), null);
    assert.equal(normalizeAudioMime('   '), null);
    assert.equal(normalizeAudioMime(null), null);
    assert.equal(normalizeAudioMime(undefined), null);
  });
});

describe('bytesToBase64', () => {
  it('boş dizi için boş metin döndürür', () => {
    assert.equal(bytesToBase64(new Uint8Array(0)), '');
  });

  it('ASCII ve Türkçe UTF-8 metinleri doğru dönüştürür', () => {
    const encoder = new TextEncoder();
    const asciiBytes = encoder.encode('DerinChat');
    assert.equal(bytesToBase64(asciiBytes), Buffer.from('DerinChat', 'utf8').toString('base64'));

    const turkishText = 'Merhaba şğüöçıİ Dünya!';
    const trBytes = encoder.encode(turkishText);
    const b64 = bytesToBase64(trBytes);
    assert.equal(Buffer.from(b64, 'base64').toString('utf8'), turkishText);
  });

  it('100 KB (100_000 byte) büyük buffer ile stack overflow olmadan yuvarlak gidiş-dönüş yapar', () => {
    const size = 100_000;
    const bytes = new Uint8Array(size);
    for (let i = 0; i < size; i++) {
      bytes[i] = (i * 31 + 7) & 0xff;
    }

    const base64 = bytesToBase64(bytes);
    const decoded = Buffer.from(base64, 'base64');
    assert.equal(decoded.length, size);
    assert.deepEqual(new Uint8Array(decoded), bytes);
  });
});

describe('buildTranscribePrompt ve buildVertexTranscribeRequest', () => {
  it('bağlama göre doğru sistem yönergelerini üretir', () => {
    const aiPrompt = buildTranscribePrompt('ai_chat');
    assert.match(aiPrompt, /__EMPTY__/);
    assert.match(aiPrompt, /ASLA cevap verme/);
    assert.doesNotMatch(aiPrompt, /@derinai/);
    assert.doesNotMatch(aiPrompt, /görev cümlesi/);

    const channelPrompt = buildTranscribePrompt('channel');
    assert.match(channelPrompt, /@derinai/);
    assert.match(channelPrompt, /DerinAI/);

    const todoPrompt = buildTranscribePrompt('todo');
    assert.match(todoPrompt, /tek satırlık/i);
    assert.match(todoPrompt, /madde işareti/);
  });

  it('includeThinking true ve false seçenekleriyle Vertex AI isteği oluşturur', () => {
    const withThinking = buildVertexTranscribeRequest('QUJD', 'audio/webm', 'channel', true) as {
      systemInstruction: { parts: Array<{ text: string }> };
      contents: Array<{
        role: string;
        parts: Array<{ inlineData?: { mimeType: string; data: string }; text?: string }>;
      }>;
      generationConfig: {
        temperature: number;
        thinkingConfig?: { thinkingLevel: string };
      };
    };

    assert.match(withThinking.systemInstruction.parts[0].text, /@derinai/);
    assert.equal(withThinking.contents[0].role, 'user');
    assert.deepEqual(withThinking.contents[0].parts[0], {
      inlineData: { mimeType: 'audio/webm', data: 'QUJD' },
    });
    assert.equal(
      withThinking.contents[0].parts[1].text,
      'Bu ses kaydını yönergeye göre Türkçe metne çevir.',
    );
    assert.equal(withThinking.generationConfig.temperature, 0.1);
    assert.deepEqual(withThinking.generationConfig.thinkingConfig, { thinkingLevel: 'LOW' });

    const withoutThinking = buildVertexTranscribeRequest('QUJD', 'audio/mp4', 'ai_chat', false) as {
      generationConfig: Record<string, unknown>;
    };
    assert.equal(withoutThinking.generationConfig.temperature, 0.1);
    assert.equal('thinkingConfig' in withoutThinking.generationConfig, false);
  });
});

describe('cleanTranscriptText', () => {
  it('boş ve __EMPTY__ belirteçlerini boş metne indirger', () => {
    assert.equal(cleanTranscriptText('', 'ai_chat'), '');
    assert.equal(cleanTranscriptText('   ', 'ai_chat'), '');
    assert.equal(cleanTranscriptText('__EMPTY__', 'ai_chat'), '');
    assert.equal(cleanTranscriptText('__empty__.', 'channel'), '');
    assert.equal(cleanTranscriptText('"__EMPTY__."', 'todo'), '');
    assert.equal(cleanTranscriptText('```\n__EMPTY__\n```', 'ai_chat'), '');
  });

  it('markdown kod çitlerini, dıştaki tırnakları temizler ve Türkçe karakterleri korur', () => {
    assert.equal(
      cleanTranscriptText('```text\nŞişli, Güngören, Üsküdar, Ödemiş, Çanakkale, Iğdır, İstanbul.\n```', 'ai_chat'),
      'Şişli, Güngören, Üsküdar, Ödemiş, Çanakkale, Iğdır, İstanbul.',
    );
    assert.equal(
      cleanTranscriptText('  "Yarın saat 10:00\'da buluşalım."  ', 'channel'),
      "Yarın saat 10:00'da buluşalım.",
    );
    assert.equal(
      cleanTranscriptText("  'Merhaba dünya'  ", 'ai_chat'),
      'Merhaba dünya',
    );
  });

  it('todo bağlamında satır sonlarını ve baştaki madde işaretlerini temizler', () => {
    assert.equal(
      cleanTranscriptText('- Yarın sabah\r\nsüt ve ekmek al', 'todo'),
      'Yarın sabah süt ve ekmek al',
    );
    assert.equal(cleanTranscriptText('* Raporu tamamla', 'todo'), 'Raporu tamamla');
    assert.equal(cleanTranscriptText('• Sunumu güncelle', 'todo'), 'Sunumu güncelle');
    assert.equal(cleanTranscriptText('1. Müşteriyi ara', 'todo'), 'Müşteriyi ara');
    assert.equal(cleanTranscriptText('2) Faturayı öde', 'todo'), 'Faturayı öde');
  });

  it('ai_chat ve channel bağlamında 3+ ardışık boş satırı iki satıra indirger', () => {
    assert.equal(
      cleanTranscriptText('Birinci paragraf.\r\n\r\n\r\n\r\nİkinci paragraf.', 'ai_chat'),
      'Birinci paragraf.\n\nİkinci paragraf.',
    );
    assert.equal(
      cleanTranscriptText('Satır bir\n\n\nSatır iki', 'channel'),
      'Satır bir\n\nSatır iki',
    );
  });
});

describe('mergeTranscriptIntoInput', () => {
  it('boş girdi veya boş transkript durumlarını doğru birleştirir', () => {
    assert.equal(mergeTranscriptIntoInput('Mevcut metin', '   '), 'Mevcut metin');
    assert.equal(mergeTranscriptIntoInput('', 'Yeni metin'), 'Yeni metin');
    assert.equal(mergeTranscriptIntoInput('   ', '  Yeni metin  '), 'Yeni metin');
  });

  it('sonunda boşluk olup olmamasına göre boşluk ekler', () => {
    assert.equal(mergeTranscriptIntoInput('Merhaba ', 'dünya'), 'Merhaba dünya');
    assert.equal(mergeTranscriptIntoInput('Merhaba\n', 'dünya'), 'Merhaba\ndünya');
    assert.equal(mergeTranscriptIntoInput('Merhaba', 'dünya'), 'Merhaba dünya');
  });

  it('maxLength sınırını emoji surrogate çiftini bölmeden uygular', () => {
    const merged = mergeTranscriptIntoInput('Selam', '😀🎉', 7);
    assert.equal(merged, 'Selam ');
    const mergedExact = mergeTranscriptIntoInput('Selam', '😀', 8);
    assert.equal(mergedExact, 'Selam 😀');
  });
});

describe('formatRecordingTime', () => {
  it('milisaniyeyi m:ss biçimine çevirir ve geçersiz değerleri 0:00 yapar', () => {
    assert.equal(formatRecordingTime(0), '0:00');
    assert.equal(formatRecordingTime(9500), '0:09');
    assert.equal(formatRecordingTime(65000), '1:05');
    assert.equal(formatRecordingTime(120000), '2:00');
    assert.equal(formatRecordingTime(-100), '0:00');
    assert.equal(formatRecordingTime(Number.NaN), '0:00');
    assert.equal(formatRecordingTime(Number.POSITIVE_INFINITY), '0:00');
  });
});
