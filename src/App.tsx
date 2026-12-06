import React, { useEffect, useMemo, useState } from 'react';
import {
  Mic,
  Film,
  RotateCcw,
  MessageSquareText,
  Sliders,
  Scissors,
  Radio,
  FolderHeart,
  Globe,
  ShieldCheck,
  WifiOff,
} from 'lucide-react';
import {
  AmbientId,
  CustomFilterRecord,
  Language,
  SavedRecording,
  TabId,
  VoiceEffectParams,
  VoiceFilterPreset,
} from './types';
import { TRANSLATIONS } from './i18n/translations';
import { DEFAULT_EFFECT_PARAMS, VOICE_FILTERS } from './audio/presets';
import {
  deleteRecording,
  getAllCustomFilters,
  getAllRecordings,
  saveCustomFilter,
  saveRecording,
} from './db/indexedDb';
import { decodeAudioBlob } from './audio/audioEngine';
import { StudioView } from './components/StudioView';
import { VideoVoiceView } from './components/VideoVoiceView';
import { ReverseChallengeView } from './components/ReverseChallengeView';
import { TextToVoiceView } from './components/TextToVoiceView';
import { ProMixerView } from './components/ProMixerView';
import { TrimmerView } from './components/TrimmerView';
import { LiveMicView } from './components/LiveMicView';
import { LibraryView } from './components/LibraryView';

interface ToastState {
  id: number;
  message: string;
  type: 'success' | 'error' | 'info';
}

