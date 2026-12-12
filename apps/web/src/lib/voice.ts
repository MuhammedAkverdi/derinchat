// Tarayıcı mikrofon kaydı, ses seviyesi ölçümü ve transkripsiyon Edge Function çağrısı
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  MAX_AUDIO_BYTES,
  MAX_RECORDING_MS,
  MIN_RECORDING_MS,
  SUPABASE_PUBLISHABLE_KEY,
  SUPABASE_URL,
  normalizeAudioMime,
  type TranscribeContext,
} from '@derinchat/core';
import { errText, supabase } from './supabase';
import { useToast } from '../components/ui';

export type VoiceState = 'idle' | 'recording' | 'transcribing';

const MIME_CANDIDATES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4',
  'audio/ogg;codecs=opus',
  'audio/ogg',
] as const;

const DEFAULT_LEVELS = Array.from({ length: 12 }, () => 0.16);
const REDUCED_MOTION_LEVELS = [0.24, 0.36, 0.48, 0.38, 0.56, 0.44, 0.52, 0.36, 0.46, 0.3, 0.4, 0.24];
const LEVEL_THROTTLE_MS = 60;
const ELAPSED_INTERVAL_MS = 200;
const TRANSCRIBE_TIMEOUT_MS = 50_000;

function pickRecordingMime(): string | undefined {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return undefined;
  }
  for (const mime of MIME_CANDIDATES) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return undefined;
}

function mimeToExt(mime: string): string {
  if (mime === 'audio/mp4') return 'm4a';
  if (mime === 'audio/ogg') return 'ogg';
  if (mime === 'audio/wav') return 'wav';
  return 'webm';
}

function getMicErrorMessage(err: unknown): string {
  const name = (err as { name?: string } | null)?.name;
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return 'Mikrofon izni reddedildi. Tarayıcı adres çubuğundan izin ver.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'Mikrofon bulunamadı.';
  }
  if (name === 'NotReadableError') {
    return 'Mikrofon başka bir uygulama tarafından kullanılıyor.';
  }
  if (name === 'SecurityError') {
    return 'Mikrofon erişimi güvenlik kısıtı nedeniyle engellendi.';
  }
  if (name === 'OverconstrainedError') {
    return 'Mikrofon ayarları bu cihazda desteklenmiyor.';
  }
  if (name === 'AbortError') {
    return 'Mikrofon başlatılamadı. Tekrar dene.';
  }
  return errText(err);
}

function detachRecorder(rec: MediaRecorder | null) {
  if (!rec) return;
  rec.ondataavailable = null;
  rec.onerror = null;
  rec.onstop = null;
}

