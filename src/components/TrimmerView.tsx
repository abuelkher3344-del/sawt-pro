import React, { useEffect, useRef, useState } from 'react';
import { Scissors, Play, Square, Check } from 'lucide-react';
import { Language } from '../types';
import { formatTime, getAudioContext, trimAudioBuffer } from '../audio/audioEngine';
import { WaveformVisualizer } from './WaveformVisualizer';

interface TrimmerViewProps {
  lang: Language;
  t: Record<string, string>;
  audioBuffer: AudioBuffer | null;
  onApplyTrim: (trimmed: AudioBuffer) => void;
  notify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const TrimmerView: React.FC<TrimmerViewProps> = ({
  t,
  audioBuffer,
  onApplyTrim,
  notify,
}) => {
  const duration = audioBuffer ? audioBuffer.duration : 0;
  const [startSec, setStartSec] = useState(0);
  const [endSec, setEndSec] = useState(duration);
  const [isPlaying, setIsPlaying] = useState(false);
  const [analyser, setAnalyser] = useState<AnalyserNode | null>(null);
  const srcRef = useRef<AudioBufferSourceNode | null>(null);

  useEffect(() => {
    setStartSec(0);
    setEndSec(audioBuffer ? audioBuffer.duration : 0);
  }, [audioBuffer]);

  const stopPlay = () => {
    try {
      srcRef.current?.stop();
    } catch {
      // ignore
    }
    srcRef.current = null;
    setIsPlaying(false);
    setAnalyser(null);
  };

  useEffect(() => () => stopPlay(), []);

  const previewSelection = () => {
    if (!audioBuffer) return;
    if (isPlaying) {
      stopPlay();
      return;
    }
    const ctx = getAudioContext();
    const src = ctx.createBufferSource();
    src.buffer = audioBuffer;
    const liveAnalyser = ctx.createAnalyser();
    liveAnalyser.fftSize = 256;
    src.connect(liveAnalyser);
    liveAnalyser.connect(ctx.destination);
    src.onended = () => {
      setIsPlaying(false);
      setAnalyser(null);
    };
    srcRef.current = src;
    setAnalyser(liveAnalyser);
    setIsPlaying(true);
    const clipDur = Math.max(0.1, endSec - startSec);
    src.start(0, startSec, clipDur);
  };

  const handleTrim = () => {
    if (!audioBuffer) return;
    stopPlay();
    const trimmed = trimAudioBuffer(audioBuffer, startSec, endSec);
    onApplyTrim(trimmed);
    notify(t.trimApplied, 'success');
  };

  const startRatio = duration > 0 ? startSec / duration : 0;
  const endRatio = duration > 0 ? endSec / duration : 1;

  return (
    <div className="space-y-5">
      <section className="rounded-2xl bg-[#1E293B] border border-slate-700/80 p-5 space-y-4">
        <div>
          <h2 className="text-lg font-extrabold text-slate-100 flex items-center gap-2">
            <Scissors className="w-5 h-5 text-[#6366F1]" />
            <span>{t.trimmerTitle}</span>
          </h2>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">{t.trimmerSubtitle}</p>
        </div>

        {!audioBuffer ? (
          <div className="rounded-xl bg-[#0F172A] border border-slate-700/80 p-8 text-center text-sm text-slate-400">
            {t.noAudioYet}
          </div>
        ) : (
          <>
            <WaveformVisualizer
              analyser={analyser}
              isActive={isPlaying}
              audioBuffer={audioBuffer}
              accentColor="gold"
              height={120}
              trimStartRatio={startRatio}
              trimEndRatio={endRatio}
            />

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-xl bg-[#0F172A] border border-slate-700/70 p-3.5 space-y-2">
                <div className="flex justify-between text-xs font-bold">
                  <span>{t.startSec}</span>
                  <span className="font-mono text-[#6366F1]">{startSec.toFixed(2)}s</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={Math.max(0, endSec - 0.15)}
                  step={0.05}
                  value={startSec}
                  onChange={(e) => setStartSec(parseFloat(e.target.value))}
                  className="studio-slider"
                />
              </div>

              <div className="rounded-xl bg-[#0F172A] border border-slate-700/70 p-3.5 space-y-2">
                <div className="flex justify-between text-xs font-bold">
                  <span>{t.endSec}</span>
                  <span className="font-mono text-[#F59E0B]">{endSec.toFixed(2)}s</span>
                </div>
                <input
                  type="range"
                  min={Math.min(duration, startSec + 0.15)}
                  max={duration}
                  step={0.05}
                  value={endSec}
                  onChange={(e) => setEndSec(parseFloat(e.target.value))}
                  className="studio-slider gold"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <div className="text-xs font-bold text-slate-300">
                {t.selectedDuration}:{' '}
                <span className="font-mono text-[#F59E0B]">
                  {formatTime(Math.max(0, endSec - startSec))}
                </span>{' '}
                ({(endSec - startSec).toFixed(2)}s)
              </div>

              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={previewSelection}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs sm:text-sm font-bold cursor-pointer"
                >
                  {isPlaying ? <Square className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current" />}
                  <span>{isPlaying ? t.stopPlaying : t.previewSelection}</span>
                </button>
                <button
                  type="button"
                  onClick={handleTrim}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#6366F1] hover:bg-indigo-500 text-white text-xs sm:text-sm font-extrabold cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>{t.applyTrim}</span>
                </button>
              </div>
            </div>
          </>
        )}
      </section>
    </div>
  );
};
