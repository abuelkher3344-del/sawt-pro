import React, { useEffect, useRef, useState } from 'react';
import { Radio, AlertTriangle, Mic, Square, Volume2 } from 'lucide-react';
import { Language, VoiceFilterPreset } from '../types';
import { buildEffectChain, getAudioContext } from '../audio/audioEngine';
import { WaveformVisualizer } from './WaveformVisualizer';

interface LiveMicViewProps {
  lang: Language;
  t: Record<string, string>;
  allFilters: VoiceFilterPreset[];
  selectedFilterId: string;
  setSelectedFilterId: (id: string) => void;
  notify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const LiveMicView: React.FC<LiveMicViewProps> = ({
  lang,
  t,
  allFilters,
  selectedFilterId,
  setSelectedFilterId,
  notify,
}) => {
  const [isLive, setIsLive] = useState(false);
  const [outputGain, setOutputGain] = useState(0.85);
  const [analyser, setAnalyser] = useState<AnalyserNode | null>(null);

  const streamRef = useRef<MediaStream | null>(null);
  const micSrcRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);
  const cleanupRef = useRef<{ stopOscillators: () => void } | null>(null);

  const activeFilter =
    allFilters.find((f) => f.id === selectedFilterId) || allFilters[0];

  const stopLive = () => {
    cleanupRef.current?.stopOscillators();
    cleanupRef.current = null;
    try {
      micSrcRef.current?.disconnect();
      gainNodeRef.current?.disconnect();
    } catch {
      // ignore
    }
    micSrcRef.current = null;
    gainNodeRef.current = null;
    streamRef.current?.getTracks().forEach((tr) => tr.stop());
    streamRef.current = null;
    setAnalyser(null);
    setIsLive(false);
  };

  useEffect(() => () => stopLive(), []);

  useEffect(() => {
    if (gainNodeRef.current) {
      const ctx = getAudioContext();
      gainNodeRef.current.gain.setTargetAtTime(outputGain, ctx.currentTime, 0.04);
    }
  }, [outputGain]);

  // Re-wire effect chain seamlessly when filter changes while live
  useEffect(() => {
    if (!isLive || !micSrcRef.current || !gainNodeRef.current) return;
    const ctx = getAudioContext();
    cleanupRef.current?.stopOscillators();
    try {
      micSrcRef.current.disconnect();
    } catch {
      // ignore
    }
    cleanupRef.current = buildEffectChain(
      ctx,
      micSrcRef.current,
      gainNodeRef.current,
      activeFilter.params,
      { useRealtimePitchShift: true }
    );
  }, [activeFilter, isLive]);

  const startLive = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: false,
        },
      });
      streamRef.current = stream;
      const ctx = getAudioContext();
      const micSrc = ctx.createMediaStreamSource(stream);
      const outGain = ctx.createGain();
      outGain.gain.setValueAtTime(outputGain, ctx.currentTime);

      const liveAnalyser = ctx.createAnalyser();
      liveAnalyser.fftSize = 256;

      outGain.connect(liveAnalyser);
      liveAnalyser.connect(ctx.destination);

      cleanupRef.current = buildEffectChain(ctx, micSrc, outGain, activeFilter.params, {
        useRealtimePitchShift: true,
      });

      micSrcRef.current = micSrc;
      gainNodeRef.current = outGain;
      setAnalyser(liveAnalyser);
      setIsLive(true);
    } catch {
      notify(t.micDenied, 'error');
    }
  };

  return (
    <div className="space-y-5">
      <section className="rounded-2xl bg-[#1E293B] border border-slate-700/80 p-5 space-y-4">
        <div>
          <h2 className="text-lg font-extrabold text-slate-100 flex items-center gap-2">
            <Radio className="w-5 h-5 text-emerald-400" />
            <span>{t.liveTitle}</span>
          </h2>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">{t.liveSubtitle}</p>
        </div>

        {/* Headphone Warning Banner */}
        <div className="rounded-xl bg-amber-500/15 border border-amber-500/40 p-3.5 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-[#F59E0B] shrink-0 mt-0.5" />
          <div className="text-xs sm:text-sm">
            <div className="font-extrabold text-amber-300">{t.liveWarningTitle}</div>
            <div className="text-amber-100/85 mt-0.5">{t.liveWarningText}</div>
          </div>
        </div>

        <WaveformVisualizer
          analyser={analyser}
          isActive={isLive}
          accentColor="gold"
          height={108}
        />

        <div className="flex flex-wrap items-center justify-between gap-4">
          <button
            type="button"
            onClick={isLive ? stopLive : startLive}
            className={`inline-flex items-center gap-2.5 px-6 py-3 rounded-2xl font-extrabold text-sm sm:text-base transition-colors cursor-pointer ${
              isLive
                ? 'bg-red-600 hover:bg-red-500 text-white'
                : 'bg-emerald-600 hover:bg-emerald-500 text-white'
            }`}
          >
            {isLive ? <Square className="w-5 h-5 fill-current" /> : <Mic className="w-5 h-5" />}
            <span>{isLive ? t.liveStop : t.liveStart}</span>
          </button>

          <div className="flex items-center gap-3 w-full sm:w-64">
            <Volume2 className="w-5 h-5 text-[#F59E0B] shrink-0" />
            <span className="text-xs font-bold text-slate-300 whitespace-nowrap">
              {t.liveGain}: {Math.round(outputGain * 100)}%
            </span>
            <input
              type="range"
              min={0}
              max={1.4}
              step={0.05}
              value={outputGain}
              onChange={(e) => setOutputGain(parseFloat(e.target.value))}
              className="studio-slider gold"
            />
          </div>
        </div>
      </section>

      {/* Filter quick-switcher for Live Mic */}
      <section className="rounded-2xl bg-[#1E293B] border border-slate-700/80 p-4 space-y-3">
        <h3 className="text-sm font-bold text-slate-200">{t.filtersTitle}</h3>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {allFilters.map((f) => {
            const active = selectedFilterId === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setSelectedFilterId(f.id)}
                className={`flex items-center gap-2 p-2.5 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#6366F1]/20 border-[#6366F1] text-white'
                    : 'bg-[#0F172A] border-slate-700/80 text-slate-300 hover:border-slate-500'
                }`}
              >
                <span className="text-lg">{f.emoji}</span>
                <span className="truncate">{lang === 'ar' ? f.nameAr : f.nameEn}</span>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
};
