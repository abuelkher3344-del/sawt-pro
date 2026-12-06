import React, { useEffect, useRef, useState } from 'react';
import { Sliders, Play, Square, Save, RotateCcw } from 'lucide-react';
import { Language, VoiceEffectParams } from '../types';
import { DEFAULT_EFFECT_PARAMS } from '../audio/presets';
import { buildEffectChain, getAudioContext } from '../audio/audioEngine';
import { processPitchAndSpeedBuffer } from '../audio/dspEngine';

interface ProMixerViewProps {
  lang: Language;
  t: Record<string, string>;
  audioBuffer: AudioBuffer | null;
  params: VoiceEffectParams;
  setParams: (p: VoiceEffectParams) => void;
  onSaveCustomFilter: (name: string, params: VoiceEffectParams) => Promise<void>;
  notify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const ProMixerView: React.FC<ProMixerViewProps> = ({
  lang,
  t,
  audioBuffer,
  params,
  setParams,
  onSaveCustomFilter,
  notify,
}) => {
  const [filterName, setFilterName] = useState('');
  const [isPlaying, setIsPlaying] = useState(false);
  const srcRef = useRef<AudioBufferSourceNode | null>(null);
  const cleanupRef = useRef<{ stopOscillators: () => void } | null>(null);

  const stopPlay = () => {
    try {
      srcRef.current?.stop();
    } catch {
      // ignore
    }
    srcRef.current = null;
    cleanupRef.current?.stopOscillators();
    cleanupRef.current = null;
    setIsPlaying(false);
  };

  useEffect(() => () => stopPlay(), []);

  const togglePreview = () => {
    if (!audioBuffer) {
      notify(t.noAudioYet, 'info');
      return;
    }
    if (isPlaying) {
      stopPlay();
      return;
    }
    const ctx = getAudioContext();
    const processed = processPitchAndSpeedBuffer(
      ctx,
      audioBuffer,
      params.pitch,
      params.speed,
      params.preservePitch !== false
    );
    const src = ctx.createBufferSource();
    src.buffer = processed;
    src.playbackRate.setValueAtTime(1.0, ctx.currentTime);
    cleanupRef.current = buildEffectChain(ctx, src, ctx.destination, params);
    src.onended = () => {
      cleanupRef.current?.stopOscillators();
      setIsPlaying(false);
    };
    srcRef.current = src;
    setIsPlaying(true);
    src.start(0);
  };

  const handleSave = async () => {
    const trimmed = filterName.trim();
    if (!trimmed) {
      notify(lang === 'ar' ? 'اكتب اسماً للفلتر أولاً' : 'Enter a name for your filter first', 'info');
      return;
    }
    await onSaveCustomFilter(trimmed, { ...params });
    setFilterName('');
    notify(t.filterSaved, 'success');
  };

  const update = <K extends keyof VoiceEffectParams>(key: K, val: VoiceEffectParams[K]) => {
    setParams({ ...params, [key]: val });
  };

  return (
    <div className="space-y-5">
      <section className="rounded-2xl bg-[#1E293B] border border-slate-700/80 p-5 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold text-slate-100 flex items-center gap-2">
              <Sliders className="w-5 h-5 text-[#F59E0B]" />
              <span>{t.mixerTitle}</span>
            </h2>
            <p className="text-xs sm:text-sm text-slate-400 mt-1">{t.mixerSubtitle}</p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setParams({ ...DEFAULT_EFFECT_PARAMS })}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0F172A] hover:bg-slate-800 border border-slate-700 text-xs font-bold text-slate-300 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>{t.resetMixer}</span>
            </button>
            <button
              type="button"
              onClick={togglePreview}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold cursor-pointer ${
                isPlaying
                  ? 'bg-amber-500 text-slate-950'
                  : 'bg-emerald-600 hover:bg-emerald-500 text-white'
              }`}
            >
              {isPlaying ? <Square className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current" />}
              <span>{isPlaying ? t.stopPlaying : t.playFiltered}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {/* Pitch */}
          <div className="rounded-xl bg-[#0F172A] border border-slate-700/70 p-3.5 space-y-2">
            <div className="flex justify-between text-xs font-bold">
              <span>{t.pitchLabel}</span>
              <span className="text-[#6366F1]">{params.pitch > 0 ? `+${params.pitch}` : params.pitch} st</span>
            </div>
            <input
              type="range"
              min={-12}
              max={12}
              step={0.5}
              value={params.pitch}
              onChange={(e) => update('pitch', parseFloat(e.target.value))}
              className="studio-slider"
            />
          </div>

          {/* Formant Shift */}
          <div className="rounded-xl bg-[#0F172A] border border-slate-700/70 p-3.5 space-y-2">
            <div className="flex justify-between text-xs font-bold">
              <span>{t.formantLabel}</span>
              <span className="text-emerald-400">
                {(params.formantShift ?? 0) > 0
                  ? `+${Math.round((params.formantShift ?? 0) * 100)}%`
                  : `${Math.round((params.formantShift ?? 0) * 100)}%`}
              </span>
            </div>
            <input
              type="range"
              min={-1}
              max={1}
              step={0.05}
              value={params.formantShift ?? 0}
              onChange={(e) => update('formantShift', parseFloat(e.target.value))}
              className="studio-slider"
            />
          </div>

          {/* Speed */}
          <div className="rounded-xl bg-[#0F172A] border border-slate-700/70 p-3.5 space-y-2">
            <div className="flex justify-between text-xs font-bold">
              <span>{t.speedLabel}</span>
              <span className="text-[#F59E0B]">{params.speed.toFixed(2)}x</span>
            </div>
            <input
              type="range"
              min={0.5}
              max={2.5}
              step={0.05}
              value={params.speed}
              onChange={(e) => update('speed', parseFloat(e.target.value))}
              className="studio-slider gold"
            />
          </div>

          {/* Echo */}
          <div className="rounded-xl bg-[#0F172A] border border-slate-700/70 p-3.5 space-y-2">
            <div className="flex justify-between text-xs font-bold">
              <span>{t.echoLabel}</span>
              <span className="text-[#6366F1]">{params.echo}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={params.echo}
              onChange={(e) => update('echo', parseInt(e.target.value, 10))}
              className="studio-slider"
            />
          </div>

          {/* Reverb Decay */}
          <div className="rounded-xl bg-[#0F172A] border border-slate-700/70 p-3.5 space-y-2">
            <div className="flex justify-between text-xs font-bold">
              <span>{t.reverbLabel}</span>
              <span className="text-[#F59E0B]">{params.reverbDecay.toFixed(1)}s</span>
            </div>
            <input
              type="range"
              min={0}
              max={3.5}
              step={0.1}
              value={params.reverbDecay}
              onChange={(e) => update('reverbDecay', parseFloat(e.target.value))}
              className="studio-slider gold"
            />
          </div>

          {/* Bass */}
          <div className="rounded-xl bg-[#0F172A] border border-slate-700/70 p-3.5 space-y-2">
            <div className="flex justify-between text-xs font-bold">
              <span>{t.bassLabel}</span>
              <span className="text-[#6366F1]">{params.bass > 0 ? `+${params.bass}` : params.bass} dB</span>
            </div>
            <input
              type="range"
              min={-15}
              max={15}
              step={1}
              value={params.bass}
              onChange={(e) => update('bass', parseInt(e.target.value, 10))}
              className="studio-slider"
            />
          </div>

          {/* Treble */}
          <div className="rounded-xl bg-[#0F172A] border border-slate-700/70 p-3.5 space-y-2">
            <div className="flex justify-between text-xs font-bold">
              <span>{t.trebleLabel}</span>
              <span className="text-[#F59E0B]">{params.treble > 0 ? `+${params.treble}` : params.treble} dB</span>
            </div>
            <input
              type="range"
              min={-15}
              max={15}
              step={1}
              value={params.treble}
              onChange={(e) => update('treble', parseInt(e.target.value, 10))}
              className="studio-slider gold"
            />
          </div>

          {/* Distortion */}
          <div className="rounded-xl bg-[#0F172A] border border-slate-700/70 p-3.5 space-y-2">
            <div className="flex justify-between text-xs font-bold">
              <span>{t.distortionLabel}</span>
              <span className="text-red-400">{params.distortion}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={params.distortion}
              onChange={(e) => update('distortion', parseInt(e.target.value, 10))}
              className="studio-slider"
            />
          </div>

          {/* Ring Modulator */}
          <div className="rounded-xl bg-[#0F172A] border border-slate-700/70 p-3.5 space-y-2">
            <div className="flex justify-between text-xs font-bold">
              <span>{t.ringModLabel}</span>
              <span className="text-indigo-300">{params.ringModFreq || 0} Hz</span>
            </div>
            <input
              type="range"
              min={0}
              max={180}
              step={5}
              value={params.ringModFreq || 0}
              onChange={(e) => update('ringModFreq', parseInt(e.target.value, 10))}
              className="studio-slider"
            />
          </div>
        </div>

        {/* Preserve Pitch Toggle */}
        <button
          type="button"
          onClick={() => update('preservePitch', params.preservePitch === false)}
          className={`inline-flex items-center gap-3 px-4 py-2 rounded-xl border text-xs font-bold cursor-pointer ${
            params.preservePitch !== false
              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200'
              : 'bg-[#0F172A] border-slate-700 text-slate-300'
          }`}
        >
          <span>{t.preservePitchLabel}:</span>
          <span className="font-extrabold">
            {params.preservePitch !== false ? t.preservePitchOn : t.preservePitchOff}
          </span>
        </button>

        {/* Save Custom Filter */}
        <div className="flex flex-col sm:flex-row gap-2.5 pt-3 border-t border-slate-700/70">
          <input
            type="text"
            value={filterName}
            onChange={(e) => setFilterName(e.target.value)}
            placeholder={t.saveFilterPlaceholder}
            className="flex-1 rounded-xl bg-[#0F172A] border border-slate-700 focus:border-[#6366F1] px-4 py-2.5 text-sm text-slate-100 outline-none"
          />
          <button
            type="button"
            onClick={handleSave}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#F59E0B] hover:bg-amber-400 text-slate-950 font-extrabold text-sm cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>{t.saveCustomFilter}</span>
          </button>
        </div>
      </section>
    </div>
  );
};
