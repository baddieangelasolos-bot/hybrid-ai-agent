'use client';

import { useEffect, useRef, useState, useCallback } from 'react';

interface VoiceRecognitionEvent extends Event {
  results: SpeechRecognitionResultList;
  resultIndex: number;
}

interface SpeechRecognitionResultList {
  [index: number]: SpeechRecognitionResult;
  length: number;
}

interface SpeechRecognitionResult {
  [index: number]: SpeechRecognitionAlternative;
  length: number;
  isFinal: boolean;
}

interface SpeechRecognitionAlternative {
  transcript: string;
  confidence: number;
}

interface SpeechRecognition extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  maxAlternatives: number;
  onresult: (event: VoiceRecognitionEvent) => void;
  onerror: (event: { error: string }) => void;
  onstart: () => void;
  onend: () => void;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

declare global {
  interface Window {
    SpeechRecognition: new () => SpeechRecognition;
    webkitSpeechRecognition: new () => SpeechRecognition;
  }
}

export function useVoiceRecognition(
  lang: string = 'en-US',
  onText: (text: string) => void,
  onError: (error: string) => void
) {
  const [listening, setListening] = useState(false);
  const [supported, setSupported] = useState(false);
  const recognitionRef = useRef<SpeechRecognition | null>(null);
  const langRef = useRef(lang);

  useEffect(() => {
    langRef.current = lang;
  }, [lang]);

  useEffect(() => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setSupported(false);
      return;
    }
    setSupported(true);

    const recognition = new SpeechRecognition();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = langRef.current;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      setListening(true);
    };

    recognition.onend = () => {
      setListening(false);
    };

    recognition.onerror = (event: { error: string }) => {
      const errorMsg = event.error;
      if (errorMsg !== 'no-speech' && errorMsg !== 'aborted') {
        onError(errorMsg);
      }
      setListening(false);
    };

    recognition.onresult = (event: VoiceRecognitionEvent) => {
      let finalTranscript = '';
      let interimTranscript = '';

      for (let i = event.resultIndex; i < event.results.length; i++) {
        const transcript = event.results[i][0].transcript;
        if (event.results[i].isFinal) {
          finalTranscript += transcript;
        } else {
          interimTranscript += transcript;
        }
      }

      if (finalTranscript) {
        onText(finalTranscript.trim());
      }
    };

    recognitionRef.current = recognition;

    return () => {
      recognition.abort();
    };
  }, [onText, onError]);

  const start = useCallback(() => {
    if (recognitionRef.current && !listening) {
      recognitionRef.current.lang = langRef.current;
      try {
        recognitionRef.current.start();
      } catch (e) {
        // Already started
      }
    }
  }, [listening]);

  const stop = useCallback(() => {
    if (recognitionRef.current && listening) {
      recognitionRef.current.stop();
    }
  }, [listening]);

  const toggle = useCallback(() => {
    if (listening) {
      stop();
    } else {
      start();
    }
  }, [listening, start, stop]);

  return { listening, supported, start, stop, toggle };
}

export function useTextToSpeech(
  voice?: SpeechSynthesisVoice,
  rate: number = 1,
  pitch: number = 1,
  volume: number = 1
) {
  const [speaking, setSpeaking] = useState(false);
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);

  const speak = useCallback((text: string) => {
    if (!('speechSynthesis' in window)) {
      console.warn('Speech synthesis not supported');
      return;
    }

    // Cancel any ongoing speech
    window.speechSynthesis.cancel();

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.voice = voice ?? null;
    utterance.rate = rate;
    utterance.pitch = pitch;
    utterance.volume = volume;

    utterance.onstart = () => setSpeaking(true);
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => setSpeaking(false);

    utteranceRef.current = utterance;
    window.speechSynthesis.speak(utterance);
  }, [voice, rate, pitch, volume]);

  const stop = useCallback(() => {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
    }
  }, []);

  const pause = useCallback(() => {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.pause();
    }
  }, []);

  const resume = useCallback(() => {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.resume();
    }
  }, []);

  return { speaking, speak, stop, pause, resume };
}

export function useVoice(
  settings: {
    engine: 'browser' | 'elevenlabs';
    lang: string;
  },
  onText: (text: string) => void,
  onError: (error: string) => void
) {
  const [busy, setBusy] = useState(false);
  const voiceBase = useRef('');

  const { listening, supported, start, stop, toggle } = useVoiceRecognition(
    settings.lang,
    (text) => {
      onText(text);
    },
    (error) => {
      setBusy(false);
      onError(error);
    }
  );

  const { speaking, speak, stop: stopTTS } = useTextToSpeech();

  const voiceSupported = supported && 'speechSynthesis' in window;

  return {
    listening,
    speaking,
    supported: voiceSupported,
    busy: busy || listening || speaking,
    start: () => {
      setBusy(true);
      start();
    },
    stop: () => {
      stop();
      stopTTS();
      setBusy(false);
    },
    toggle: () => {
      if (listening) {
        stop();
      } else {
        setBusy(true);
        start();
      }
    },
    speak,
    cancel: stopTTS,
  };
}

/** Legacy API for backward compatibility */
let currentUtterance: SpeechSynthesisUtterance | null = null;

export function speak(text: string, options?: { 
  voice?: SpeechSynthesisVoice; 
  rate?: number; 
  pitch?: number; 
  volume?: number;
  lang?: string;
  onEnd?: () => void;
  onError?: (error: string) => void;
}): void {
  if (!('speechSynthesis' in window)) {
    console.warn('Speech synthesis not supported');
    return;
  }
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  if (options?.voice) utterance.voice = options.voice;
  if (options?.rate) utterance.rate = options.rate;
  if (options?.pitch) utterance.pitch = options.pitch;
  if (options?.volume) utterance.volume = options.volume;
  if (options?.lang) utterance.lang = options.lang;
  if (options?.onEnd) utterance.onend = options.onEnd;
  if (options?.onError) utterance.onerror = (e) => options.onError?.(e.error);
  currentUtterance = utterance;
  window.speechSynthesis.speak(utterance);
}

export function stopSpeaking(): void {
  if ('speechSynthesis' in window) {
    window.speechSynthesis.cancel();
    currentUtterance = null;
  }
}