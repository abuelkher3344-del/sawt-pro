import React, { useEffect, useState } from 'react';
import { MessageSquareText, Volume2, Square } from 'lucide-react';
import { Language } from '../types';

interface TextToVoiceViewProps {
  lang: Language;
  t: Record<string, string>;
  notify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

const TTS_PRESETS = [
  { id: 'normal', labelAr: 'طبيعي', labelEn: 'Normal', pitch: 1.0, rate: 1.0, echo: false },
  { id: 'helium', labelAr: 'هيليوم 🎈', labelEn: 'Helium 🎈', pitch: 1.85, rate: 1.25, echo: false },
  { id: 'deep', labelAr: 'عميق 🧔', labelEn: 'Deep 🧔', pitch: 0.45, rate: 0.85, echo: false },
  { id: 'chipmunk', labelAr: 'سنجاب 🐿️', labelEn: 'Chipmunk 🐿️', pitch: 2.0, rate: 1.55, echo: false },
  { id: 'monster', labelAr: 'وحش 👹', labelEn: 'Monster 👹', pitch: 0.25, rate: 0.72, echo: true },
  { id: 'robot', labelAr: 'روبوت 🤖', labelEn: 'Robot 🤖', pitch: 0.75, rate: 0.95, echo: true },
];

export const TextToVoiceView: React.FC<TextToVoiceViewProps> = ({ lang, t, notify }) => {
  const [text, setText] = useState(
    lang === 'ar'
      ? 'أهلاً بكم في استوديو صوت برو لتغيير الأصوات والمقالب!'
      : 'Welcome to Sawt Pro Voice Changer and Prank Studio!'
  );
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [selectedVoiceURI, setSelectedVoiceURI] = useState<string>('');
  const [pitch, setPitch] = useState(1.0);
  const [rate, setRate] = useState(1.0);
  const [echoRepeat, setEchoRepeat] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);

