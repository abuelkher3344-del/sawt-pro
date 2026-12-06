import React, { useEffect, useRef, useState } from 'react';
import { Film, Upload, Play, Square, Download, Loader2 } from 'lucide-react';
import { Language, VoiceFilterPreset } from '../types';
import {
  buildEffectChain,
  computePlaybackRate,
  getAudioContext,
  triggerDownload,
} from '../audio/audioEngine';

interface VideoVoiceViewProps {
  lang: Language;
  t: Record<string, string>;
  allFilters: VoiceFilterPreset[];
  selectedFilterId: string;
  setSelectedFilterId: (id: string) => void;
  notify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const VideoVoiceView: React.FC<VideoVoiceViewProps> = ({
  lang,
  t,
  allFilters,
  selectedFilterId,
  setSelectedFilterId,
  notify,
}) => {
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [videoName, setVideoName] = useState<string>('');
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const mediaSourceRef = useRef<MediaElementAudioSourceNode | null>(null);
  const cleanupRef = useRef<{ stopOscillators: () => void } | null>(null);
  const masterGainRef = useRef<GainNode | null>(null);

  const activeFilter =
    allFilters.find((f) => f.id === selectedFilterId) || allFilters[0];

  const teardownChain = () => {
    cleanupRef.current?.stopOscillators();
    cleanupRef.current = null;
    try {
      mediaSourceRef.current?.disconnect();
      masterGainRef.current?.disconnect();
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    return () => {
      teardownChain();
      if (videoUrl) URL.revokeObjectURL(videoUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleVideoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    teardownChain();
    mediaSourceRef.current = null;
    setVideoUrl(URL.createObjectURL(file));
    setVideoName(file.name);
    setIsPreviewing(false);
    setExportProgress(0);
    notify(t.videoReady, 'success');
    e.target.value = '';
  };

  const attachFilterToVideo = (extraDest?: MediaStreamAudioDestinationNode) => {
    const video = videoRef.current;
    if (!video) return;
    const ctx = getAudioContext();

    if (!mediaSourceRef.current) {
      mediaSourceRef.current = ctx.createMediaElementSource(video);
    }
    teardownChain();

    const master = ctx.createGain();
    master.gain.setValueAtTime(1, ctx.currentTime);
    master.connect(ctx.destination);
    if (extraDest) {
      master.connect(extraDest);
    }
    masterGainRef.current = master;

    cleanupRef.current = buildEffectChain(
      ctx,
      mediaSourceRef.current,
      master,
      activeFilter.params
    );

    const rate = computePlaybackRate(activeFilter.params);
    video.playbackRate = Math.max(0.5, Math.min(2.0, rate));
    // Preserve pitch disabled so playbackRate actually shifts pitch like a voice changer!
    (video as unknown as { preservesPitch?: boolean }).preservesPitch = false;
  };

  const togglePreview = async () => {
    const video = videoRef.current;
    if (!video || !videoUrl) return;
    if (isPreviewing) {
      video.pause();
      teardownChain();
      setIsPreviewing(false);
    } else {
      attachFilterToVideo();
      video.currentTime = 0;
      await video.play();
      setIsPreviewing(true);
    }
  };

  const handleExportVideo = async () => {
    const video = videoRef.current;
    if (!video || !videoUrl) return;
    setIsExporting(true);
    setExportProgress(0);

    try {
      const ctx = getAudioContext();
      const audioDest = ctx.createMediaStreamDestination();
      attachFilterToVideo(audioDest);

      const canvas = document.createElement('canvas');
      const w = video.videoWidth || 720;
      const h = video.videoHeight || 1280;
      canvas.width = Math.min(1080, w);
      canvas.height = Math.min(1920, h);
      const c2d = canvas.getContext('2d');

      const canvasStream = canvas.captureStream(30);
      const combinedStream = new MediaStream([
        ...canvasStream.getVideoTracks(),
        ...audioDest.stream.getAudioTracks(),
      ]);

      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
        ? 'video/webm;codecs=vp9,opus'
        : MediaRecorder.isTypeSupported('video/webm')
        ? 'video/webm'
        : 'video/mp4';

      const recorder = new MediaRecorder(combinedStream, { mimeType });
      const chunks: Blob[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };

      const donePromise = new Promise<void>((resolve) => {
        recorder.onstop = () => {
          const ext = mimeType.includes('mp4') ? 'mp4' : 'webm';
          const outBlob = new Blob(chunks, { type: mimeType });
          triggerDownload(outBlob, `sawt-pro-video-${selectedFilterId}.${ext}`);
          resolve();
        };
      });

      video.currentTime = 0;
      recorder.start(200);
      await video.play();

      const drawLoop = () => {
        if (video.paused || video.ended) {
          if (recorder.state !== 'inactive') recorder.stop();
          return;
        }
        if (c2d) {
          c2d.drawImage(video, 0, 0, canvas.width, canvas.height);
        }
        if (video.duration > 0) {
          setExportProgress(Math.min(100, Math.round((video.currentTime / video.duration) * 100)));
        }
        requestAnimationFrame(drawLoop);
      };
      requestAnimationFrame(drawLoop);

      await donePromise;
      setExportProgress(100);
      notify(t.exportedSuccess, 'success');
    } catch {
      notify(lang === 'ar' ? 'تعذر تصدير الفيديو على هذا المتصفح' : 'Failed to export video', 'error');
    } finally {
      teardownChain();
      setIsExporting(false);
      setIsPreviewing(false);
    }
  };

  return (
    <div className="space-y-5">
      <section className="rounded-2xl bg-[#1E293B] border border-slate-700/80 p-5 space-y-4">
        <div>
          <h2 className="text-lg font-extrabold text-slate-100 flex items-center gap-2">
            <Film className="w-5 h-5 text-[#F59E0B]" />
            <span>{t.videoTitle}</span>
          </h2>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">{t.videoSubtitle}</p>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="video/*"
          onChange={handleVideoUpload}
          className="hidden"
        />

        {!videoUrl ? (
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="w-full py-12 rounded-2xl border-2 border-dashed border-slate-600 hover:border-[#6366F1] bg-[#0F172A] flex flex-col items-center justify-center gap-3 text-slate-300 transition-colors cursor-pointer"
          >
            <Upload className="w-10 h-10 text-[#6366F1]" />
            <span className="font-bold text-sm sm:text-base">{t.uploadVideo}</span>
            <span className="text-xs text-slate-500">MP4 / WebM / MOV</span>
          </button>
        ) : (
          <div className="space-y-4">
            <div className="rounded-xl overflow-hidden bg-black border border-slate-700 flex justify-center">
              <video
                ref={videoRef}
                src={videoUrl}
                playsInline
                onEnded={() => {
                  setIsPreviewing(false);
                  teardownChain();
                }}
                className="max-h-80 w-auto object-contain"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
              <span className="truncate max-w-xs">{videoName}</span>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="text-[#6366F1] hover:underline font-bold cursor-pointer"
              >
                {t.uploadVideo}
              </button>
            </div>

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                disabled={isExporting}
                onClick={togglePreview}
                className="flex-1 min-w-[160px] inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#6366F1] hover:bg-indigo-500 text-white font-bold text-sm transition-colors cursor-pointer disabled:opacity-50"
              >
                {isPreviewing ? <Square className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current" />}
                <span>{isPreviewing ? t.stopPlaying : t.previewVideo}</span>
              </button>

              <button
                type="button"
                disabled={isExporting}
                onClick={handleExportVideo}
                className="flex-1 min-w-[180px] inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#F59E0B] hover:bg-amber-400 text-slate-950 font-extrabold text-sm transition-colors cursor-pointer disabled:opacity-50"
              >
                {isExporting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>
                      {t.exportingVideo} ({exportProgress}%)
                    </span>
                  </>
                ) : (
                  <>
                    <Download className="w-4 h-4" />
                    <span>{t.exportVideo}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Filter selector for video */}
      <section className="rounded-2xl bg-[#1E293B] border border-slate-700/80 p-4 space-y-3">
        <h3 className="text-sm font-bold text-slate-200">{t.filtersTitle}</h3>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {allFilters.slice(0, 16).map((f) => {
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