export function App() {
  const [lang, setLang] = useState<Language>('ar');
  const [activeTab, setActiveTab] = useState<TabId>('studio');
  const [audioBuffer, setAudioBuffer] = useState<AudioBuffer | null>(null);
  const [selectedFilterId, setSelectedFilterId] = useState<string>('podcast');
  const [customMixerParams, setCustomMixerParams] = useState<VoiceEffectParams>({
    ...DEFAULT_EFFECT_PARAMS,
  });
  const [ambientId, setAmbientId] = useState<AmbientId>('none');
  const [ambientVolume, setAmbientVolume] = useState<number>(0.32);

  const [recordings, setRecordings] = useState<SavedRecording[]>([]);
  const [customFilters, setCustomFilters] = useState<CustomFilterRecord[]>([]);
  const [toast, setToast] = useState<ToastState | null>(null);

  const t = TRANSLATIONS[lang];

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  }, [lang]);

  useEffect(() => {
    getAllRecordings()
      .then(setRecordings)
      .catch(() => {});
    getAllCustomFilters()
      .then(setCustomFilters)
      .catch(() => {});
  }, []);

  const notify = (message: string, type: 'success' | 'error' | 'info' = 'info') => {
    const id = Date.now();
    setToast({ id, message, type });
    window.setTimeout(() => {
      setToast((prev) => (prev && prev.id === id ? null : prev));
    }, 3400);
  };

  const allFilters: VoiceFilterPreset[] = useMemo(() => {
    const mappedCustom: VoiceFilterPreset[] = customFilters.map((cf) => ({
      id: cf.id,
      nameAr: cf.name,
      nameEn: cf.name,
      descAr: 'فلتر مخصص محفوظ',
      descEn: 'Saved custom filter',
      category: 'custom',
      emoji: '⭐',
      params: cf.params,
      isCustom: true,
    }));
    return [...VOICE_FILTERS, ...mappedCustom];
  }, [customFilters]);

  const activeParams: VoiceEffectParams = useMemo(() => {
    if (activeTab === 'mixer') return customMixerParams;
    const found = allFilters.find((f) => f.id === selectedFilterId);
    return found ? found.params : DEFAULT_EFFECT_PARAMS;
  }, [activeTab, customMixerParams, allFilters, selectedFilterId]);

  const handleSaveRecording = async (blob: Blob, duration: number) => {
    const filterObj = allFilters.find((f) => f.id === selectedFilterId);
    const label = filterObj ? (lang === 'ar' ? filterObj.nameAr : filterObj.nameEn) : 'Sawt Pro';
    const record: SavedRecording = {
      id: `rec-${Date.now()}`,
      name: `${label} — ${new Date().toLocaleTimeString(lang === 'ar' ? 'ar-EG' : 'en-US', {
        hour: '2-digit',
        minute: '2-digit',
      })}`,
      createdAt: Date.now(),
      duration,
      filterId: selectedFilterId,
      ambientId,
      ambientVolume,
      isFavorite: false,
      blob,
      mimeType: blob.type || 'audio/wav',
    };
    await saveRecording(record);
    setRecordings(await getAllRecordings());
  };

  const handleSaveCustomFilter = async (name: string, params: VoiceEffectParams) => {
    const rec: CustomFilterRecord = {
      id: `custom-${Date.now()}`,
      name,
      createdAt: Date.now(),
      params,
    };
    await saveCustomFilter(rec);
    const updated = await getAllCustomFilters();
    setCustomFilters(updated);
    setSelectedFilterId(rec.id);
  };

  const navItems: { id: TabId; label: string; icon: React.ReactNode }[] = [
    { id: 'studio', label: t.tabStudio, icon: <Mic className="w-5 h-5" /> },
    { id: 'video', label: t.tabVideo, icon: <Film className="w-5 h-5" /> },
    { id: 'reverse', label: t.tabReverse, icon: <RotateCcw className="w-5 h-5" /> },
    { id: 'tts', label: t.tabTts, icon: <MessageSquareText className="w-5 h-5" /> },
    { id: 'mixer', label: t.tabMixer, icon: <Sliders className="w-5 h-5" /> },
    { id: 'trimmer', label: t.tabTrimmer, icon: <Scissors className="w-5 h-5" /> },
    { id: 'live', label: t.tabLive, icon: <Radio className="w-5 h-5" /> },
    { id: 'library', label: t.tabLibrary, icon: <FolderHeart className="w-5 h-5" /> },
  ];

  return (
    <div className="min-h-[100dvh] w-full bg-[#0F172A] text-slate-100 flex flex-col md:flex-row">
      {/* Tablet (compact rail) & Desktop (full) Sidebar */}
      <aside className="hidden md:flex md:flex-col md:w-20 lg:w-64 md:shrink-0 bg-[#1E293B] border-e border-slate-700/80 p-2.5 lg:p-4 justify-between sticky top-0 h-[100dvh]">
        <div className="space-y-5">
          <div className="flex items-center justify-center lg:justify-start gap-3 px-1 lg:px-2 pt-1">
            <div className="w-11 h-11 rounded-2xl bg-[#6366F1] flex items-center justify-center text-white font-black text-xl shrink-0">
              🎙️
            </div>
            <div className="hidden lg:block min-w-0">
              <h1 className="font-black text-lg text-white leading-tight truncate">{t.appName}</h1>
              <p className="text-[11px] text-amber-400 font-bold truncate">Sawt Pro Studio v2</p>
            </div>
          </div>

          <nav className="space-y-1.5">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  title={item.label}
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full flex flex-col lg:flex-row items-center justify-center lg:justify-start gap-1 lg:gap-3 px-2 lg:px-3.5 py-2.5 rounded-xl text-[10px] lg:text-sm font-bold transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#6366F1] text-white'
                      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  {item.icon}
                  <span className="truncate max-w-full">{item.label}</span>
                  {item.id === 'library' && recordings.length > 0 && (
                    <span className="hidden lg:inline-block ms-auto text-[11px] font-extrabold px-2 py-0.5 rounded-full bg-[#0F172A] text-[#F59E0B]">
                      {recordings.length}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="space-y-2.5 pt-3 border-t border-slate-700/70">
          <div className="flex flex-col lg:flex-row items-center justify-between gap-2 px-1 lg:px-2 text-xs text-emerald-400 font-bold">
            <span className="hidden lg:inline-flex items-center gap-1.5">
              <WifiOff className="w-3.5 h-3.5" />
              <span>{t.offlineBadge}</span>
            </span>
            <button
              type="button"
              onClick={() => setLang((l) => (l === 'ar' ? 'en' : 'ar'))}
              className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0F172A] border border-slate-700 text-slate-200 hover:border-[#6366F1] cursor-pointer w-full lg:w-auto"
            >
              <Globe className="w-3.5 h-3.5 text-[#F59E0B]" />
              <span>{t.langSwitch}</span>
            </button>
          </div>
          <a
            href="privacy.html"
            target="_blank"
            rel="noreferrer"
            title={t.privacyLink}
            className="flex items-center justify-center lg:justify-start gap-1.5 px-1 lg:px-2 text-[11px] text-slate-400 hover:text-slate-200"
          >
            <ShieldCheck className="w-4 h-4 lg:w-3.5 lg:h-3.5 text-[#6366F1]" />
            <span className="hidden lg:inline">{t.privacyLink}</span>
          </a>
        </div>
      </aside>

      {/* Main Content Area — Full Width Responsive for Mobile, Tablet & Desktop */}
      <div className="flex-1 flex flex-col min-w-0 w-full pb-20 md:pb-4">
        {/* Mobile Header */}
        <header className="md:hidden sticky top-0 z-30 bg-[#1E293B] border-b border-slate-700/80 px-3.5 pb-2.5 safe-top flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#6366F1] flex items-center justify-center text-lg shrink-0">
              🎙️
            </div>
            <div className="min-w-0">
              <h1 className="font-black text-base text-white leading-tight truncate">{t.appName}</h1>
              <span className="text-[10px] font-bold text-emerald-400 flex items-center gap-1">
                <WifiOff className="w-3 h-3" />
                {t.offlineBadge}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <a
              href="privacy.html"
              target="_blank"
              rel="noreferrer"
              title={t.privacyLink}
              className="p-2 rounded-xl bg-[#0F172A] border border-slate-700 text-slate-300"
            >
              <ShieldCheck className="w-4 h-4 text-[#6366F1]" />
            </a>
            <button
              type="button"
              onClick={() => setLang((l) => (l === 'ar' ? 'en' : 'ar'))}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#0F172A] border border-slate-700 text-xs font-extrabold text-amber-300 cursor-pointer"
            >
              <Globe className="w-3.5 h-3.5" />
              <span>{t.langSwitch}</span>
            </button>
          </div>
        </header>

        {/* Active View Container — Edge-to-Edge Full Screen */}
        <main className="w-full px-3 sm:px-5 lg:px-6 py-3.5 sm:py-5 flex-1">
          {activeTab === 'studio' && (
            <StudioView
              lang={lang}
              t={t}
              audioBuffer={audioBuffer}
              setAudioBuffer={setAudioBuffer}
              allFilters={allFilters}
              selectedFilterId={selectedFilterId}
              setSelectedFilterId={setSelectedFilterId}
              activeParams={activeParams}
              ambientId={ambientId}
              setAmbientId={setAmbientId}
              ambientVolume={ambientVolume}
              setAmbientVolume={setAmbientVolume}
              onSaveRecording={handleSaveRecording}
              notify={notify}
            />
          )}

          {activeTab === 'video' && (
            <VideoVoiceView
              lang={lang}
              t={t}
              allFilters={allFilters}
              selectedFilterId={selectedFilterId}
              setSelectedFilterId={setSelectedFilterId}
              notify={notify}
            />
          )}

          {activeTab === 'reverse' && (
            <ReverseChallengeView
              lang={lang}
              t={t}
              studioBuffer={audioBuffer}
              notify={notify}
            />
          )}

          {activeTab === 'tts' && (
            <TextToVoiceView lang={lang} t={t} notify={notify} />
          )}

          {activeTab === 'mixer' && (
            <ProMixerView
              lang={lang}
              t={t}
              audioBuffer={audioBuffer}
              params={customMixerParams}
              setParams={setCustomMixerParams}
              onSaveCustomFilter={handleSaveCustomFilter}
              notify={notify}
            />
          )}

          {activeTab === 'trimmer' && (
            <TrimmerView
              lang={lang}
              t={t}
              audioBuffer={audioBuffer}
              onApplyTrim={(trimmed) => {
                setAudioBuffer(trimmed);
                setActiveTab('studio');
              }}
              notify={notify}
            />
          )}

          {activeTab === 'live' && (
            <LiveMicView
              lang={lang}
              t={t}
              allFilters={allFilters}
              selectedFilterId={selectedFilterId}
              setSelectedFilterId={setSelectedFilterId}
              notify={notify}
            />
          )}

          {activeTab === 'library' && (
            <LibraryView
              lang={lang}
              t={t}
              recordings={recordings}
              onToggleFavorite={async (rec) => {
                await saveRecording({ ...rec, isFavorite: !rec.isFavorite });
                setRecordings(await getAllRecordings());
              }}
              onRename={async (rec, newName) => {
                await saveRecording({ ...rec, name: newName });
                setRecordings(await getAllRecordings());
              }}
              onDelete={async (id) => {
                await deleteRecording(id);
                setRecordings(await getAllRecordings());
              }}
              onLoadInStudio={async (rec) => {
                const decoded = await decodeAudioBlob(rec.blob);
                setAudioBuffer(decoded);
                setSelectedFilterId(rec.filterId || 'original');
                setAmbientId(rec.ambientId || 'none');
                setAmbientVolume(rec.ambientVolume ?? 0.32);
                setActiveTab('studio');
              }}
              notify={notify}
            />
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-[#1E293B] border-t border-slate-700/90 px-1.5 pt-1.5 safe-bottom overflow-x-auto">
        <div className="flex items-center justify-between gap-1 min-w-max mx-auto">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex flex-col items-center justify-center px-2.5 py-1.5 rounded-xl min-w-[58px] transition-colors cursor-pointer ${
                  active ? 'bg-[#6366F1] text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {item.icon}
                <span className="text-[10px] font-bold mt-0.5 whitespace-nowrap">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Toast Notification (zero blur, solid crisp surface) */}
      {toast && (
        <div
          className={`fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-50 px-5 py-3 rounded-2xl border text-xs sm:text-sm font-bold text-white max-w-[92vw] text-center ${
            toast.type === 'success'
              ? 'bg-emerald-700 border-emerald-400'
              : toast.type === 'error'
              ? 'bg-red-700 border-red-400'
              : 'bg-[#1E293B] border-[#6366F1]'
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}

export default App;
