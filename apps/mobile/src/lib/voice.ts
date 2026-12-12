// Mobil ses kaydı (expo-audio) ve transkripsiyon Edge Function çağrısı
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Platform } from 'react-native';
import { useFocusEffect } from 'expo-router';
import {
  MAX_RECORDING_MS,
  MIN_RECORDING_MS,
  SUPABASE_PUBLISHABLE_KEY,
  SUPABASE_URL,
  type TranscribeContext,
} from '@derinchat/core';
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
} from 'expo-audio';
import { File, UploadType, type UploadTask } from 'expo-file-system';
import { errText, supabase } from './supabase';

export type MobileVoiceState = 'idle' | 'recording' | 'transcribing';

const ELAPSED_INTERVAL_MS = 200;
const TRANSCRIBE_TIMEOUT_MS = 50_000;

/** Mobil cihazda mikrofon kaydı alıp `/functions/v1/transcribe` üzerinden Türkçe metne çeviren React hook'u */
export function useMobileVoiceRecorder(opts: {
  context: TranscribeContext;
  onResult: (text: string) => void;
  disabled?: boolean;
}): {
  state: MobileVoiceState;
  elapsedMs: number;
  start: () => Promise<void>;
  stop: () => Promise<void>;
  cancel: () => void;
} {
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const [state, setState] = useState<MobileVoiceState>('idle');
  const [elapsedMs, setElapsedMs] = useState(0);

  const recorderRef = useRef(recorder);
  recorderRef.current = recorder;

  const sessionIdRef = useRef(0);
  const stateRef = useRef<MobileVoiceState>('idle');
  const startingRef = useRef(false);
  const stoppingRef = useRef(false);
  const mountedRef = useRef(true);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const startedAtRef = useRef(0);
  const maxStopRef = useRef(false);
  const onResultRef = useRef(opts.onResult);
  onResultRef.current = opts.onResult;

  const setVoiceState = useCallback((next: MobileVoiceState) => {
    stateRef.current = next;
    if (mountedRef.current) {
      setState(next);
    }
  }, []);

  const stopTimerAndAudioMode = useCallback(() => {
    if (intervalRef.current !== null) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    void setAudioModeAsync({ allowsRecording: false }).catch(() => {});
  }, []);

  const transcribeUri = useCallback(
    async (uri: string, context: TranscribeContext, sid: number) => {
      if (!mountedRef.current || sessionIdRef.current !== sid) return;
      setVoiceState('transcribing');

      let controller: AbortController | null = null;
      let timeoutId: ReturnType<typeof setTimeout> | null = null;
      let uploadTask: UploadTask | null = null;
      let timedOut = false;

      try {
        const { data } = await supabase.auth.getSession();
        const token = data.session?.access_token;
        if (!mountedRef.current || sessionIdRef.current !== sid) return;
        if (!token) {
          Alert.alert('Hata', 'Oturum bulunamadı.');
          return;
        }

        const baseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL || SUPABASE_URL;
        const apiKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY || SUPABASE_PUBLISHABLE_KEY;

        controller = new AbortController();
        abortRef.current = controller;
        timeoutId = setTimeout(() => {
          timedOut = true;
          controller?.abort();
        }, TRANSCRIBE_TIMEOUT_MS);

        let json: { text?: unknown } | null = null;
        if (Platform.OS === 'web') {
          const formData = new FormData();
          const audioBlob = await (await fetch(uri, { signal: controller.signal })).blob();
          if (!mountedRef.current || sessionIdRef.current !== sid) return;
          formData.append('audio', audioBlob, 'voice.webm');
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

          if (!mountedRef.current || sessionIdRef.current !== sid) return;

          const parsedJson = (await res.json().catch(() => null)) as { text?: unknown; error?: unknown } | null;
          if (!mountedRef.current || sessionIdRef.current !== sid) return;

          if (!res.ok) {
            const msg =
              typeof parsedJson?.error === 'string' && parsedJson.error.trim()
                ? parsedJson.error.trim()
                : 'Ses metne çevrilemedi. Biraz sonra tekrar dene.';
            Alert.alert('Ses çevrilemedi', msg);
            return;
          }
          json = parsedJson;
        } else {
          // React Native FormData Android'de local file URI objelerini reddettiği için native multipart yükleme kullan.
          const audioFile = new File(uri);
          uploadTask = audioFile.createUploadTask(`${baseUrl}/functions/v1/transcribe`, {
            httpMethod: 'POST',
            uploadType: UploadType.MULTIPART,
            fieldName: 'audio',
            mimeType: 'audio/mp4',
            parameters: { context },
            headers: {
              Authorization: `Bearer ${token}`,
              apikey: apiKey,
            },
            signal: controller.signal,
          });
          const result = await uploadTask.uploadAsync();
          if (!mountedRef.current || sessionIdRef.current !== sid) return;

          let parsedJson: { text?: unknown; error?: unknown } | null = null;
          try {
            parsedJson = result.body ? (JSON.parse(result.body) as { text?: unknown; error?: unknown }) : null;
          } catch {
            parsedJson = null;
          }

          if (result.status < 200 || result.status >= 300) {
            const msg =
              typeof parsedJson?.error === 'string' && parsedJson.error.trim()
                ? parsedJson.error.trim()
                : 'Ses metne çevrilemedi. Biraz sonra tekrar dene.';
            Alert.alert('Ses çevrilemedi', msg);
            return;
          }
          json = parsedJson;
        }

        const clean = typeof json?.text === 'string' ? json.text.trim() : '';
        if (!clean) {
          Alert.alert('Konuşma anlaşılamadı', 'Konuşma anlaşılamadı, lütfen tekrar dene.');
          return;
        }

        onResultRef.current(clean);
      } catch (err) {
        if (!mountedRef.current || sessionIdRef.current !== sid) return;
        if ((err as { name?: string } | null)?.name === 'AbortError' || controller?.signal.aborted) {
          if (timedOut) {
            Alert.alert('Zaman aşımı', 'Ses tanıma zaman aşımına uğradı. Tekrar dene.');
          }
          return;
        }
        Alert.alert('Ses çevrilemedi', errText(err));
      } finally {
        if (timeoutId !== null) {
          clearTimeout(timeoutId);
        }
        try {
          uploadTask?.release();
        } catch {}
        if (controller && abortRef.current === controller) {
          abortRef.current = null;
        }
        if (mountedRef.current && sessionIdRef.current === sid) {
          setVoiceState('idle');
          setElapsedMs(0);
        }
      }
    },
    [setVoiceState],
  );

  const stop = useCallback(async () => {
    if (stateRef.current !== 'recording' || stoppingRef.current) return;

    const sid = sessionIdRef.current;
    stoppingRef.current = true;
    const duration = Date.now() - startedAtRef.current;

    try {
      await recorderRef.current.stop();
    } catch {
      // yoksay
    } finally {
      if (sessionIdRef.current === sid) {
        stoppingRef.current = false;
      }
    }

    stopTimerAndAudioMode();

    if (!mountedRef.current || sessionIdRef.current !== sid) return;

    const uri = recorderRef.current.uri;

    if (duration < MIN_RECORDING_MS) {
      setVoiceState('idle');
      setElapsedMs(0);
      Alert.alert('Kayıt çok kısa', 'Lütfen biraz daha uzun konuş.');
      return;
    }

    if (!uri) {
      setVoiceState('idle');
      setElapsedMs(0);
      Alert.alert('Hata', 'Ses kaydı alınamadı.');
      return;
    }

    await transcribeUri(uri, opts.context, sid);
  }, [opts.context, setVoiceState, stopTimerAndAudioMode, transcribeUri]);

  const stopRef = useRef(stop);
  stopRef.current = stop;

  const start = useCallback(async () => {
    if (opts.disabled || startingRef.current || stateRef.current !== 'idle') return;

    const sid = ++sessionIdRef.current;
    startingRef.current = true;
    maxStopRef.current = false;

    try {
      const perm = await requestRecordingPermissionsAsync();
      if (!mountedRef.current || sessionIdRef.current !== sid) {
        if (sessionIdRef.current === sid) startingRef.current = false;
        return;
      }
      if (!perm.granted) {
        startingRef.current = false;
        Alert.alert(
          'Mikrofon izni gerekli',
          'Sesle yazabilmek için Ayarlar üzerinden mikrofon izni vermelisin.',
        );
        return;
      }

      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      if (!mountedRef.current || sessionIdRef.current !== sid) {
        if (!mountedRef.current) {
          void setAudioModeAsync({ allowsRecording: false }).catch(() => {});
        }
        if (sessionIdRef.current === sid) startingRef.current = false;
        return;
      }

      await recorderRef.current.prepareToRecordAsync();
      if (!mountedRef.current || sessionIdRef.current !== sid) {
        if (!mountedRef.current) {
          void setAudioModeAsync({ allowsRecording: false }).catch(() => {});
        }
        if (sessionIdRef.current === sid) startingRef.current = false;
        return;
      }

      recorderRef.current.record();
      startedAtRef.current = Date.now();
      startingRef.current = false;
      setVoiceState('recording');
      if (mountedRef.current) {
        setElapsedMs(0);
      }

      intervalRef.current = setInterval(() => {
        if (!mountedRef.current || sessionIdRef.current !== sid || stateRef.current !== 'recording') {
          return;
        }
        const elapsed = Date.now() - startedAtRef.current;
        setElapsedMs(elapsed);
        if (elapsed >= MAX_RECORDING_MS && !maxStopRef.current) {
          maxStopRef.current = true;
          void stopRef.current();
        }
      }, ELAPSED_INTERVAL_MS);
    } catch (err) {
      void setAudioModeAsync({ allowsRecording: false }).catch(() => {});
      if (sessionIdRef.current === sid) {
        startingRef.current = false;
        setVoiceState('idle');
        if (mountedRef.current) {
          setElapsedMs(0);
          Alert.alert('Mikrofon hatası', errText(err));
        }
      }
    }
  }, [opts.disabled, setVoiceState]);

  const cancel = useCallback(() => {
    sessionIdRef.current += 1;
    startingRef.current = false;
    stoppingRef.current = false;
    stopTimerAndAudioMode();
    if (recorderRef.current.isRecording) {
      void recorderRef.current.stop().catch(() => {});
    }
    abortRef.current?.abort();
    abortRef.current = null;
    setVoiceState('idle');
    if (mountedRef.current) {
      setElapsedMs(0);
    }
  }, [setVoiceState, stopTimerAndAudioMode]);

  useFocusEffect(
    useCallback(() => {
      return () => {
        if (stateRef.current !== 'idle' || startingRef.current) {
          cancel();
        }
      };
    }, [cancel]),
  );

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      sessionIdRef.current += 1;
      stopTimerAndAudioMode();
      if (recorderRef.current.isRecording) {
        void recorderRef.current.stop().catch(() => {});
      }
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, [stopTimerAndAudioMode]);

  return {
    state,
    elapsedMs,
    start,
    stop,
    cancel,
  };
}
