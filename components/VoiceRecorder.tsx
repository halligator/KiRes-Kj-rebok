import React, { useState, useEffect, useRef } from 'react';
import { Mic, Square, Loader2 } from 'lucide-react';

interface VoiceRecorderProps {
  onTranscript: (text: string) => void;
  isProcessing: boolean;
}

const VoiceRecorder: React.FC<VoiceRecorderProps> = ({ onTranscript, isProcessing }) => {
  const [isRecording, setIsRecording] = useState(false);
  const recognitionRef = useRef<any>(null);

  useEffect(() => {
    // @ts-ignore - Web Speech API
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (SpeechRecognition) {
      recognitionRef.current = new SpeechRecognition();
      recognitionRef.current.continuous = false;
      recognitionRef.current.interimResults = false;
      recognitionRef.current.lang = 'no-NO';

      recognitionRef.current.onresult = (event: any) => {
        const transcript = event.results[0][0].transcript;
        onTranscript(transcript);
        setIsRecording(false);
      };

      recognitionRef.current.onerror = (event: any) => {
        console.error('Speech recognition error', event.error);
        setIsRecording(false);
      };

      recognitionRef.current.onend = () => {
        setIsRecording(false);
      };
    }
  }, [onTranscript]);

  const toggleRecording = () => {
    if (isRecording) {
      recognitionRef.current?.stop();
    } else {
      recognitionRef.current?.start();
      setIsRecording(true);
    }
  };

  return (
    <div className="flex flex-col items-center justify-center p-6">
      <button
        onClick={toggleRecording}
        disabled={isProcessing}
        className={`relative group flex items-center justify-center w-24 h-24 rounded-full transition-all duration-300 shadow-xl ${
          isRecording 
            ? 'bg-red-500 hover:bg-red-600 scale-110' 
            : isProcessing
            ? 'bg-slate-300 cursor-not-allowed'
            : 'bg-brand-500 hover:bg-brand-600'
        }`}
      >
        {/* Pulse effect when recording */}
        {isRecording && (
          <span className="absolute w-full h-full rounded-full bg-red-400 opacity-75 animate-ping"></span>
        )}
        
        {isProcessing ? (
          <Loader2 className="w-10 h-10 text-white animate-spin" />
        ) : isRecording ? (
          <Square className="w-10 h-10 text-white fill-current" />
        ) : (
          <Mic className="w-10 h-10 text-white" />
        )}
      </button>
      <p className="mt-4 text-slate-500 font-medium text-lg">
        {isProcessing ? 'Analyserer rute...' : isRecording ? 'Lytter...' : 'Trykk for å snakke inn tur'}
      </p>
      <p className="text-xs text-slate-400 mt-1">
        F.eks: "Tur til Mandal sentrum for kundemøte"
      </p>
    </div>
  );
};

export default VoiceRecorder;