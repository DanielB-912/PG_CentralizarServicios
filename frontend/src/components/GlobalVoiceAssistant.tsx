import { useState, useRef, useEffect, useContext } from 'react';
import { Mic, Loader2 } from 'lucide-react';
import { toast } from 'react-hot-toast';
import axios from 'axios';
import { AuthContext } from '../context/AuthContext';
import { VoiceFloatingNotice } from './VoiceFloatingNotice';

interface GlobalVoiceAssistantProps {
  onCommand: (intent: string, payload?: any) => void;
  role: 'CLIENTE' | 'PRESTADOR_TECNICO' | 'ADMINISTRADOR';
}

const isMobileVoiceDevice = (): boolean => {
  if (typeof window === 'undefined') return false;
  const isNarrow = window.innerWidth < 640;
  const isCoarsePointer = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  const isMobileUA = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
  return isNarrow || isCoarsePointer || isMobileUA;
};

export const GlobalVoiceAssistant = ({ onCommand, role }: GlobalVoiceAssistantProps) => {
  const { token: contextToken } = useContext(AuthContext);
  const [assistantState, setAssistantState] = useState<'inactivo' | 'escuchando' | 'analizando'>('inactivo');
  const assistantStateRef = useRef<'inactivo' | 'escuchando' | 'analizando'>('inactivo');
  const [voiceToastMessage, setVoiceToastMessage] = useState<string | null>(null);
  const recognitionRef = useRef<any>(null);
  const voiceTimeoutRef = useRef<any>(null);
  const silenceTimeoutRef = useRef<any>(null);
  const transcriptRef = useRef<string>('');
  const manualStopRef = useRef<boolean>(false);
  const onCommandRef = useRef(onCommand);

  useEffect(() => {
    onCommandRef.current = onCommand;
  }, [onCommand]);

  const updateState = (newState: 'inactivo' | 'escuchando' | 'analizando') => {
    assistantStateRef.current = newState;
    setAssistantState(newState);
  };

  useEffect(() => {
    return () => {
      if (voiceTimeoutRef.current) clearTimeout(voiceTimeoutRef.current);
      if (silenceTimeoutRef.current) clearTimeout(silenceTimeoutRef.current);
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const AMBIGUO_GLOBAL_MSG = "No logré entender tu instrucción. Por favor repite indicando qué servicio necesitas, por ejemplo 'necesito un plomero', o dime a qué sección deseas ir.";
  const NO_DISPONIBLE_GLOBAL_MSG = "Esa categoría de servicio no está disponible actualmente. Por favor intenta con otro rubro técnico o profesional.";

  const speakAndShowNotice = (messageText: string) => {
    setVoiceToastMessage(messageText);
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(messageText);
        utterance.lang = 'es-BO';

        const finishSpeech = () => {
          if (voiceTimeoutRef.current) clearTimeout(voiceTimeoutRef.current);
          setVoiceToastMessage(null);
          updateState('inactivo');
        };

        if (voiceTimeoutRef.current) clearTimeout(voiceTimeoutRef.current);
        voiceTimeoutRef.current = setTimeout(finishSpeech, 10000);

        utterance.onend = finishSpeech;
        utterance.onerror = finishSpeech;

        window.speechSynthesis.speak(utterance);
        return;
      } catch (synthErr) {
        console.warn('SpeechSynthesis no disponible:', synthErr);
      }
    }
    if (voiceTimeoutRef.current) clearTimeout(voiceTimeoutRef.current);
    voiceTimeoutRef.current = setTimeout(() => {
      setVoiceToastMessage(null);
      updateState('inactivo');
    }, 5500);
    updateState('inactivo');
  };

  const processSpeech = async (text: string) => {
    if (!text || text.trim().length === 0) {
      speakAndShowNotice(AMBIGUO_GLOBAL_MSG);
      return;
    }

    updateState('analizando');
    try {
      const activeToken = contextToken || sessionStorage.getItem('token');
      const res = await axios.post('/api/ai/intent', {
        prompt: text,
        userRole: role
      }, {
        headers: { Authorization: `Bearer ${activeToken}` }
      });
      
      const { action, intent, categoria, categoriaInferida, resumenProblema, mensaje, spokenResponse } = res.data;
      const textToSpeak = mensaje || spokenResponse;
      
      const isUnserviceable = categoria === 'NO_DISPONIBLE' || categoriaInferida === 'NO_DISPONIBLE' || action === 'NO_DISPONIBLE';
      const isAmbiguous =
        categoria === 'AMBIGUO' ||
        categoriaInferida === 'AMBIGUO' ||
        action === 'AMBIGUO' ||
        intent === 'AMBIGUO' ||
        action === 'UNKNOWN' ||
        intent === 'UNKNOWN';

      if (isAmbiguous) {
        speakAndShowNotice(AMBIGUO_GLOBAL_MSG);
        return;
      }

      if (isUnserviceable) {
        speakAndShowNotice(textToSpeak || NO_DISPONIBLE_GLOBAL_MSG);
        return;
      }

      if (textToSpeak) {
        speakAndShowNotice(textToSpeak);
      } else {
        updateState('inactivo');
      }
      
      onCommandRef.current(action, { categoriaInferida, resumenProblema });
    } catch (error) {
      toast.error('Error procesando el comando de voz con IA.');
      console.error(error);
      updateState('inactivo');
    }
  };

  const processSpeechRef = useRef(processSpeech);
  useEffect(() => {
    processSpeechRef.current = processSpeech;
  });

  useEffect(() => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (SpeechRecognition) {
      const recognition = new SpeechRecognition();
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.lang = 'es-BO';

      recognition.onresult = (event: any) => {
        if (manualStopRef.current || assistantStateRef.current !== 'escuchando') return;
        let currentTranscript = '';
        for (let i = 0; i < event.results.length; i++) {
          currentTranscript += event.results[i][0].transcript;
        }
        transcriptRef.current = currentTranscript;

        if (silenceTimeoutRef.current) clearTimeout(silenceTimeoutRef.current);
        silenceTimeoutRef.current = setTimeout(() => {
          if (assistantStateRef.current === 'escuchando' && !manualStopRef.current) {
            try {
              recognition.stop();
            } catch {}
            updateState('analizando');
            processSpeechRef.current(transcriptRef.current);
          }
        }, 1200);
      };

      recognition.onerror = (event: any) => {
        console.error('Error de reconocimiento de voz:', event);
        if (silenceTimeoutRef.current) clearTimeout(silenceTimeoutRef.current);
        if (event.error === 'no-speech' && assistantStateRef.current === 'escuchando' && !manualStopRef.current) {
          speakAndShowNotice(AMBIGUO_GLOBAL_MSG);
          return;
        }
        if (assistantStateRef.current !== 'analizando' && !manualStopRef.current) {
          updateState('inactivo');
        }
      };
      
      recognition.onend = () => {
        if (silenceTimeoutRef.current) clearTimeout(silenceTimeoutRef.current);
        if (manualStopRef.current) {
          manualStopRef.current = false;
          return;
        }
        if (assistantStateRef.current === 'escuchando') {
          if (transcriptRef.current.trim().length > 0) {
            updateState('analizando');
            processSpeechRef.current(transcriptRef.current);
          } else {
            speakAndShowNotice(AMBIGUO_GLOBAL_MSG);
          }
        }
      };

      recognitionRef.current = recognition;
      return () => {
        if (silenceTimeoutRef.current) clearTimeout(silenceTimeoutRef.current);
        try {
          recognition.abort();
        } catch {}
      };
    }
  }, []);

  const toggleListen = () => {
    if (assistantStateRef.current === 'analizando') return;

    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      toast.error("Para usar comandos de voz en el móvil, accede mediante HTTPS y acepta los permisos de micrófono.");
      return;
    }

    if (assistantStateRef.current === 'escuchando') {
      if (silenceTimeoutRef.current) clearTimeout(silenceTimeoutRef.current);
      const isMobile = isMobileVoiceDevice();
      if (isMobile) {
        // Corte manual inmediato en móvil: detener escucha y procesar el texto capturado hasta ese momento
        manualStopRef.current = true;
        if ('speechSynthesis' in window) {
          try {
            const unlock = new SpeechSynthesisUtterance('');
            window.speechSynthesis.speak(unlock);
          } catch {}
        }
        try {
          recognitionRef.current?.stop();
        } catch {}
        const capturedText = transcriptRef.current.trim();
        if (capturedText.length > 0) {
          updateState('analizando');
          processSpeech(capturedText);
        } else {
          updateState('inactivo');
        }
      } else {
        try {
          recognitionRef.current?.stop();
        } catch {}
        if (transcriptRef.current.trim().length > 0) {
          updateState('analizando');
          processSpeech(transcriptRef.current);
        } else {
          updateState('inactivo');
        }
      }
    } else {
      if ('speechSynthesis' in window) {
        try {
          const unlock = new SpeechSynthesisUtterance('');
          window.speechSynthesis.speak(unlock);
        } catch {}
      }

      if (recognitionRef.current) {
        try {
          manualStopRef.current = false;
          window.speechSynthesis.cancel();
          setVoiceToastMessage(null);
          transcriptRef.current = '';
          recognitionRef.current.start();
          updateState('escuchando');
        } catch (err) {
          console.error('Error al iniciar reconocimiento de voz:', err);
          updateState('inactivo');
        }
      } else {
        toast.error("Para usar comandos de voz en el móvil, accede mediante HTTPS y acepta los permisos de micrófono.");
      }
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={toggleListen}
        disabled={assistantState === 'analizando'}
        className={`h-10 transition-all flex items-center justify-center gap-2 font-medium text-xs ${
          assistantState === 'escuchando'
            ? 'px-3.5 rounded-full bg-red-500/20 text-red-400 border border-red-500/50 animate-pulse shadow-[0_0_15px_rgba(239,68,68,0.3)]'
            : assistantState === 'analizando'
            ? 'px-3.5 rounded-full bg-indigo-600/30 text-indigo-300 border border-indigo-500/50 shadow-[0_0_15px_rgba(99,102,241,0.3)] cursor-wait'
            : 'w-10 rounded-full bg-slate-800 border border-slate-700 text-textSecondary hover:text-white hover:bg-slate-700 shadow-md'
        }`}
        title={
          assistantState === 'escuchando'
            ? 'Escuchando tu comando...'
            : assistantState === 'analizando'
            ? 'Analizando solicitud...'
            : 'Asistente de Voz Global'
        }
      >
        {assistantState === 'escuchando' ? (
          <>
            <span className="h-2 w-2 rounded-full bg-red-400 animate-ping" />
            <Mic className="h-4 w-4 text-red-400" />
            <span>Escuchando...</span>
          </>
        ) : assistantState === 'analizando' ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin text-indigo-300" />
            <span>Analizando...</span>
          </>
        ) : (
          <Mic className="h-5 w-5" />
        )}
      </button>

      <VoiceFloatingNotice
        message={voiceToastMessage}
        onClose={() => {
          if (voiceTimeoutRef.current) clearTimeout(voiceTimeoutRef.current);
          if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
            window.speechSynthesis.cancel();
          }
          setVoiceToastMessage(null);
          if (assistantStateRef.current !== 'analizando') {
            updateState('inactivo');
          }
        }}
      />
    </>
  );
};