/** Ses kaydı alıp `/functions/v1/transcribe` üzerinden Türkçe metne çeviren React hook'u */
export function useVoiceRecorder(opts: {
  context: TranscribeContext;
  onResult: (text: string) => void;
  disabled?: boolean;
}): {
  state: VoiceState;
  elapsedMs: number;
  levels: number[];
  supported: boolean;
  start: () => Promise<void>;
  stop: () => void;
  cancel: () => void;
} {
  const toast = useToast();
  const [state, setState] = useState<VoiceState>('idle');
  const [elapsedMs, setElapsedMs] = useState(0);
  const [levels, setLevels] = useState<number[]>(DEFAULT_LEVELS);

  const stateRef = useRef<VoiceState>('idle');
  const startingRef = useRef(false);
  const mountedRef = useRef(true);
  const canceledRef = useRef(false);
  const maxStopTriggeredRef = useRef(false);
  const sessionIdRef = useRef(0);
  const onResultRef = useRef(opts.onResult);
  onResultRef.current = opts.onResult;

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const intervalRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const startedAtRef = useRef(0);

  const supported =
    typeof window !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof MediaRecorder !== 'undefined';

  const setVoiceState = useCallback((next: VoiceState) => {
    stateRef.current = next;
    if (mountedRef.current) {
      setState(next);
    }
  }, []);

  const cleanupAudio = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (intervalRef.current !== null) {
      window.clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    analyserRef.current = null;
  }, []);

  const stop = useCallback(() => {
    if (stateRef.current !== 'recording') return;
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') {
      try {
        rec.stop();
      } catch {
        cleanupAudio();
        recorderRef.current = null;
        setVoiceState('idle');
      }
    }
  }, [cleanupAudio, setVoiceState]);

  const cancel = useCallback(() => {
    sessionIdRef.current += 1;
    canceledRef.current = true;
    const rec = recorderRef.current;
    detachRecorder(rec);
    if (rec && rec.state !== 'inactive') {
      try {
        rec.stop();
      } catch {
        // yoksay
      }
    }
    recorderRef.current = null;
    cleanupAudio();
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    setVoiceState('idle');
    if (mountedRef.current) {
      setElapsedMs(0);
      setLevels(DEFAULT_LEVELS);
    }
  }, [cleanupAudio, setVoiceState]);

  const transcribeBlob = useCallback(
    async (blob: Blob, mime: string, context: TranscribeContext, sid: number) => {
      if (!mountedRef.current || sessionIdRef.current !== sid) return;
      setVoiceState('transcribing');
      if (mountedRef.current) {
        setLevels(DEFAULT_LEVELS);
      }

      let controller: AbortController | null = null;
      let timeoutId: number | null = null;
      let timedOut = false;

      try {
        const { data } = await supabase.auth.getSession();
        const token = data.session?.access_token;
        if (!mountedRef.current || canceledRef.current || sessionIdRef.current !== sid) return;
        if (!token) {
          toast('Oturum bulunamadı.', 'error');
          return;
        }

        const baseUrl = import.meta.env.VITE_SUPABASE_URL || SUPABASE_URL;
        const apiKey = import.meta.env.VITE_SUPABASE_KEY || SUPABASE_PUBLISHABLE_KEY;

        controller = new AbortController();
        abortRef.current = controller;
        timeoutId = window.setTimeout(() => {
          timedOut = true;
          controller?.abort();
        }, TRANSCRIBE_TIMEOUT_MS);

        const formData = new FormData();
        formData.append('audio', blob, `voice.${mimeToExt(mime)}`);
        formData.append('context', context);

        const res = await fetch(`${baseUrl}/functions/v1/transcribe`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            apikey: apiKey,
          },
          body: formData,
          signal: controller.signal,
        });

        if (!mountedRef.current || canceledRef.current || sessionIdRef.current !== sid) return;

        if (!res.ok) {
          const errJson = (await res.json().catch(() => null)) as { error?: unknown } | null;
          const msg =
            typeof errJson?.error === 'string' && errJson.error.trim()
              ? errJson.error.trim()
              : 'Ses metne çevrilemedi. Biraz sonra tekrar dene.';
          toast(msg, 'error');
          return;
        }

        const json = (await res.json().catch(() => null)) as { text?: unknown } | null;
        if (!mountedRef.current || canceledRef.current || sessionIdRef.current !== sid) return;

        const clean = typeof json?.text === 'string' ? json.text.trim() : '';
        if (!clean) {
          toast('Konuşma anlaşılamadı, tekrar dene.', 'info');
          return;
        }
        onResultRef.current(clean);
      } catch (err) {
        if (!mountedRef.current || canceledRef.current || sessionIdRef.current !== sid) return;
        if ((err as { name?: string } | null)?.name === 'AbortError') {
          if (timedOut) {
            toast('Ses tanıma zaman aşımına uğradı. Tekrar dene.', 'error');
          }
          return;
        }
        toast(errText(err), 'error');
      } finally {
        if (timeoutId !== null) {
          window.clearTimeout(timeoutId);
        }
        if (controller && abortRef.current === controller) {
          abortRef.current = null;
        }
        if (mountedRef.current && sessionIdRef.current === sid) {
          setVoiceState('idle');
          setElapsedMs(0);
          setLevels(DEFAULT_LEVELS);
        }
      }
    },
    [setVoiceState, toast],
  );

  const start = useCallback(async () => {
    if (!supported || opts.disabled || startingRef.current || stateRef.current !== 'idle') {
      return;
    }

    const sid = ++sessionIdRef.current;
    startingRef.current = true;
    canceledRef.current = false;
    maxStopTriggeredRef.current = false;

    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
    } catch (err) {
      startingRef.current = false;
      if (mountedRef.current && sessionIdRef.current === sid) {
        toast(getMicErrorMessage(err), 'error');
      }
      return;
    }

    if (!mountedRef.current || canceledRef.current || sessionIdRef.current !== sid) {
      stream.getTracks().forEach((track) => track.stop());
      startingRef.current = false;
      return;
    }

    streamRef.current = stream;

    const AudioCtx =
      window.AudioContext ??
      (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (AudioCtx) {
      try {
        const ctx = new AudioCtx();
        audioCtxRef.current = ctx;
        if (ctx.state === 'suspended') {
          void ctx.resume().catch(() => {});
        }
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 64;
        source.connect(analyser);
        analyserRef.current = analyser;
      } catch {
        // Ses görselleştirme kurulamasa da kayıt sürmeli
      }
    }

    const preferredMime = pickRecordingMime();
    let recorder: MediaRecorder;
    try {
      recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);
    } catch (err) {
      cleanupAudio();
      startingRef.current = false;
      if (mountedRef.current && sessionIdRef.current === sid) {
        toast(errText(err), 'error');
      }
      return;
    }

    chunksRef.current = [];
    recorderRef.current = recorder;
    startedAtRef.current = Date.now();
    setVoiceState('recording');
    if (mountedRef.current) {
      setElapsedMs(0);
    }
    startingRef.current = false;

    recorder.ondataavailable = (ev) => {
      if (sessionIdRef.current !== sid) return;
      if (ev.data && ev.data.size > 0) {
        chunksRef.current.push(ev.data);
      }
    };

    recorder.onerror = () => {
      detachRecorder(recorder);
      if (sessionIdRef.current !== sid) return;
      cleanupAudio();
      recorderRef.current = null;
      const wasCanceled = canceledRef.current;
      setVoiceState('idle');
      if (mountedRef.current) {
        setElapsedMs(0);
        setLevels(DEFAULT_LEVELS);
        if (!wasCanceled) {
          toast('Ses kaydı sırasında bir hata oluştu.', 'error');
        }
      }
    };

    recorder.onstop = () => {
      detachRecorder(recorder);
      if (sessionIdRef.current !== sid) return;
      cleanupAudio();
      recorderRef.current = null;

      const duration = Date.now() - startedAtRef.current;
      const chunks = chunksRef.current;
      chunksRef.current = [];

      if (!mountedRef.current || canceledRef.current) {
        setVoiceState('idle');
        if (mountedRef.current) {
          setElapsedMs(0);
          setLevels(DEFAULT_LEVELS);
        }
        return;
      }

      if (duration < MIN_RECORDING_MS) {
        toast('Kayıt çok kısa, biraz daha uzun konuş.', 'info');
        setVoiceState('idle');
        setElapsedMs(0);
        setLevels(DEFAULT_LEVELS);
        return;
      }

      const rawMime = recorder.mimeType || preferredMime || 'audio/webm';
      const normalizedMime = normalizeAudioMime(rawMime) ?? 'audio/webm';
      const blob = new Blob(chunks, { type: normalizedMime });

      if (blob.size <= 0) {
        toast('Ses kaydı boş görünüyor, mikrofonu kontrol et.', 'info');
        setVoiceState('idle');
        setElapsedMs(0);
        setLevels(DEFAULT_LEVELS);
        return;
      }

      if (blob.size > MAX_AUDIO_BYTES) {
        toast('Ses kaydı çok büyük (en fazla 6 MB).', 'error');
        setVoiceState('idle');
        setElapsedMs(0);
        setLevels(DEFAULT_LEVELS);
        return;
      }

      void transcribeBlob(blob, normalizedMime, opts.context, sid);
    };

    const reducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (reducedMotion) {
      if (mountedRef.current) {
        setLevels(REDUCED_MOTION_LEVELS);
      }
    } else if (analyserRef.current) {
      const analyser = analyserRef.current;
      const freqData = new Uint8Array(analyser.frequencyBinCount);
      const usableBins = Math.min(analyser.frequencyBinCount, 24);
      const sliceSize = Math.max(1, Math.floor(usableBins / 12));
      let lastRenderAt = 0;

      const tick = (now: number) => {
        if (
          !mountedRef.current ||
          sessionIdRef.current !== sid ||
          stateRef.current !== 'recording' ||
          analyserRef.current !== analyser
        ) {
          return;
        }
        if (now - lastRenderAt >= LEVEL_THROTTLE_MS) {
          lastRenderAt = now;
          analyser.getByteFrequencyData(freqData);
          const nextLevels = Array.from({ length: 12 }, (_, idx) => {
            const startBin = idx * sliceSize;
            let sum = 0;
            for (let b = 0; b < sliceSize; b++) {
              sum += freqData[startBin + b] ?? 0;
            }
            const avg = sum / sliceSize;
            const scaled = 0.12 + (avg / 255) * 0.88;
            return Math.min(1, Math.max(0.12, scaled));
          });
          setLevels(nextLevels);
        }
        rafRef.current = requestAnimationFrame(tick);
      };

      rafRef.current = requestAnimationFrame(tick);
    }

    intervalRef.current = window.setInterval(() => {
      if (!mountedRef.current || sessionIdRef.current !== sid || stateRef.current !== 'recording') return;
      const elapsed = Date.now() - startedAtRef.current;
      setElapsedMs(elapsed);
      if (elapsed >= MAX_RECORDING_MS && !maxStopTriggeredRef.current) {
        maxStopTriggeredRef.current = true;
        toast('Maksimum kayıt süresine (2 dk) ulaşıldı.', 'info');
        stop();
      }
    }, ELAPSED_INTERVAL_MS);

    try {
      recorder.start();
    } catch (err) {
      detachRecorder(recorder);
      cleanupAudio();
      recorderRef.current = null;
      setVoiceState('idle');
      if (mountedRef.current && sessionIdRef.current === sid) {
        setElapsedMs(0);
        setLevels(DEFAULT_LEVELS);
        toast(errText(err), 'error');
      }
    }
  }, [cleanupAudio, opts.context, opts.disabled, setVoiceState, stop, supported, toast, transcribeBlob]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      sessionIdRef.current += 1;
      canceledRef.current = true;
      const rec = recorderRef.current;
      detachRecorder(rec);
      if (rec && rec.state !== 'inactive') {
        try {
          rec.stop();
        } catch {
          // yoksay
        }
      }
      recorderRef.current = null;
      cleanupAudio();
      if (abortRef.current) {
        abortRef.current.abort();
        abortRef.current = null;
      }
    };
  }, [cleanupAudio]);

  return {
    state,
    elapsedMs,
    levels,
    supported,
    start,
    stop,
    cancel,
  };
}
