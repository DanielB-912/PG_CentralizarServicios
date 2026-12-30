import { Volume2, X } from 'lucide-react';

interface VoiceFloatingNoticeProps {
  message: string | null;
  onClose: () => void;
}

export const VoiceFloatingNotice = ({ message, onClose }: VoiceFloatingNoticeProps) => {
  if (!message) return null;

  return (
    <div className="fixed top-20 left-4 right-4 sm:left-auto sm:right-6 z-[9999] sm:max-w-sm bg-slate-900/95 border border-primary/40 text-white p-4 rounded-2xl shadow-2xl backdrop-blur-md flex items-start gap-3 transition-all animate-in fade-in slide-in-from-top-2">
      <div className="p-2 rounded-xl bg-primary/20 text-indigo-400 shrink-0 mt-0.5">
        <Volume2 className="w-5 h-5 animate-pulse" />
      </div>
      <div className="flex-1 text-sm text-slate-200 leading-relaxed font-medium">
        {message}
      </div>
      <button
        type="button"
        onClick={onClose}
        className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition-colors shrink-0"
        title="Cerrar"
        aria-label="Cerrar notificación"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
};
