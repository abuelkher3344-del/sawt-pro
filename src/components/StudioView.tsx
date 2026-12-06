import React, { useEffect, useRef, useState } from 'react';
import {
  Mic,
  Square,
  Pause,
  Play,
  Upload,
  Save,
  Download,
  Share2,
  Bell,
  Sparkles,
  Volume2,
  Wand2,
} from 'lucide-react';
import {
  AmbientId,
  FilterCategory,
  Language,
  MemeSoundId,
  VoiceEffectParams,
  VoiceFilterPreset,
} from '../types';
import { AMBIENT_PRESETS, MEME_SOUNDS } from '../audio/presets';
import {
  buildEffectChain,
  computePlaybackRate,
  decodeAudioBlob,
  encodeMp3,
  encodeWav,
  formatTime,
  generateSampleVoiceBuffer,
  getAudioContext,
  renderProcessedAudio,
  shareAudioBlob,
  triggerDownload,
} from '../audio/audioEngine';
import { AmbientController, startAmbientSoundscape } from '../audio/ambientGenerator';
import { playMemeSound } from '../audio/memeSounds';
import { WaveformVisualizer } from './WaveformVisualizer';

interface StudioViewProps {
  lang: Language;
  t: Record<string, string>;
  audioBuffer: AudioBuffer | null;
  setAudioBuffer: (buf: AudioBuffer | null) => void;
  allFilters: VoiceFilterPreset[];
  selectedFilterId: string;
  setSelectedFilterId: (id: string) => void;
  activeParams: VoiceEffectParams;
  ambientId: AmbientId;
  setAmbientId: (id: AmbientId) => void;
  ambientVolume: number;
  setAmbientVolume: (v: number) => void;
  onSaveRecording: (blob: Blob, duration: number) => Promise<void>;
  notify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const StudioView: React.FC<StudioViewProps> = ({
  lang,
  t,
  audioBuffer,
  setAudioBuffer,
  allFilters,
  selectedFilterId,
  setSelectedFilterId,
  activeParams,
  ambientId,
  setAmbientId,
  ambientVolume,
  setAmbientVolume,
  onSaveRecording,
  notify,
}) => {
  const [isRecording, setIsRecording] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [category, setCategory] = useState<FilterCategory>('all');
  const [analyser, setAnalyser] = useState<AnalyserNode | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const micStreamRef = useRef<MediaStream | null>(null);
  const recordMixDestRef = useRef<MediaStreamAudioDestinationNode | null>(null);
  const timerRef = useRef<number | null>(null);

  // Playback refs
  const playbackSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const playbackCleanupRef = useRef<{ stopOscillators: () => void } | null>(null);
  const ambientCtrlRef = useRef<AmbientController | null>(null);

  const stopPlayback = () => {
    try {
      playbackSourceRef.current?.stop();
    } catch {
      // ignore
    }
    playbackSourceRef.current = null;
    playbackCleanupRef.current?.stopOscillators();
    playbackCleanupRef.current = null;
    ambientCtrlRef.current?.stop();
    ambientCtrlRef.current = null;
    setIsPlaying(false);
    if (!isRecording) setAnalyser(null);
  };

  useEffect(() => {
    return () => {
      stopPlayback();
      if (timerRef.current) window.clearInterval(timerRef.current);
      micStreamRef.current?.getTracks().forEach((tr) => tr.stop());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Update ambient volume smoothly during live playback
  useEffect(() => {
    ambientCtrlRef.current?.setVolume(ambientVolume);
  }, [ambientVolume]);

  const startRecording = async () => {
    stopPlayback();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      micStreamRef.current = stream;

      const ctx = getAudioContext();
      const micSource = ctx.createMediaStreamSource(stream);
      const liveAnalyser = ctx.createAnalyser();
      liveAnalyser.fftSize = 256;

      // Mix bus: Mic + Meme Soundboard -> MediaRecorder destination!
      const mixDest = ctx.createMediaStreamDestination();
      recordMixDestRef.current = mixDest;

      micSource.connect(liveAnalyser);
      micSource.connect(mixDest);
      setAnalyser(liveAnalyser);

      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : '';

      const recorder = mimeType
        ? new MediaRecorder(mixDest.stream, { mimeType })
        : new MediaRecorder(mixDest.stream);

      recordedChunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) recordedChunksRef.current.push(e.data);
      };

      recorder.onstop = async () => {
        const blob = new Blob(recordedChunksRef.current, {
          type: recorder.mimeType || 'audio/webm',
        });
        micStreamRef.current?.getTracks().forEach((tr) => tr.stop());
        micStreamRef.current = null;
        recordMixDestRef.current = null;
        setAnalyser(null);
        try {
          const decoded = await decodeAudioBlob(blob);
          setAudioBuffer(decoded);
        } catch {
          notify(t.micDenied, 'error');
        }
      };

      recorder.start(150);
      mediaRecorderRef.current = recorder;
      setRecordSeconds(0);
      setIsRecording(true);
      setIsPaused(false);

      timerRef.current = window.setInterval(() => {
        setRecordSeconds((s) => s + 1);
      }, 1000);
    } catch {
      notify(t.micDenied, 'error');
    }
  };

  const pauseOrResumeRecording = () => {
    const rec = mediaRecorderRef.current;
    if (!rec) return;
    if (rec.state === 'recording') {
      rec.pause();
      setIsPaused(true);
      if (timerRef.current) window.clearInterval(timerRef.current);
    } else if (rec.state === 'paused') {
      rec.resume();
      setIsPaused(false);
      timerRef.current = window.setInterval(() => {
        setRecordSeconds((s) => s + 1);
      }, 1000);
    }
  };

  const stopRecording = () => {
    if (timerRef.current) window.clearInterval(timerRef.current);
    timerRef.current = null;
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== 'inactive') {
      rec.stop();
    }
    setIsRecording(false);
    setIsPaused(false);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    stopPlayback();
    try {
      const decoded = await decodeAudioBlob(file);
      setAudioBuffer(decoded);
      notify(`${file.name} (${formatTime(decoded.duration)})`, 'success');
    } catch {
      notify(lang === 'ar' ? 'تعذر قراءة الملف الصوتي' : 'Could not decode audio file', 'error');
    } finally {
      e.target.value = '';
    }
  };