  useEffect(() => {
    if (!('speechSynthesis' in window)) return;
    const loadVoices = () => {
      const list = window.speechSynthesis.getVoices();
      setVoices(list);
      if (list.length > 0 && !selectedVoiceURI) {
        const preferred =
          list.find((v) => v.lang.toLowerCase().startsWith(lang)) || list[0];
        setSelectedVoiceURI(preferred.voiceURI);
      }
    };
    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;
    return () => {
      window.speechSynthesis.cancel();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang]);

  const stopSpeech = () => {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
  };

  const speakNow = () => {
    if (!('speechSynthesis' in window)) {
      notify(
        lang === 'ar'
          ? 'متصفحك لا يدعم Web Speech API'
          : 'Web Speech API is not supported in this browser',
        'error'
      );
      return;
    }
    const trimmed = text.trim();
    if (!trimmed) return;

    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(trimmed);
    const chosen = voices.find((v) => v.voiceURI === selectedVoiceURI);
    if (chosen) {
      utter.voice = chosen;
      utter.lang = chosen.lang;
    } else {
      utter.lang = /[\u0600-\u06FF]/.test(trimmed) ? 'ar-SA' : 'en-US';
    }
    utter.pitch = pitch;
    utter.rate = rate;
    utter.onstart = () => setIsSpeaking(true);
    utter.onend = () => {
      if (echoRepeat) {
        const echoUtter = new SpeechSynthesisUtterance(trimmed);
        if (chosen) echoUtter.voice = chosen;
        echoUtter.lang = utter.lang;
        echoUtter.pitch = Math.max(0.1, pitch * 0.92);
        echoUtter.rate = rate;
        echoUtter.volume = 0.4;
        echoUtter.onend = () => setIsSpeaking(false);
        echoUtter.onerror = () => setIsSpeaking(false);
        window.speechSynthesis.speak(echoUtter);
      } else {
        setIsSpeaking(false);
      }
    };
    utter.onerror = () => setIsSpeaking(false);
    window.speechSynthesis.speak(utter);
  };

  return (
    <div className="space-y-5">
      <section className="rounded-2xl bg-[#1E293B] border border-slate-700/80 p-5 space-y-4">
        <div>
          <h2 className="text-lg font-extrabold text-slate-100 flex items-center gap-2">
            <MessageSquareText className="w-5 h-5 text-[#6366F1]" />
            <span>{t.ttsTitle}</span>
          </h2>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">{t.ttsSubtitle}</p>
        </div>

        <textarea
          rows={4}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={t.ttsPlaceholder}
          className="w-full rounded-xl bg-[#0F172A] border border-slate-700 focus:border-[#6366F1] p-3.5 text-sm sm:text-base text-slate-100 outline-none resize-none"
        />

        {/* Quick Character Presets */}
        <div className="space-y-2">
          <label className="text-xs font-bold text-slate-300">{t.ttsPreset}</label>
          <div className="flex flex-wrap gap-2">
            {TTS_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setPitch(p.pitch);
                  setRate(p.rate);
                  setEchoRepeat(p.echo);
                }}
                className="px-3 py-1.5 rounded-xl bg-[#0F172A] hover:bg-slate-800 border border-slate-700 text-xs font-bold text-slate-200 cursor-pointer"
              >
                {lang === 'ar' ? p.labelAr : p.labelEn}
              </button>
            ))}
          </div>
        </div>

        {/* Voice & Sliders */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-1">
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-300">{t.ttsVoice}</label>
            <select
              value={selectedVoiceURI}
              onChange={(e) => setSelectedVoiceURI(e.target.value)}
              className="w-full rounded-xl bg-[#0F172A] border border-slate-700 px-3 py-2 text-xs sm:text-sm text-slate-100 outline-none"
            >
              {voices.length === 0 ? (
                <option value="">{lang === 'ar' ? 'الصوت الافتراضي للجهاز' : 'System Default Voice'}</option>
              ) : (
                voices.map((v) => (
                  <option key={v.voiceURI} value={v.voiceURI}>
                    {v.name} ({v.lang})
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-xs font-bold text-slate-300">
              <span>{t.ttsPitch}</span>
              <span className="text-[#6366F1]">{pitch.toFixed(2)}</span>
            </div>
            <input
              type="range"
              min={0.2}
              max={2.0}
              step={0.05}
              value={pitch}
              onChange={(e) => setPitch(parseFloat(e.target.value))}
              className="studio-slider"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-xs font-bold text-slate-300">
              <span>{t.ttsRate}</span>
              <span className="text-[#F59E0B]">{rate.toFixed(2)}x</span>
            </div>
            <input
              type="range"
              min={0.5}
              max={1.8}
              step={0.05}
              value={rate}
              onChange={(e) => setRate(parseFloat(e.target.value))}
              className="studio-slider gold"
            />
          </div>
        </div>

        <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-300 cursor-pointer">
          <input
            type="checkbox"
            checked={echoRepeat}
            onChange={(e) => setEchoRepeat(e.target.checked)}
            className="w-4 h-4 accent-[#6366F1]"
          />
          <span>{lang === 'ar' ? 'تفعيل تأثير الصدى المزدوج (Echo)' : 'Enable Echo Repeat Effect'}</span>
        </label>

        <div className="flex gap-3 pt-2">
          <button
            type="button"
            onClick={isSpeaking ? stopSpeech : speakNow}
            className={`inline-flex items-center gap-2 px-6 py-3 rounded-2xl font-bold text-sm transition-colors cursor-pointer ${
              isSpeaking
                ? 'bg-red-600 hover:bg-red-500 text-white'
                : 'bg-[#6366F1] hover:bg-indigo-500 text-white'
            }`}
          >
            {isSpeaking ? <Square className="w-4 h-4 fill-current" /> : <Volume2 className="w-5 h-5" />}
            <span>{isSpeaking ? t.ttsStop : t.ttsSpeak}</span>
          </button>
        </div>
      </section>
    </div>
  );
};
