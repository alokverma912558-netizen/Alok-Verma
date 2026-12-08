import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AudioLines,
  Camera,
  ImagePlus,
  Lock,
  Maximize2,
  MessageSquareText,
  Mic,
  MicOff,
  Minimize2,
  Monitor,
  Send,
  ShieldCheck,
  Square,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { ROLE_DEFINITIONS, type UserRole } from '../types';
import { BrandLogo } from './BrandMark';

export type AIPageContext =
  | 'login'
  | 'table_qr'
  | 'storefront'
  | 'pos'
  | 'kds'
  | 'waiter'
  | 'online'
  | 'delivery'
  | 'qr_studio'
  | 'inventory'
  | 'analytics'
  | 'settings';

interface Message {
  role: 'user' | 'assistant';
  text: string;
  imagePreview?: string;
}

interface AttachedImage {
  base64: string;
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
  previewUrl: string;
  label: string;
}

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
  error?: string;
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstance;

interface AIAssistantDrawerProps {
  branchId: string;
  branchName: string;
  activePage: AIPageContext;
  tableNumber?: string;
  authToken?: string;
  userRole?: UserRole;
  userName?: string;
  logoUrl?: string;
}

const PAGE_META: Record<
  AIPageContext,
  { label: string; subtitle: string; prompts: string[] }
> = {
  login: {
    label: 'Guest Info',
    subtitle: 'Menu, prices, offers, location & Wi-Fi',
    prompts: [
      'Popular spicy dishes?',
      'Veg starters under ₹300',
      "What is today's offer?",
      'Restaurant address & Wi-Fi',
    ],
  },
  table_qr: {
    label: 'Table Concierge',
    subtitle: 'Menu, spice levels, Wi-Fi & your table order',
    prompts: [
      'Best spicy dishes?',
      'Veg dishes under ₹250',
      'What is the Wi-Fi password?',
      'My table order status',
    ],
  },
  storefront: {
    label: 'Order Assistant',
    subtitle: 'Menu, delivery, offers & WhatsApp ordering',
    prompts: [
      'Best spicy dishes?',
      'Veg starters under ₹300',
      "What is today's offer?",
      'Restaurant address & phone',
    ],
  },
  pos: {
    label: 'Billing POS AI',
    subtitle: 'Live tables, bills, KOTs & GST insights',
    prompts: [
      'Occupied tables summary',
      'Unpaid bills right now',
      'Active KOTs on floor',
      'Current GST & offer rules',
    ],
  },
  kds: {
    label: 'Kitchen KDS AI',
    subtitle: 'Live queue, spice notes & prep urgency',
    prompts: [
      'Pending & preparing KOTs',
      'Spicy / Extra Spicy orders',
      'Oldest waiting ticket',
      'Low stock warnings',
    ],
  },
  waiter: {
    label: 'Waiter Captain AI',
    subtitle: 'Ready orders, guest alerts & tableside help',
    prompts: [
      'Ready-to-serve KOTs',
      'Open guest call alerts',
      'Occupied tables list',
      'Quick veg combos to suggest',
    ],
  },
  online: {
    label: 'Online Orders AI',
    subtitle: 'Aggregator queue, delivery & prep status',
    prompts: [
      'Active online orders',
      'Pending COD vs Prepaid',
      'Orders waiting in kitchen',
      'Top menu picks for delivery',
    ],
  },
  delivery: {
    label: 'Delivery Queue AI',
    subtitle: 'Dispatch readiness & delivery status',
    prompts: [
      'Orders ready for dispatch',
      'Pending COD collections',
      'Active delivery addresses',
      'Total active deliveries',
    ],
  },
  qr_studio: {
    label: 'QR Studio AI',
    subtitle: 'Dynamic table links, geofence & Wi-Fi',
    prompts: [
      'Current geofence radius',
      'Guest Wi-Fi details',
      'Total active tables',
      'How dynamic QR menus work',
    ],
  },
  inventory: {
    label: 'Inventory AI',
    subtitle: 'Stock levels, restock alerts & valuation',
    prompts: [
      'Low stock ingredients',
      'Total inventory valuation',
      'Restock priority list',
      'Menu items out of stock',
    ],
  },
  analytics: {
    label: 'Reports & GST AI',
    subtitle: 'Revenue, GST breakdown & order trends',
    prompts: [
      "Today's revenue & GST",
      'Settled vs unpaid totals',
      'Orders by source breakdown',
      'Top selling dishes today',
    ],
  },
  settings: {
    label: 'Admin Settings AI',
    subtitle: 'Branch setup, menu summary & privacy controls',
    prompts: [
      'Current branch config',
      'Geofence & Wi-Fi setup',
      'Menu & table counts',
      'Security protections active',
    ],
  },
};

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