  const handleDemoSample = () => {
    stopPlayback();
    const demo = generateSampleVoiceBuffer();
    setAudioBuffer(demo);
    notify(
      lang === 'ar' ? 'تم تحميل عينة صوتية تجريبية — جرّب الفلاتر الآن!' : 'Demo voice loaded — try any filter now!',
      'info'
    );
  };

  const playWithFilter = (overrideParams?: VoiceEffectParams, overrideAmbient?: AmbientId) => {
    if (!audioBuffer) return;
    stopPlayback();

    const ctx = getAudioContext();
    const params = overrideParams ?? activeParams;
    const amb = overrideAmbient ?? ambientId;

    const src = ctx.createBufferSource();
    src.buffer = audioBuffer;
    src.playbackRate.setValueAtTime(computePlaybackRate(params), ctx.currentTime);

    const liveAnalyser = ctx.createAnalyser();
    liveAnalyser.fftSize = 256;

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.95, ctx.currentTime);
    masterGain.connect(liveAnalyser);
    liveAnalyser.connect(ctx.destination);

    const cleanup = buildEffectChain(ctx, src, masterGain, params);
    const ambCtrl = startAmbientSoundscape(ctx, masterGain, amb, ambientVolume);

    playbackSourceRef.current = src;
    playbackCleanupRef.current = cleanup;
    ambientCtrlRef.current = ambCtrl;
    setAnalyser(liveAnalyser);
    setIsPlaying(true);

