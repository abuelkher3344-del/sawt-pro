import React, { useEffect, useRef, useState } from 'react';
import { RotateCcw, Mic, Square, Play, Download, ArrowDownToLine } from 'lucide-react';
import { Language } from '../types';
import {
  decodeAudioBlob,
  encodeWav,
  formatTime,
  getAudioContext,
  reverseAudioBuffer,
  triggerDownload,
} from '../audio/audioEngine';
import { WaveformVisualizer } from './WaveformVisualizer';

interface ReverseChallengeViewProps {
  lang: Language;
  t: Record<string, string>;
  studioBuffer: AudioBuffer | null;
  notify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const ReverseChallengeView: React.FC<ReverseChallengeViewProps> = ({
  lang,
  t,
  studioBuffer,
  notify,
}) => {
  const [originalBuf, setOriginalBuf] = useState<AudioBuffer | null>(null);
  const [reversedBuf, setReversedBuf] = useState<AudioBuffer | null>(null);
  const [attemptBuf, setAttemptBuf] = useState<AudioBuffer | null>(null);
  const [attemptReversedBuf, setAttemptReversedBuf] = useState<AudioBuffer | null>(null);

  const [recordingTarget, setRecordingTarget] = useState<'original' | 'attempt' | null>(null);
  const [playingTag, setPlayingTag] = useState<string | null>(null);
  const [analyser, setAnalyser] = useState<AnalyserNode | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const sourceRef = useRef<AudioBufferSourceNode | null>(null);

  const stopPlay = () => {
    try {
      sourceRef.current?.stop();
    } catch {
      // ignore
    }
    sourceRef.current = null;
    setPlayingTag(null);
    if (!recordingTarget) setAnalyser(null);
  };

  useEffect(() => {
    return () => {
      stopPlay();
      streamRef.current?.getTracks().forEach((tr) => tr.stop());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadFromStudio = () => {
    if (!studioBuffer) {
      notify(t.noAudioYet, 'info');
      return;
    }
    setOriginalBuf(studioBuffer);
    setReversedBuf(reverseAudioBuffer(studioBuffer));
    notify(lang === 'ar' ? 'تم عكس الصوت وجاهز للتحدي!' : 'Audio reversed and ready!', 'success');
  };

  const startRec = async (target: 'original' | 'attempt') => {
    stopPlay();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const ctx = getAudioContext();
      const src = ctx.createMediaStreamSource(stream);
      const liveAnalyser = ctx.createAnalyser();
      liveAnalyser.fftSize = 256;
      src.connect(liveAnalyser);
      setAnalyser(liveAnalyser);

      const rec = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((tr) => tr.stop());
        setAnalyser(null);
        const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
        const decoded = await decodeAudioBlob(blob);
        if (target === 'original') {
          setOriginalBuf(decoded);
          setReversedBuf(reverseAudioBuffer(decoded));
        } else {
          setAttemptBuf(decoded);
          setAttemptReversedBuf(reverseAudioBuffer(decoded));
        }
      };
      rec.start();
      recorderRef.current = rec;
      setRecordingTarget(target);
    } catch {
      notify(t.micDenied, 'error');
    }
  };

  const stopRec = () => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
    setRecordingTarget(null);
  };

  const playBuf = (buf: AudioBuffer | null, tag: string) => {
    if (!buf) return;
    if (playingTag === tag) {
      stopPlay();
      return;
    }
    stopPlay();
    const ctx = getAudioContext();
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const liveAnalyser = ctx.createAnalyser();
    liveAnalyser.fftSize = 256;
    src.connect(liveAnalyser);
    liveAnalyser.connect(ctx.destination);
    src.onended = () => {
      setPlayingTag(null);
      setAnalyser(null);
    };
    sourceRef.current = src;
    setAnalyser(liveAnalyser);
    setPlayingTag(tag);
    src.start(0);
  };

  return (
    <div className="space-y-5">
      <section className="rounded-2xl bg-[#1E293B] border border-slate-700/80 p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold text-slate-100 flex items-center gap-2">
              <RotateCcw className="w-5 h-5 text-[#6366F1]" />
              <span>{t.reverseTitle}</span>
            </h2>
            <p className="text-xs sm:text-sm text-slate-400 mt-1">{t.reverseSubtitle}</p>
          </div>
          {studioBuffer && (
            <button
              type="button"
              onClick={loadFromStudio}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0F172A] hover:bg-slate-800 border border-[#6366F1]/50 text-xs font-bold text-indigo-300 cursor-pointer"
            >
              <ArrowDownToLine className="w-4 h-4" />
              <span>{t.useCurrentAudio}</span>
            </button>
          )}
        </div>

        <WaveformVisualizer
          analyser={analyser}
          isActive={Boolean(recordingTarget || playingTag)}
          audioBuffer={reversedBuf || originalBuf}
          accentColor={recordingTarget ? 'red' : 'gold'}
          height={96}
        />

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Step 1 & 2 */}
          <div className="rounded-xl bg-[#0F172A] border border-slate-700/80 p-4 space-y-3">
            <h3 className="text-sm font-extrabold text-indigo-300">{t.step1Title}</h3>
            <div className="flex flex-wrap gap-2">
              {recordingTarget === 'original' ? (
                <button
                  type="button"
                  onClick={stopRec}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-red-600 text-white text-xs font-bold cursor-pointer"
                >
                  <Square className="w-4 h-4 fill-current" />
                  <span>{t.recordStop}</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={recordingTarget !== null}
                  onClick={() => startRec('original')}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#6366F1] hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  <Mic className="w-4 h-4" />
                  <span>{t.recordStart}</span>
                </button>
              )}

              {originalBuf && (
                <button
                  type="button"
                  onClick={() => playBuf(originalBuf, 'orig')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>
                    {t.playOriginal} ({formatTime(originalBuf.duration)})
                  </span>
                </button>
              )}
            </div>

            {reversedBuf && (
              <div className="pt-3 border-t border-slate-800 space-y-2">
                <h4 className="text-xs font-bold text-amber-300">{t.step2Title}</h4>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => playBuf(reversedBuf, 'rev')}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#F59E0B] hover:bg-amber-400 text-slate-950 text-xs font-extrabold cursor-pointer"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    <span>{t.playReversed}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => triggerDownload(encodeWav(reversedBuf), 'sawt-pro-reversed.wav')}
                    className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>WAV</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Step 3 & 4 */}
          <div className="rounded-xl bg-[#0F172A] border border-slate-700/80 p-4 space-y-3">
            <h3 className="text-sm font-extrabold text-amber-300">{t.step3Title}</h3>
            <div className="flex flex-wrap gap-2">
              {recordingTarget === 'attempt' ? (
                <button
                  type="button"
                  onClick={stopRec}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-red-600 text-white text-xs font-bold cursor-pointer"
                >
                  <Square className="w-4 h-4 fill-current" />
                  <span>{t.recordStop}</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={recordingTarget !== null}
                  onClick={() => startRec('attempt')}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  <Mic className="w-4 h-4" />
                  <span>{t.recordAttempt}</span>
                </button>
              )}

              {attemptBuf && (
                <button
                  type="button"
                  onClick={() => playBuf(attemptBuf, 'att')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>{formatTime(attemptBuf.duration)}</span>
                </button>
              )}
            </div>

            {attemptReversedBuf && (
              <div className="pt-3 border-t border-slate-800 space-y-2">
                <h4 className="text-xs font-bold text-emerald-300">{t.step4Title}</h4>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => playBuf(attemptReversedBuf, 'att-rev')}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-extrabold cursor-pointer"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    <span>{t.playAttemptReversed}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      triggerDownload(encodeWav(attemptReversedBuf), 'sawt-pro-reverse-challenge.wav')
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>WAV</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
};