function stripMarkdownForSpeech(text: string): string {
  return text
    .replace(/\*\*/g, '')
    .replace(/[*_`#]/g, '')
    .replace(/₹\s?(\d+)/g, '$1 rupees')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildGreeting(
  branchName: string,
  activePage: AIPageContext,
  isStaff: boolean,
  userRole?: UserRole,
  userName?: string,
  tableNumber?: string
): string {
  if (isStaff && userRole) {
    const roleLabel = ROLE_DEFINITIONS[userRole].label;
    const pageLabel = PAGE_META[activePage].label;
    return `Namaste ${userName || 'Team'}! You are viewing ${pageLabel} (${roleLabel}). Type, tap the mic to speak (Hindi / English), or attach a photo/screen to ask about ${branchName}.`;
  }
  if (activePage === 'table_qr' && tableNumber) {
    return `Namaste! Welcome to ${branchName} (Table ${tableNumber}). Bol kar (Mic) ya likh kar poochhen — menu, spice levels, offers, Wi-Fi password, ya Table ${tableNumber} order status!`;
  }
  return `Namaste! Welcome to ${branchName}. Bol kar (Mic) ya likh kar poochhen — dishes, prices, offers, address, ya guest Wi-Fi ke baare mein.`;
}

export const AIAssistantDrawer: React.FC<AIAssistantDrawerProps> = ({
  branchId,
  branchName,
  activePage,
  tableNumber,
  authToken,
  userRole,
  userName,
  logoUrl,
}) => {
  const isStaff = Boolean(authToken && userRole);
  const meta = PAGE_META[activePage] || PAGE_META.storefront;

  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [liveVoiceMode, setLiveVoiceMode] = useState(false);
  const [voiceLang, setVoiceLang] = useState<'hi-IN' | 'en-IN'>('hi-IN');
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [isListening, setIsListening] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [speakingIndex, setSpeakingIndex] = useState<number | null>(null);
  const [isSpeakingLive, setIsSpeakingLive] = useState(false);

  const [input, setInput] = useState('');
  const [attachedImage, setAttachedImage] = useState<AttachedImage | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>(() => [
    {
      role: 'assistant',
      text: buildGreeting(branchName, activePage, isStaff, userRole, userName, tableNumber),
    },
  ]);

  const endRef = useRef<HTMLDivElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const liveVoiceRef = useRef(false);
  const messagesRef = useRef(messages);
  const loadingRef = useRef(loading);

  useEffect(() => {
    liveVoiceRef.current = liveVoiceMode;
  }, [liveVoiceMode]);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  useEffect(() => {
    loadingRef.current = loading;
  }, [loading]);

  const speechSupported = useMemo(() => Boolean(getSpeechRecognitionCtor()), []);
  const ttsSupported = useMemo(
    () => typeof window !== 'undefined' && 'speechSynthesis' in window,
    []
  );

  const stopSpeaking = useCallback(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setSpeakingIndex(null);
    setIsSpeakingLive(false);
  }, []);

  const stopListening = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onend = null;
        recognitionRef.current.abort();
      } catch {
        // ignore abort errors
      }
      recognitionRef.current = null;
    }
    setIsListening(false);
    setInterimTranscript('');
  }, []);

  // Stop voice when drawer closes or unmounts
  useEffect(() => {
    if (!open) {
      stopListening();
      stopSpeaking();
      setLiveVoiceMode(false);
    }
  }, [open, stopListening, stopSpeaking]);

  useEffect(() => {
    return () => {
      stopListening();
      stopSpeaking();
    };
  }, [stopListening, stopSpeaking]);

  // Clear previous messages when auth state or role changes (prevents staff data lingering after logout)
  const scopeKey = `${branchId}|${isStaff ? userRole : 'guest'}|${activePage}|${tableNumber || ''}`;
  const prevScopeRef = useRef(scopeKey);
  useEffect(() => {
    if (prevScopeRef.current !== scopeKey) {
      prevScopeRef.current = scopeKey;
      stopListening();
      stopSpeaking();
      setError(null);
      setAttachedImage(null);
      setMessages([
        {
          role: 'assistant',
          text: buildGreeting(branchName, activePage, isStaff, userRole, userName, tableNumber),
        },
      ]);
    }
  }, [scopeKey, branchName, activePage, isStaff, userRole, userName, tableNumber, stopListening, stopSpeaking]);

  const speakText = useCallback(
    (rawText: string, msgIndex?: number, onFinished?: () => void) => {
      if (!ttsSupported) {
        onFinished?.();
        return;
      }
      const clean = stripMarkdownForSpeech(rawText);
      if (!clean) {
        onFinished?.();
        return;
      }
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(clean);
      const hasDevanagari = /[\u0900-\u097F]/.test(clean);
      const targetLang = hasDevanagari ? 'hi-IN' : voiceLang;
      utterance.lang = targetLang;
      utterance.rate = 1.02;

      const voices = window.speechSynthesis.getVoices();
      const matched =
        voices.find((v) => v.lang.toLowerCase() === targetLang.toLowerCase()) ||
        voices.find((v) => v.lang.toLowerCase().startsWith(hasDevanagari ? 'hi' : 'en-in')) ||
        voices.find((v) => v.lang.toLowerCase().startsWith('en'));
      if (matched) utterance.voice = matched;

      utterance.onstart = () => {
        if (typeof msgIndex === 'number') setSpeakingIndex(msgIndex);
        if (liveVoiceRef.current) setIsSpeakingLive(true);
      };
      utterance.onend = () => {
        setSpeakingIndex(null);
        setIsSpeakingLive(false);
        onFinished?.();
      };
      utterance.onerror = () => {
        setSpeakingIndex(null);
        setIsSpeakingLive(false);
        onFinished?.();
      };
      window.speechSynthesis.speak(utterance);
    },
    [ttsSupported, voiceLang]
  );

  const startListeningRef = useRef<() => void>(() => {});

  const sendMessage = useCallback(
    async (textOverride?: string, fromVoice = false) => {
      const content = (textOverride ?? input).trim();
      const currentAttachment = attachedImage;
      if ((!content && !currentAttachment) || loadingRef.current) return;

      stopSpeaking();
      setError(null);
      const displayPrompt = content || 'Please inspect this image and help me.';
      const priorMessages = messagesRef.current;
      const nextHistory: Message[] = [
        ...priorMessages,
        {
          role: 'user',
          text: displayPrompt,
          imagePreview: currentAttachment?.previewUrl,
        },
      ];
      setMessages(nextHistory);
      setInput('');
      setAttachedImage(null);
      setLoading(true);
      window.setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), 40);

      try {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (authToken) {
          headers.Authorization = `Bearer ${authToken}`;
        }
        const payload: Record<string, unknown> = {
          message: displayPrompt,
          branchId,
          activePage,
          tableNumber,
          history: priorMessages.slice(-6).map((m) => ({ role: m.role, text: m.text })),
        };
        if (currentAttachment) {
          payload.imageBase64 = currentAttachment.base64;
          payload.imageMimeType = currentAttachment.mimeType;
        }
        const res = await fetch('/api/ai/chat', {
          method: 'POST',
          headers,
          body: JSON.stringify(payload),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Could not reach the assistant.');
        }
        const replyText = String(data.reply || '').trim();
        const replyIndex = nextHistory.length;
        setMessages((prev) => [...prev, { role: 'assistant', text: replyText }]);

        if ((fromVoice || autoSpeak || liveVoiceRef.current) && replyText) {
          speakText(replyText, replyIndex, () => {
            if (liveVoiceRef.current) {
              window.setTimeout(() => {
                if (liveVoiceRef.current && !loadingRef.current) {
                  startListeningRef.current();
                }
              }, 260);
            }
          });
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Assistant error');
      } finally {
        setLoading(false);
        window.setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
      }
    },
    [
      activePage,
      attachedImage,
      authToken,
      autoSpeak,
      branchId,
      input,
      speakText,
      stopSpeaking,
      tableNumber,
    ]
  );

  const startListening = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setError('Voice mic is not supported in this browser. Try Chrome, Edge, or Safari.');
      return;
    }
    stopSpeaking();
    stopListening();
    setError(null);

    try {
      const rec = new Ctor();
      rec.lang = voiceLang;
      rec.interimResults = true;
      rec.continuous = false;
      rec.maxAlternatives = 1;

      let finalCaptured = '';

      rec.onstart = () => {
        setIsListening(true);
        setInterimTranscript('');
      };

      rec.onresult = (ev: SpeechRecognitionEventLike) => {
        let interim = '';
        for (let i = ev.resultIndex; i < ev.results.length; i += 1) {
          const r = ev.results[i];
          const text = r[0]?.transcript || '';
          if (r.isFinal) {
            finalCaptured += `${text} `;
          } else {
            interim += text;
          }
        }
        setInterimTranscript((finalCaptured + interim).trim());
      };

      rec.onerror = (ev: SpeechRecognitionErrorEventLike) => {
        const code = ev.error || 'unknown';
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          setError('Microphone permission blocked. Please allow microphone access in your browser.');
          setLiveVoiceMode(false);
        } else if (code !== 'no-speech' && code !== 'aborted') {
          setError(`Mic error (${code}). Please try speaking again.`);
        }
        setIsListening(false);
      };

      rec.onend = () => {
        setIsListening(false);
        const spoken = finalCaptured.trim();
        setInterimTranscript('');
        recognitionRef.current = null;
        if (spoken) {
          void sendMessage(spoken, true);
        }
      };

      recognitionRef.current = rec;
      rec.start();
    } catch {
      setError('Could not start microphone. Please check browser permissions.');
      setIsListening(false);
    }
  }, [sendMessage, stopListening, stopSpeaking, voiceLang]);

  useEffect(() => {
    startListeningRef.current = startListening;
  }, [startListening]);

  const handleToggleMic = () => {
    if (isListening) {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          stopListening();
        }
      } else {
        stopListening();
      }
    } else {
      startListening();
    }
  };

  const openAndStartVoice = () => {
    setOpen(true);
    setLiveVoiceMode(true);
    window.setTimeout(() => {
      startListeningRef.current();
    }, 180);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setError('Please select a PNG, JPEG, or WebP image.');
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setError('Image is too large (max 4 MB).');
      return;
    }
    setError(null);
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      const comma = dataUrl.indexOf(',');
      if (comma === -1) return;
      setAttachedImage({
        base64: dataUrl.slice(comma + 1),
        mimeType: file.type as AttachedImage['mimeType'],
        previewUrl: dataUrl,
        label: file.name || 'Attached photo',
      });
    };
    reader.readAsDataURL(file);
  };

  const handleCaptureScreen = async () => {
    setError(null);
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getDisplayMedia !== 'function'
    ) {
      setError('Direct screen capture is not available here. Use the Photo button to upload a screenshot.');
      return;
    }
    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({
        video: { cursor: 'never' } as MediaTrackConstraints,
        audio: false,
      });
      const video = document.createElement('video');
      video.srcObject = stream;
      video.muted = true;
      await video.play();
      await new Promise((r) => window.setTimeout(r, 120));

      const maxW = 1280;
      const scale = video.videoWidth > maxW ? maxW / video.videoWidth : 1;
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
      canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Could not capture frame.');
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

      const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
      const comma = dataUrl.indexOf(',');
      if (comma !== -1) {
        setAttachedImage({
          base64: dataUrl.slice(comma + 1),
          mimeType: 'image/jpeg',
          previewUrl: dataUrl,
          label: 'Screen snapshot',
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (!msg.toLowerCase().includes('cancel') && !msg.toLowerCase().includes('denied')) {
        setError('Screen capture blocked in this view. Use the Photo button to attach a screenshot.');
      }
    } finally {
      stream?.getTracks().forEach((t) => t.stop());
    }
  };

  const buttonLabel = useMemo(() => {
    if (isStaff) return meta.label;
    return 'Ask AI';
  }, [isStaff, meta.label]);

  const latestAssistantMsg = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i].role === 'assistant') return messages[i].text;
    }
    return '';
  }, [messages]);

  return (
    <>
      {/* Dual Floating Action Launcher: Compact Instant Mic above Ask AI */}
      <div className="fixed bottom-4 right-4 z-40 flex flex-col items-end gap-1.5 no-print">
        <button
          type="button"
          onClick={openAndStartVoice}
          className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-blue-600 text-white shadow-md hover:bg-blue-700 active:scale-95 transition-all"
          title="Speak to Spicy Bite AI (Voice)"
          aria-label="Speak to Spicy Bite AI"
        >
          <Mic className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-[11px] font-semibold shadow-md transition-transform active:scale-95 bg-slate-900 text-white hover:bg-slate-800 border border-slate-700"
          aria-label="Open Spicy Bite AI Assistant"
        >
          <MessageSquareText className="w-3.5 h-3.5" />
          <span>{buttonLabel}</span>
        </button>
      </div>

      {/* Hidden inputs for Photo / Camera upload */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        onChange={handleFileChange}
        className="hidden"
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        capture="environment"
        onChange={handleFileChange}
        className="hidden"
      />

      {open && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex justify-end no-print"
          role="dialog"
          aria-modal="true"
          aria-label="Spicy Bite AI Assistant"
        >
          <div
            className={`bg-white h-full flex flex-col border-l border-slate-200 shadow-2xl transition-all duration-200 ${
              expanded ? 'w-full max-w-none' : 'w-full max-w-md'
            }`}
          >
            {/* Header */}
            <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2 bg-white">
              <div className="flex items-center gap-2.5 min-w-0">
                <BrandLogo logoUrl={logoUrl} size="sm" />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <h3 className="text-sm font-display font-bold text-slate-900 truncate">
                      {meta.label}
                    </h3>
                    {isStaff ? (
                      <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded shrink-0">
                        <Lock className="w-2.5 h-2.5" />
                        {userRole ? ROLE_DEFINITIONS[userRole].shortLabel : 'Staff'}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-slate-600 bg-slate-100 border border-slate-200 px-1.5 py-0.5 rounded shrink-0">
                        <ShieldCheck className="w-2.5 h-2.5" />
                        Guest
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 truncate">{meta.subtitle}</p>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setExpanded((v) => !v)}
                  className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                  title={expanded ? 'Exit Fullscreen' : 'Expand Fullscreen'}
                  aria-label={expanded ? 'Exit Fullscreen' : 'Expand Fullscreen'}
                >
                  {expanded ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                </button>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="p-1.5 rounded-md text-slate-400 hover:text-slate-800 hover:bg-slate-100"
                  aria-label="Close assistant"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Voice & Mode Toolbar */}
            <div className="px-4 py-2 border-b border-slate-100 bg-slate-50 flex items-center justify-between gap-2 text-[11px]">
              <div className="flex items-center gap-1 bg-white border border-slate-200 rounded-md p-0.5">
                <button
                  type="button"
                  onClick={() => setVoiceLang('hi-IN')}
                  className={`px-2 py-0.5 rounded font-semibold transition-colors ${
                    voiceLang === 'hi-IN'
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  हिन्दी / HI
                </button>
                <button
                  type="button"
                  onClick={() => setVoiceLang('en-IN')}
                  className={`px-2 py-0.5 rounded font-semibold transition-colors ${
                    voiceLang === 'en-IN'
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  English
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                {ttsSupported && (
                  <button
                    type="button"
                    onClick={() => {
                      if (autoSpeak) stopSpeaking();
                      setAutoSpeak((v) => !v);
                    }}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border font-medium transition-colors ${
                      autoSpeak
                        ? 'bg-blue-50 border-blue-200 text-blue-700'
                        : 'bg-white border-slate-200 text-slate-500'
                    }`}
                    title="Auto-speak AI replies aloud"
                  >
                    {autoSpeak ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                    <span>{autoSpeak ? 'Speak On' : 'Muted'}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    const next = !liveVoiceMode;
                    setLiveVoiceMode(next);
                    if (next) {
                      window.setTimeout(() => startListeningRef.current(), 120);
                    } else {
                      stopListening();
                      stopSpeaking();
                    }
                  }}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-semibold transition-colors ${
                    liveVoiceMode
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-900 text-white hover:bg-slate-800'
                  }`}
                >
                  <AudioLines className="w-3.5 h-3.5" />
                  <span>{liveVoiceMode ? 'Chat View' : 'Live Voice'}</span>
                </button>
              </div>
            </div>

            {/* Live Voice Conversation Screen */}
            {liveVoiceMode ? (
              <div className="flex-1 bg-slate-950 text-white flex flex-col items-center justify-between p-6 text-center overflow-y-auto">
                <div className="text-xs text-slate-400">
                  {voiceLang === 'hi-IN'
                    ? 'Live Voice Mode · हिन्दी / Hinglish mein bolein'
                    : 'Live Voice Mode · Speak naturally in English'}
                </div>

                <div className="flex flex-col items-center justify-center my-6 max-w-lg w-full">
                  <button
                    type="button"
                    onClick={isSpeakingLive ? stopSpeaking : handleToggleMic}
                    disabled={loading}
                    className={`relative w-32 h-32 rounded-full flex items-center justify-center transition-all shadow-2xl ${
                      isListening
                        ? 'bg-red-600 scale-105 ring-8 ring-red-500/30 animate-pulse'
                        : isSpeakingLive
                          ? 'bg-emerald-600 ring-8 ring-emerald-500/25'
                          : loading
                            ? 'bg-slate-700 animate-pulse'
                            : 'bg-blue-600 hover:bg-blue-500 ring-8 ring-blue-500/20'
                    }`}
                    aria-label={isListening ? 'Stop listening' : 'Start speaking'}
                  >
                    {isListening ? (
                      <MicOff className="w-12 h-12 text-white" />
                    ) : isSpeakingLive ? (
                      <Square className="w-10 h-10 text-white" />
                    ) : (
                      <Mic className="w-12 h-12 text-white" />
                    )}
                  </button>

                  <div className="mt-6 text-base font-display font-bold">
                    {isListening
                      ? voiceLang === 'hi-IN'
                        ? 'Sun raha hoon... boliye'
                        : 'Listening... speak now'
                      : loading
                        ? 'Soch raha hoon...'
                        : isSpeakingLive
                          ? 'Bol raha hoon... (Tap to stop)'
                          : voiceLang === 'hi-IN'
                            ? 'Mic dabakar boliye'
                            : 'Tap mic to speak'}
                  </div>

                  {interimTranscript && (
                    <p className="mt-3 text-sm text-blue-200 bg-slate-900/90 border border-slate-800 rounded-xl px-4 py-2.5 w-full">
                      “{interimTranscript}”
                    </p>
                  )}

                  {!interimTranscript && latestAssistantMsg && (
                    <p className="mt-4 text-xs sm:text-sm text-slate-300 leading-relaxed bg-slate-900/70 border border-slate-800 rounded-xl px-4 py-3 w-full max-h-48 overflow-y-auto whitespace-pre-line">
                      {latestAssistantMsg.replace(/\*\*/g, '')}
                    </p>
                  )}

                  {error && (
                    <div className="mt-3 rounded-lg bg-red-950/80 border border-red-700 px-3 py-2 text-xs text-red-200 w-full">
                      {error}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => cameraInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200"
                  >
                    <Camera className="w-4 h-4" />
                    Camera
                  </button>
                  <button
                    type="button"
                    onClick={handleCaptureScreen}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200"
                  >
                    <Monitor className="w-4 h-4" />
                    Share Screen
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      stopListening();
                      stopSpeaking();
                      setLiveVoiceMode(false);
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-white text-slate-900 text-xs font-semibold hover:bg-slate-100"
                  >
                    Back to Chat
                  </button>
                </div>

                {attachedImage && (
                  <div className="mt-3 flex items-center gap-2 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs">
                    <img
                      src={attachedImage.previewUrl}
                      alt="Attached preview"
                      className="w-8 h-8 rounded object-cover"
                    />
                    <span className="truncate max-w-[160px] text-slate-200">
                      {attachedImage.label}
                    </span>
                    <button
                      type="button"
                      onClick={() => setAttachedImage(null)}
                      className="text-slate-400 hover:text-white"
                      aria-label="Remove image"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <>
                {/* Chat Messages */}
                <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50">
                  <div className={expanded ? 'max-w-3xl mx-auto space-y-3' : 'space-y-3'}>
                    {messages.map((m, idx) => (
                      <div
                        key={idx}
                        className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
                      >
                        <div
                          className={`max-w-[85%] rounded-xl px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-line ${
                            m.role === 'user'
                              ? 'bg-slate-900 text-white'
                              : 'bg-white border border-slate-200 text-slate-800'
                          }`}
                        >
                          {m.imagePreview && (
                            <img
                              src={m.imagePreview}
                              alt="Uploaded context"
                              className="mb-2 max-h-48 rounded-lg border border-slate-700/30 object-contain"
                            />
                          )}
                          <div>{m.text.replace(/\*\*/g, '')}</div>
                          {m.role === 'assistant' && ttsSupported && (
                            <div className="mt-1.5 pt-1.5 border-t border-slate-100 flex justify-end">
                              <button
                                type="button"
                                onClick={() => {
                                  if (speakingIndex === idx) {
                                    stopSpeaking();
                                  } else {
                                    speakText(m.text, idx);
                                  }
                                }}
                                className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-blue-600"
                              >
                                {speakingIndex === idx ? (
                                  <>
                                    <Square className="w-3 h-3 text-red-600" />
                                    <span className="text-red-600">Stop</span>
                                  </>
                                ) : (
                                  <>
                                    <Volume2 className="w-3 h-3" />
                                    <span>Listen</span>
                                  </>
                                )}
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    ))}

                    {isListening && (
                      <div className="flex justify-end">
                        <div className="rounded-xl bg-blue-600 text-white px-3.5 py-2 text-xs flex items-center gap-2 animate-pulse">
                          <Mic className="w-3.5 h-3.5" />
                          <span>
                            {interimTranscript ||
                              (voiceLang === 'hi-IN' ? 'Sun raha hoon...' : 'Listening...')}
                          </span>
                        </div>
                      </div>
                    )}

                    {loading && (
                      <div className="flex justify-start">
                        <div className="rounded-xl bg-white border border-slate-200 px-3.5 py-2.5 text-xs text-slate-500">
                          {isStaff
                            ? `Reading live ${meta.label.toLowerCase()} data...`
                            : 'Checking live menu & info...'}
                        </div>
                      </div>
                    )}

                    {error && (
                      <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
                        {error}
                      </div>
                    )}
                    <div ref={endRef} />
                  </div>
                </div>

                {/* Quick Prompts */}
                <div className="px-4 py-2 border-t border-slate-100 bg-white flex gap-1.5 overflow-x-auto">
                  {meta.prompts.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => void sendMessage(q)}
                      className="px-2.5 py-1.5 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium whitespace-nowrap shrink-0 transition-colors"
                    >
                      {q}
                    </button>
                  ))}
                </div>

                {/* Attached Image Preview */}
                {attachedImage && (
                  <div className="px-3 pt-2 bg-white border-t border-slate-100 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <img
                        src={attachedImage.previewUrl}
                        alt="Attached preview"
                        className="w-11 h-11 rounded-lg border border-slate-200 object-cover shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-800 truncate">
                          {attachedImage.label}
                        </div>
                        <div className="text-[10px] text-slate-500">Ready to analyze with AI</div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setAttachedImage(null)}
                      className="p-1 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50"
                      aria-label="Remove attachment"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                )}

                {/* Input Bar with Photo, Camera, Screen, Mic, Send */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void sendMessage();
                  }}
                  className="p-3 border-t border-slate-200 bg-white space-y-2"
                >
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-50 shrink-0"
                      title="Attach photo or screenshot"
                      aria-label="Attach photo"
                    >
                      <ImagePlus className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => cameraInputRef.current?.click()}
                      className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-50 shrink-0"
                      title="Take camera photo"
                      aria-label="Take camera photo"
                    >
                      <Camera className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={handleCaptureScreen}
                      className="hidden sm:inline-flex p-2 rounded-lg border border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-50 shrink-0"
                      title="Capture screen frame"
                      aria-label="Capture screen"
                    >
                      <Monitor className="w-4 h-4" />
                    </button>
                    <input
                      type="text"
                      value={input}
                      onChange={(e) => setInput(e.target.value)}
                      maxLength={600}
                      placeholder={
                        isStaff
                          ? `Ask or speak about ${meta.label.replace(' AI', '')}...`
                          : 'Bolein ya likhein: menu, offers, Wi-Fi...'
                      }
                      className="flex-1 min-w-0 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleToggleMic}
                      disabled={!speechSupported || loading}
                      className={`p-2.5 rounded-lg shrink-0 transition-colors ${
                        isListening
                          ? 'bg-red-600 text-white animate-pulse'
                          : 'bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-40'
                      }`}
                      title={
                        speechSupported
                          ? isListening
                            ? 'Stop speaking'
                            : 'Tap to speak'
                          : 'Voice mic unavailable in this browser'
                      }
                      aria-label={isListening ? 'Stop microphone' : 'Start microphone'}
                    >
                      {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                    </button>
                    <button
                      type="submit"
                      disabled={loading || (!input.trim() && !attachedImage)}
                      className="p-2.5 rounded-lg bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-50 transition-colors shrink-0"
                      aria-label="Send message"
                    >
                      <Send className="w-4 h-4" />
                    </button>
                  </div>
                </form>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
};
