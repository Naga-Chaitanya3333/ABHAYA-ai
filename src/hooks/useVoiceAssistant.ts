import { useCallback, useEffect, useRef, useState } from 'react';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function useVoiceAssistant(bcp47: string) {
  const isSttSupported = Boolean(getSpeechRecognitionCtor());
  const isTtsSupported =
    typeof window !== 'undefined' && typeof window.speechSynthesis !== 'undefined';

  const [isListening, setIsListening] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [voiceError, setVoiceError] = useState('');
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const finalCallbackRef = useRef<((text: string) => void) | null>(null);

  const stopListening = useCallback(() => {
    try {
      recognitionRef.current?.stop();
    } catch {
      // ignore if already stopped
    }
    setIsListening(false);
  }, []);

  const stopSpeaking = useCallback(() => {
    if (isTtsSupported) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore synthesis cancel errors
      }
    }
    setSpeakingMessageId(null);
  }, [isTtsSupported]);

  // Clean up on unmount or language change
  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.abort();
      } catch {
        // ignore
      }
      if (typeof window !== 'undefined' && typeof window.speechSynthesis !== 'undefined') {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  useEffect(() => {
    stopSpeaking();
    if (isListening) {
      stopListening();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bcp47]);

  const startListening = useCallback(
    (onFinalText: (text: string) => void) => {
      setVoiceError('');
      const Ctor = getSpeechRecognitionCtor();
      if (!Ctor) {
        setVoiceError(
          'Voice input is not supported in this browser. Please type your message below.'
        );
        return;
      }

      stopSpeaking();
      finalCallbackRef.current = onFinalText;

      try {
        recognitionRef.current?.abort();
      } catch {
        // ignore
      }

      const recognition = new Ctor();
      recognition.lang = bcp47 || 'en-IN';
      recognition.continuous = false;
      recognition.interimResults = true;

      recognition.onresult = (event) => {
        let interim = '';
        let finalChunk = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const result = event.results[i];
          const text = result[0]?.transcript ?? '';
          if (result.isFinal) {
            finalChunk += text;
          } else {
            interim += text;
          }
        }
        setInterimTranscript(interim.trim());
        if (finalChunk.trim()) {
          setInterimTranscript('');
          finalCallbackRef.current?.(finalChunk.trim());
        }
      };

      recognition.onerror = (event) => {
        setIsListening(false);
        setInterimTranscript('');
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          setVoiceError(
            'Microphone permission was denied. Allow microphone access or type your message instead.'
          );
        } else if (event.error === 'no-speech') {
          setVoiceError('No speech detected. Try speaking closer to the mic or type below.');
        } else if (event.error === 'network') {
          setVoiceError('Voice recognition needs internet access. You can type your message anytime.');
        } else if (event.error === 'language-not-supported') {
          setVoiceError(
            'Your browser does not support voice input for this language yet. Typing works in all languages.'
          );
        } else {
          setVoiceError('Voice input paused. Please try again or type your message.');
        }
      };

      recognition.onend = () => {
        setIsListening(false);
        setInterimTranscript('');
      };

      recognitionRef.current = recognition;
      try {
        recognition.start();
        setIsListening(true);
      } catch {
        setIsListening(false);
        setVoiceError('Could not start microphone. Please type your message below.');
      }
    },
    [bcp47, stopSpeaking]
  );

  const speakText = useCallback(
    (messageId: string, text: string) => {
      if (!isTtsSupported) {
        setVoiceError('Read-aloud audio is not supported in this browser.');
        return;
      }

      if (speakingMessageId === messageId) {
        stopSpeaking();
        return;
      }

      setVoiceError('');
      try {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = bcp47 || 'en-IN';
        utterance.rate = 0.96;

        const voices = window.speechSynthesis.getVoices();
        const langPrefix = (bcp47 || 'en-IN').toLowerCase().split('-')[0];
        const exactMatch = voices.find((v) => v.lang.toLowerCase() === (bcp47 || '').toLowerCase());
        const prefixMatch = voices.find((v) => v.lang.toLowerCase().startsWith(langPrefix));
        if (exactMatch) utterance.voice = exactMatch;
        else if (prefixMatch) utterance.voice = prefixMatch;

        utterance.onend = () => setSpeakingMessageId(null);
        utterance.onerror = () => setSpeakingMessageId(null);

        setSpeakingMessageId(messageId);
        window.speechSynthesis.speak(utterance);
      } catch {
        setSpeakingMessageId(null);
        setVoiceError('Could not play voice reply. Full text is shown on screen.');
      }
    },
    [bcp47, isTtsSupported, speakingMessageId, stopSpeaking]
  );

  return {
    isSttSupported,
    isTtsSupported,
    isListening,
    interimTranscript,
    voiceError,
    clearVoiceError: () => setVoiceError(''),
    speakingMessageId,
    startListening,
    stopListening,
    speakText,
    stopSpeaking,
  };
}