    src.onended = () => {
      cleanup.stopOscillators();
      ambCtrl.stop();
      setIsPlaying(false);
      setAnalyser(null);
    };
    src.start(0);
  };

  const handleMemeClick = (id: MemeSoundId) => {
    const ctx = getAudioContext();
    playMemeSound(ctx, id, isRecording && !isPaused ? recordMixDestRef.current : null);
  };

  const handleExport = async (format: 'wav' | 'mp3' | 'share' | 'ringtone' | 'save') => {
    if (!audioBuffer) return;
    setIsExporting(true);
    try {
      const rendered = await renderProcessedAudio(
        audioBuffer,
        activeParams,
        ambientId,
        ambientVolume
      );
      const stamp = new Date().toISOString().slice(11, 19).replace(/:/g, '-');
      if (format === 'save') {
        const wavBlob = encodeWav(rendered);
        await onSaveRecording(wavBlob, rendered.duration);
        notify(t.savedSuccess, 'success');
      } else if (format === 'wav') {
        const wavBlob = encodeWav(rendered);
        triggerDownload(wavBlob, `sawt-pro-${selectedFilterId}-${stamp}.wav`);
        notify(t.exportedSuccess, 'success');
      } else if (format === 'mp3') {
        const mp3Blob = encodeMp3(rendered, 128);
        triggerDownload(mp3Blob, `sawt-pro-${selectedFilterId}-${stamp}.mp3`);
        notify(t.exportedSuccess, 'success');
      } else if (format === 'ringtone') {
        const mp3Blob = encodeMp3(rendered, 160);
        triggerDownload(mp3Blob, `sawt-pro-ringtone-${stamp}.mp3`);
        notify(
          lang === 'ar'
            ? 'تم حفظ نغمة الرنين بصيغة MP3 — يمكنك تعيينها من إعدادات الصوت في هاتفك!'
            : 'Ringtone saved as MP3 — set it from your phone Sound Settings!',
          'success'
        );
      } else if (format === 'share') {
        const mp3Blob = encodeMp3(rendered, 128);
        const shared = await shareAudioBlob(
          mp3Blob,
          `sawt-pro-${selectedFilterId}.mp3`,
          lang === 'ar' ? 'رسالة صوتية من تطبيق صوت برو' : 'Voice message from Sawt Pro'
        );
        if (!shared) {
          notify(
            lang === 'ar' ? 'تم تنزيل الملف للمشاركة على واتساب أو تليجرام' : 'File downloaded for sharing',
            'info'
          );
        }
      }
    } catch {
      notify(lang === 'ar' ? 'حدث خطأ أثناء المعالجة' : 'Error processing audio', 'error');
    } finally {
      setIsExporting(false);
    }
  };

  const filteredPresets = allFilters.filter((f) =>
    category === 'all' ? true : f.category === category
  );

  const categories: { id: FilterCategory; label: string }[] = [
    { id: 'all', label: t.catAll },
    { id: 'prank', label: t.catPrank },
    { id: 'creator', label: t.catCreator },
    { id: 'character', label: t.catCharacter },
    { id: 'space', label: t.catSpace },
    { id: 'custom', label: t.catCustom },
  ];

  return (
    <div className="space-y-5">
      {/* 1. Recorder & Waveform Stage */}
      <section className="rounded-2xl bg-[#1E293B] border border-slate-700/80 p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span
              className={`inline-block w-3 h-3 rounded-full ${
                isRecording
                  ? isPaused
                    ? 'bg-amber-400'
                    : 'bg-red-500 animate-rec-pulse'
                  : isPlaying
                  ? 'bg-emerald-400'
                  : 'bg-slate-600'
              }`}
            />
            <span className="font-mono text-lg font-bold text-slate-100">
              {isRecording
                ? formatTime(recordSeconds)
                : audioBuffer
                ? formatTime(audioBuffer.duration)
                : '00:00'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="audio/*"
              onChange={handleImportFile}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#0F172A] hover:bg-slate-800 border border-slate-700 text-xs sm:text-sm font-semibold text-slate-200 transition-colors cursor-pointer"
            >
              <Upload className="w-4 h-4 text-[#6366F1]" />
              <span>{t.importAudio}</span>
            </button>
            <button
              type="button"
              onClick={handleDemoSample}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#0F172A] hover:bg-slate-800 border border-amber-500/40 text-xs sm:text-sm font-semibold text-amber-300 transition-colors cursor-pointer"
            >
              <Sparkles className="w-4 h-4 text-[#F59E0B]" />
              <span>{t.demoSample}</span>
            </button>
          </div>
        </div>

        <WaveformVisualizer
          analyser={analyser}
          isActive={isRecording || isPlaying}
          audioBuffer={audioBuffer}
          accentColor={isRecording ? 'red' : 'indigo'}
          height={108}
        />

        {/* Primary Recording / Playback Controls */}
        <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
          {!isRecording ? (
            <button
              type="button"
              onClick={startRecording}
              className="inline-flex items-center gap-2.5 px-6 py-3 rounded-2xl bg-[#6366F1] hover:bg-indigo-500 text-white font-bold text-sm sm:text-base transition-colors cursor-pointer"
            >
              <Mic className="w-5 h-5" />
              <span>{t.recordStart}</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={pauseOrResumeRecording}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm transition-colors cursor-pointer"
              >
                {isPaused ? <Play className="w-5 h-5" /> : <Pause className="w-5 h-5" />}
                <span>{isPaused ? t.recordResume : t.recordPause}</span>
              </button>
              <button
                type="button"
                onClick={stopRecording}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-red-600 hover:bg-red-500 text-white font-bold text-sm transition-colors cursor-pointer"
              >
                <Square className="w-5 h-5 fill-current" />
                <span>{t.recordStop}</span>
              </button>
            </>
          )}

          {audioBuffer && !isRecording && (
            <button
              type="button"
              onClick={() => (isPlaying ? stopPlayback() : playWithFilter())}
              className={`inline-flex items-center gap-2 px-6 py-3 rounded-2xl font-bold text-sm sm:text-base transition-colors cursor-pointer ${
                isPlaying
                  ? 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                  : 'bg-emerald-600 text-white hover:bg-emerald-500'
              }`}
            >
              {isPlaying ? <Square className="w-5 h-5 fill-current" /> : <Play className="w-5 h-5 fill-current" />}
              <span>{isPlaying ? t.stopPlaying : t.playFiltered}</span>
            </button>
          )}
        </div>

        <p className="text-center text-xs text-slate-400">
          {isRecording ? t.recordingHint : !audioBuffer ? t.noAudioYet : ''}
        </p>

        {/* Export & Share Bar */}
        {audioBuffer && !isRecording && (
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-2 border-t border-slate-700/70">
            <button
              type="button"
              disabled={isExporting}
              onClick={() => handleExport('save')}
              className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-[#0F172A] hover:bg-slate-800 border border-indigo-500/40 text-xs font-bold text-indigo-300 transition-colors cursor-pointer disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              <span>{t.saveToLibrary}</span>
            </button>
            <button
              type="button"
              disabled={isExporting}
              onClick={() => handleExport('wav')}
              className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-[#0F172A] hover:bg-slate-800 border border-slate-700 text-xs font-bold text-slate-200 transition-colors cursor-pointer disabled:opacity-50"
            >
              <Download className="w-4 h-4 text-[#6366F1]" />
              <span>{t.exportWav}</span>
            </button>
            <button
              type="button"
              disabled={isExporting}
              onClick={() => handleExport('mp3')}
              className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-[#0F172A] hover:bg-slate-800 border border-slate-700 text-xs font-bold text-slate-200 transition-colors cursor-pointer disabled:opacity-50"
            >
              <Download className="w-4 h-4 text-[#F59E0B]" />
              <span>{t.exportMp3}</span>
            </button>
            <button
              type="button"
              disabled={isExporting}
              onClick={() => handleExport('share')}
              className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-xs font-bold text-emerald-300 transition-colors cursor-pointer disabled:opacity-50"
            >
              <Share2 className="w-4 h-4" />
              <span>{t.shareWhatsApp}</span>
            </button>
            <button
              type="button"
              disabled={isExporting}
              onClick={() => handleExport('ringtone')}
              className="col-span-2 sm:col-span-1 flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-xs font-bold text-amber-300 transition-colors cursor-pointer disabled:opacity-50"
            >
              <Bell className="w-4 h-4" />
              <span>{t.saveRingtone}</span>
            </button>
          </div>
        )}
      </section>

      {/* 2. Quick Meme Soundboard */}
      <section className="rounded-2xl bg-[#1E293B] border border-slate-700/80 p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-200 flex items-center gap-2">
            <span>🎭</span>
            <span>{t.memeTitle}</span>
          </h2>
          {isRecording && (
            <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-red-500/20 text-red-300 border border-red-500/40">
              LIVE MIX ON
            </span>
          )}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          {MEME_SOUNDS.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => handleMemeClick(m.id)}
              className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border text-xs sm:text-sm font-bold transition-colors active:scale-95 cursor-pointer ${m.color}`}
            >
              <span className="text-lg">{m.emoji}</span>
              <span>{lang === 'ar' ? m.nameAr : m.nameEn}</span>
            </button>
          ))}
        </div>
      </section>

      {/* 3. Voice Filters Library (24+ Filters) */}
      <section className="rounded-2xl bg-[#1E293B] border border-slate-700/80 p-4 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-extrabold text-slate-100 flex items-center gap-2">
            <Wand2 className="w-5 h-5 text-[#6366F1]" />
            <span>{t.filtersTitle}</span>
          </h2>
          <div className="flex flex-wrap gap-1.5">
            {categories.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setCategory(c.id)}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  category === c.id
                    ? 'bg-[#6366F1] text-white'
                    : 'bg-[#0F172A] text-slate-300 hover:bg-slate-800 border border-slate-700'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
          {filteredPresets.map((preset) => {
            const active = selectedFilterId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => {
                  setSelectedFilterId(preset.id);
                  if (audioBuffer && !isRecording) {
                    playWithFilter(preset.params, ambientId);
                  }
                }}
                className={`text-start p-3 rounded-xl border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#6366F1]/20 border-[#6366F1] text-white'
                    : 'bg-[#0F172A] border-slate-700/80 hover:border-slate-500 text-slate-200'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="text-2xl leading-none">{preset.emoji}</span>
                  {preset.id === 'podcast' && (
                    <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40">
                      PRO
                    </span>
                  )}
                  {active && (
                    <span className="w-2.5 h-2.5 rounded-full bg-[#F59E0B]" />
                  )}
                </div>
                <div className="font-bold text-xs sm:text-sm truncate">
                  {lang === 'ar' ? preset.nameAr : preset.nameEn}
                </div>
                <div className="text-[11px] text-slate-400 line-clamp-1 mt-0.5">
                  {lang === 'ar' ? preset.descAr : preset.descEn}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 4. Ambient Soundscapes */}
      <section className="rounded-2xl bg-[#1E293B] border border-slate-700/80 p-4 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-extrabold text-slate-100 flex items-center gap-2">
            <Volume2 className="w-5 h-5 text-[#F59E0B]" />
            <span>{t.ambientTitle}</span>
          </h2>
          <div className="flex items-center gap-3 w-full sm:w-64">
            <span className="text-xs text-slate-300 whitespace-nowrap font-semibold">
              {t.ambientVolume}: {Math.round(ambientVolume * 100)}%
            </span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={ambientVolume}
              onChange={(e) => setAmbientVolume(parseFloat(e.target.value))}
              className="studio-slider gold"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {AMBIENT_PRESETS.map((amb) => {
            const active = ambientId === amb.id;
            return (
              <button
                key={amb.id}
                type="button"
                onClick={() => {
                  setAmbientId(amb.id);
                  if (audioBuffer && isPlaying) {
                    playWithFilter(activeParams, amb.id);
                  }
                }}
                className={`flex items-center gap-2 px-3 py-2.5 rounded-xl border text-xs sm:text-sm font-bold transition-colors cursor-pointer ${
                  active
                    ? 'bg-amber-500/20 border-[#F59E0B] text-amber-200'
                    : 'bg-[#0F172A] border-slate-700/80 hover:border-slate-500 text-slate-300'
                }`}
              >
                <span className="text-lg">{amb.emoji}</span>
                <span className="truncate">{lang === 'ar' ? amb.nameAr : amb.nameEn}</span>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
};
