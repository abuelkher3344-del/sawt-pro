import React, { useEffect, useRef, useState } from 'react';
import {
  Film,
  Upload,
  Play,
  Square,
  Download,
  Loader2,
  EyeOff,
  Smile,
  ShieldAlert,
  Gauge,
  Trash2,
  Plus,
  Sparkles,
} from 'lucide-react';
import {
  BleepRegion,
  Language,
  VideoOverlayItem,
  VideoOverlayKind,
  VideoOverlayShape,
  VoiceFilterPreset,
} from '../types';
import {
  buildEffectChain,
  formatTime,
  generateSampleVoiceBuffer,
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

interface MaskOption {
  id: string;
  emoji: string;
  nameAr: string;
  nameEn: string;
}

const FACE_MASKS: MaskOption[] = [
  { id: 'vendetta', emoji: '🎭', nameAr: 'قناع فانديتا', nameEn: 'Vendetta Mask' },
  { id: 'sunglasses', emoji: '🕶️', nameAr: 'نظارة شمسية', nameEn: 'Cool Shades' },
  { id: 'cat', emoji: '🐱', nameAr: 'قناع قطة', nameEn: 'Cat Mask' },
  { id: 'clown', emoji: '🤡', nameAr: 'مهرج', nameEn: 'Clown' },
  { id: 'alien', emoji: '👽', nameAr: 'فضائي', nameEn: 'Alien' },
  { id: 'robot', emoji: '🤖', nameAr: 'روبوت', nameEn: 'Robot' },
  { id: 'lion', emoji: '🦁', nameAr: 'أسد', nameEn: 'Lion' },
  { id: 'laugh', emoji: '😂', nameAr: 'ضحك', nameEn: 'Laugh' },
  { id: 'crown', emoji: '👑', nameAr: 'تاج', nameEn: 'Crown' },
  { id: 'shush', emoji: '🤫', nameAr: 'صامت', nameEn: 'Shush' },
  { id: 'fire', emoji: '🔥', nameAr: 'نار', nameEn: 'Fire' },
  { id: 'censor', emoji: '🚫', nameAr: 'ممنوع', nameEn: 'Censored' },
];

const SPEED_PRESETS = [0.5, 0.75, 1.0, 1.25, 1.5, 2.0, 2.5];

/** Draws a crisp custom Vendetta / Anonymous mask directly on Canvas */
function drawVendettaMask(ctx: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number) {
  ctx.save();
  ctx.translate(cx, cy);
  // White porcelain face oval
  ctx.beginPath();
  ctx.ellipse(0, 0, rx * 0.85, ry * 0.95, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#F8FAFC';
  ctx.fill();
  ctx.lineWidth = Math.max(2, rx * 0.06);
  ctx.strokeStyle = '#0F172A';
  ctx.stroke();

  // Arched eyebrows
  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = Math.max(2.5, rx * 0.08);
  ctx.beginPath();
  ctx.moveTo(-rx * 0.55, -ry * 0.25);
  ctx.quadraticCurveTo(-rx * 0.28, -ry * 0.45, -rx * 0.08, -ry * 0.22);
  ctx.moveTo(rx * 0.55, -ry * 0.25);
  ctx.quadraticCurveTo(rx * 0.28, -ry * 0.45, rx * 0.08, -ry * 0.22);
  ctx.stroke();

  // Dark eyes
  ctx.fillStyle = '#0F172A';
  ctx.beginPath();
  ctx.ellipse(-rx * 0.3, -ry * 0.1, rx * 0.16, ry * 0.08, 0, 0, Math.PI * 2);
  ctx.ellipse(rx * 0.3, -ry * 0.1, rx * 0.16, ry * 0.08, 0, 0, Math.PI * 2);
  ctx.fill();

  // Rosy cheeks
  ctx.fillStyle = 'rgba(244, 63, 94, 0.35)';
  ctx.beginPath();
  ctx.ellipse(-rx * 0.42, ry * 0.12, rx * 0.16, ry * 0.1, 0, 0, Math.PI * 2);
  ctx.ellipse(rx * 0.42, ry * 0.12, rx * 0.16, ry * 0.1, 0, 0, Math.PI * 2);
  ctx.fill();

  // Classic curled mustache
  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = Math.max(3, rx * 0.09);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, ry * 0.22);
  ctx.quadraticCurveTo(-rx * 0.25, ry * 0.32, -rx * 0.48, ry * 0.18);
  ctx.moveTo(0, ry * 0.22);
  ctx.quadraticCurveTo(rx * 0.25, ry * 0.32, rx * 0.48, ry * 0.18);
  ctx.stroke();

  // Smile & goatee
  ctx.lineWidth = Math.max(2, rx * 0.05);
  ctx.beginPath();
  ctx.moveTo(-rx * 0.28, ry * 0.36);
  ctx.quadraticCurveTo(0, ry * 0.48, rx * 0.28, ry * 0.36);
  ctx.stroke();

  ctx.fillStyle = '#0F172A';
  ctx.beginPath();
  ctx.moveTo(-rx * 0.1, ry * 0.48);
  ctx.lineTo(rx * 0.1, ry * 0.48);
  ctx.lineTo(0, ry * 0.85);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/** Fast 60fps Canvas renderer for Blur, Mosaic Pixelate, and Face Masks (zero CSS backdrop-filter!) */
function renderOverlaysOnCanvas(
  c2d: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  canvasW: number,
  canvasH: number,
  overlays: VideoOverlayItem[],
  scratchCanvas: HTMLCanvasElement
) {
  const sCtx = scratchCanvas.getContext('2d');
  if (!sCtx) return;

  for (const ov of overlays) {
    const px = Math.round(ov.x * canvasW);
    const py = Math.round(ov.y * canvasH);
    const pw = Math.max(16, Math.round(ov.w * canvasW));
    const ph = Math.max(16, Math.round(ov.h * canvasH));

    c2d.save();
    if (ov.kind === 'blur' || ov.kind === 'pixelate') {
      // Clip to rectangle or ellipse
      c2d.beginPath();
      if (ov.shape === 'circle') {
        c2d.ellipse(px + pw / 2, py + ph / 2, pw / 2, ph / 2, 0, 0, Math.PI * 2);
      } else {
        c2d.rect(px, py, pw, ph);
      }
      c2d.clip();

      // Fast offscreen downscale -> upscale (super fast 60fps on all devices!)
      const factor =
        ov.kind === 'pixelate'
          ? Math.max(6, Math.min(28, ov.intensity * 3))
          : Math.max(8, Math.min(34, ov.intensity * 3.5));

      const smallW = Math.max(4, Math.round(pw / factor));
      const smallH = Math.max(4, Math.round(ph / factor));
      scratchCanvas.width = smallW;
      scratchCanvas.height = smallH;

      const vw = video.videoWidth || canvasW;
      const vh = video.videoHeight || canvasH;
      const sx = ov.x * vw;
      const sy = ov.y * vh;
      const sw = ov.w * vw;
      const sh = ov.h * vh;

      sCtx.imageSmoothingEnabled = ov.kind === 'blur';
      sCtx.clearRect(0, 0, smallW, smallH);
      sCtx.drawImage(video, sx, sy, sw, sh, 0, 0, smallW, smallH);

      c2d.imageSmoothingEnabled = ov.kind === 'blur';
      c2d.drawImage(scratchCanvas, 0, 0, smallW, smallH, px, py, pw, ph);
    } else if (ov.kind === 'mask') {
      const cx = px + pw / 2;
      const cy = py + ph / 2;
      if (ov.maskId === 'vendetta') {
        drawVendettaMask(c2d, cx, cy, pw / 2, ph / 2);
      } else {
        const maskObj = FACE_MASKS.find((m) => m.id === ov.maskId) || FACE_MASKS[0];
        const fontSize = Math.round(Math.min(pw, ph) * 0.92);
        c2d.font = `${fontSize}px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif`;
        c2d.textAlign = 'center';
        c2d.textBaseline = 'middle';
        c2d.fillText(maskObj.emoji, cx, cy);
      }
    }
    c2d.restore();
  }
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
  const [videoDuration, setVideoDuration] = useState<number>(0);
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [isGeneratingDemo, setIsGeneratingDemo] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);

  // Speed & Pitch Preservation
  const [videoSpeed, setVideoSpeed] = useState<number>(1.0);
  const [preservePitch, setPreservePitch] = useState<boolean>(true);

  // Video Overlays (Face Blur / Pixelate / Masks)
  const [activeTool, setActiveTool] = useState<'blur' | 'mask' | 'bleep'>('blur');
  const [overlays, setOverlays] = useState<VideoOverlayItem[]>([]);
  const [selectedOverlayId, setSelectedOverlayId] = useState<string | null>(null);
  const [blurIntensity, setBlurIntensity] = useState<number>(6);

  // Censor Bleep 1000Hz Regions
  const [bleeps, setBleeps] = useState<BleepRegion[]>([]);
  const [bleepStartInput, setBleepStartInput] = useState<number>(0.8);
  const [bleepEndInput, setBleepEndInput] = useState<number>(1.5);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const scratchCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageContainerRef = useRef<HTMLDivElement | null>(null);

  const mediaSourceRef = useRef<MediaElementAudioSourceNode | null>(null);
  const cleanupRef = useRef<{ stopOscillators: () => void } | null>(null);
  const masterGainRef = useRef<GainNode | null>(null);
  const voiceGateGainRef = useRef<GainNode | null>(null);
  const bleepGainRef = useRef<GainNode | null>(null);
  const bleepOscRef = useRef<OscillatorNode | null>(null);
  const previewRafRef = useRef<number | null>(null);

  const overlaysRef = useRef<VideoOverlayItem[]>(overlays);
  overlaysRef.current = overlays;
  const bleepsRef = useRef<BleepRegion[]>(bleeps);
  bleepsRef.current = bleeps;

  // Pointer drag/resize state
  const dragStateRef = useRef<{
    id: string;
    mode: 'move' | 'resize';
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
  } | null>(null);

  const activeFilter =
    allFilters.find((f) => f.id === selectedFilterId) || allFilters[0];

  const getScratchCanvas = () => {
    if (!scratchCanvasRef.current) {
      scratchCanvasRef.current = document.createElement('canvas');
    }
    return scratchCanvasRef.current;
  };

  const teardownChain = () => {
    if (previewRafRef.current) {
      cancelAnimationFrame(previewRafRef.current);
      previewRafRef.current = null;
    }
    cleanupRef.current?.stopOscillators();
    cleanupRef.current = null;
    try {
      bleepOscRef.current?.stop();
    } catch {
      // ignore
    }
    bleepOscRef.current = null;
    try {
      mediaSourceRef.current?.disconnect();
      masterGainRef.current?.disconnect();
      voiceGateGainRef.current?.disconnect();
      bleepGainRef.current?.disconnect();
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

  /** Syncs 1000Hz Censor Bleep audio gate with video.currentTime */
  const syncBleepAudioForTime = (currentSec: number) => {
    const voiceGate = voiceGateGainRef.current;
    const bleepGate = bleepGainRef.current;
    if (!voiceGate || !bleepGate) return;
    const ctx = getAudioContext();
    const isBleeped = bleepsRef.current.some(
      (b) => currentSec >= b.startSec && currentSec <= b.endSec
    );
    voiceGate.gain.setTargetAtTime(isBleeped ? 0.0 : 1.0, ctx.currentTime, 0.008);
    bleepGate.gain.setTargetAtTime(isBleeped ? 0.45 : 0.0, ctx.currentTime, 0.008);
  };

  /** Draws one frame of video + overlays onto the live preview canvas */
  const drawPreviewFrame = () => {
    const video = videoRef.current;
    const canvas = previewCanvasRef.current;
    if (!video || !canvas) return;
    const vw = video.videoWidth || 640;
    const vh = video.videoHeight || 360;
    if (canvas.width !== vw || canvas.height !== vh) {
      canvas.width = vw;
      canvas.height = vh;
    }
    const c2d = canvas.getContext('2d');
    if (!c2d) return;
    c2d.drawImage(video, 0, 0, canvas.width, canvas.height);
    renderOverlaysOnCanvas(c2d, video, canvas.width, canvas.height, overlaysRef.current, getScratchCanvas());
  };

  // Re-render static frame when overlays change while paused
  useEffect(() => {
    if (videoUrl && !isPreviewing && !isExporting) {
      drawPreviewFrame();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [overlays, videoUrl]);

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
    setOverlays([]);
    setBleeps([]);
    notify(t.videoReady, 'success');
    e.target.value = '';
  };

  /** Generates a 4-second offline synthetic demo video with a face avatar & voice for instant testing */
  const handleGenerateDemoVideo = async () => {
    setIsGeneratingDemo(true);
    try {
      const ctx = getAudioContext();
      const voiceBuf = generateSampleVoiceBuffer();
      const audioDest = ctx.createMediaStreamDestination();
      const src = ctx.createBufferSource();
      src.buffer = voiceBuf;
      src.connect(audioDest);

      const canvas = document.createElement('canvas');
      canvas.width = 480;
      canvas.height = 360;
      const c2d = canvas.getContext('2d');
      const vStream = canvas.captureStream(30);
      const combined = new MediaStream([
        ...vStream.getVideoTracks(),
        ...audioDest.stream.getAudioTracks(),
      ]);

      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus')
        ? 'video/webm;codecs=vp8,opus'
        : 'video/webm';
      const rec = new MediaRecorder(combined, { mimeType });
      const chunks: Blob[] = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };

      const done = new Promise<Blob>((resolve) => {
        rec.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
      });

      rec.start(100);
      src.start(0);
      const startTs = performance.now();
      const durMs = 3400;

      const drawDemo = () => {
        const elapsed = performance.now() - startTs;
        if (c2d) {
          c2d.fillStyle = '#0F172A';
          c2d.fillRect(0, 0, 480, 360);
          // Animated studio gradient backdrop
          c2d.fillStyle = '#1E293B';
          c2d.fillRect(20, 20, 440, 320);

          // Animated face avatar in center (great for testing Face Blur & Masks!)
          const bob = Math.sin(elapsed / 320) * 6;
          c2d.fillStyle = '#FDBA74';
          c2d.beginPath();
          c2d.arc(240, 165 + bob, 68, 0, Math.PI * 2);
          c2d.fill();
          // Eyes
          c2d.fillStyle = '#0F172A';
          c2d.beginPath();
          c2d.arc(216, 152 + bob, 8, 0, Math.PI * 2);
          c2d.arc(264, 152 + bob, 8, 0, Math.PI * 2);
          c2d.fill();
          // Animated speaking mouth
          const mouthOpen = 6 + Math.abs(Math.sin(elapsed / 110)) * 14;
          c2d.fillStyle = '#991B1B';
          c2d.beginPath();
          c2d.ellipse(240, 195 + bob, 20, mouthOpen, 0, 0, Math.PI * 2);
          c2d.fill();

          // Caption
          c2d.fillStyle = '#F8FAFC';
          c2d.font = 'bold 20px sans-serif';
          c2d.textAlign = 'center';
          c2d.fillText('Sawt Pro Demo Video', 240, 305);
        }
        if (elapsed < durMs) {
          requestAnimationFrame(drawDemo);
        } else {
          if (rec.state !== 'inactive') rec.stop();
        }
      };
      requestAnimationFrame(drawDemo);

      const blob = await done;
      if (videoUrl) URL.revokeObjectURL(videoUrl);
      teardownChain();
      mediaSourceRef.current = null;
      setVideoUrl(URL.createObjectURL(blob));
      setVideoName('sawt-pro-demo.webm');
      setOverlays([]);
      setBleeps([]);
      notify(t.videoReady, 'success');
    } catch {
      notify(lang === 'ar' ? 'تعذر إنشاء الفيديو التجريبي' : 'Failed to create demo video', 'error');
    } finally {
      setIsGeneratingDemo(false);
    }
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

    // Voice gate (muted smoothly during 1000Hz Bleep intervals)
    const voiceGate = ctx.createGain();
    voiceGate.gain.setValueAtTime(1, ctx.currentTime);
    voiceGate.connect(master);
    voiceGateGainRef.current = voiceGate;

    // 1000Hz Official Censor Bleep oscillator (gated on only during bleep intervals)
    const bleepOsc = ctx.createOscillator();
    bleepOsc.type = 'sine';
    bleepOsc.frequency.setValueAtTime(1000, ctx.currentTime);
    const bleepGate = ctx.createGain();
    bleepGate.gain.setValueAtTime(0, ctx.currentTime);
    bleepOsc.connect(bleepGate);
    bleepGate.connect(master);
    bleepOsc.start(ctx.currentTime);
    bleepOscRef.current = bleepOsc;
    bleepGainRef.current = bleepGate;

    // Real-time DSP chain with independent Pitch Shifter & Formant EQ!
    const effectiveSpeed = Math.max(0.5, Math.min(2.5, (activeFilter.params.speed || 1) * videoSpeed));
    cleanupRef.current = buildEffectChain(ctx, mediaSourceRef.current, voiceGate, activeFilter.params, {
      useRealtimePitchShift: true,
    });

    video.playbackRate = effectiveSpeed;
    (video as unknown as { preservesPitch?: boolean }).preservesPitch = preservePitch;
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

      const loop = () => {
        if (!video || video.paused || video.ended) {
          setIsPreviewing(false);
          return;
        }
        drawPreviewFrame();
        syncBleepAudioForTime(video.currentTime);
        previewRafRef.current = requestAnimationFrame(loop);
      };
      previewRafRef.current = requestAnimationFrame(loop);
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
      const scratch = getScratchCanvas();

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
          renderOverlaysOnCanvas(c2d, video, canvas.width, canvas.height, overlaysRef.current, scratch);
        }
        syncBleepAudioForTime(video.currentTime);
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

  // Overlay helpers
  const addCensorOverlay = (kind: VideoOverlayKind, shape: VideoOverlayShape, maskId?: string) => {
    const id = `ov-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const newItem: VideoOverlayItem = {
      id,
      kind,
      shape,
      x: 0.34,
      y: 0.26,
      w: 0.32,
      h: 0.38,
      intensity: blurIntensity,
      maskId,
    };
    setOverlays((prev) => [...prev, newItem]);
    setSelectedOverlayId(id);
  };

  const handleOverlayPointerDown = (
    e: React.PointerEvent,
    item: VideoOverlayItem,
    mode: 'move' | 'resize'
  ) => {
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setSelectedOverlayId(item.id);
    dragStateRef.current = {
      id: item.id,
      mode,
      startX: e.clientX,
      startY: e.clientY,
      origX: item.x,
      origY: item.y,
      origW: item.w,
      origH: item.h,
    };
  };

  const handleStagePointerMove = (e: React.PointerEvent) => {
    const drag = dragStateRef.current;
    const stage = stageContainerRef.current;
    if (!drag || !stage) return;
    const rect = stage.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const dx = (e.clientX - drag.startX) / rect.width;
    const dy = (e.clientY - drag.startY) / rect.height;

    setOverlays((prev) =>
      prev.map((item) => {
        if (item.id !== drag.id) return item;
        if (drag.mode === 'move') {
          return {
            ...item,
            x: Math.max(0, Math.min(1 - item.w, drag.origX + dx)),
            y: Math.max(0, Math.min(1 - item.h, drag.origY + dy)),
          };
        }
        return {
          ...item,
          w: Math.max(0.08, Math.min(1 - item.x, drag.origW + dx)),
          h: Math.max(0.08, Math.min(1 - item.y, drag.origH + dy)),
        };
      })
    );
  };

  const handleStagePointerUp = () => {
    dragStateRef.current = null;
  };

  const handleInstantVideoBleep = () => {
    const video = videoRef.current;
    if (!video || !videoUrl) return;
    const cur = video.currentTime || 0;
    const dur = video.duration || 5;
    const startSec = Number(cur.toFixed(2));
    const endSec = Number(Math.min(dur, cur + 0.6).toFixed(2));
    setBleeps((prev) => [...prev, { id: `vbleep-${Date.now()}`, startSec, endSec }]);
    notify(
      lang === 'ar'
        ? `تمت إضافة صفارة 1000Hz (${startSec}ث – ${endSec}ث)`
        : `1000Hz Bleep added (${startSec}s – ${endSec}s)`,
      'success'
    );
  };

  const handleAddVideoBleepRange = () => {
    const dur = videoDuration || 10;
    const s = Math.max(0, Math.min(dur - 0.1, bleepStartInput));
    const e = Math.max(s + 0.15, Math.min(dur, bleepEndInput));
    setBleeps((prev) => [
      ...prev,
      { id: `vbleep-${Date.now()}`, startSec: Number(s.toFixed(2)), endSec: Number(e.toFixed(2)) },
    ]);
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Left/Main: Video Stage + Interactive Blur/Mask Canvas */}
        <section className="xl:col-span-7 rounded-2xl bg-[#1E293B] border border-slate-700/80 p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-slate-100 flex items-center gap-2">
                <Film className="w-5 h-5 text-[#F59E0B]" />
                <span>{t.videoTitle}</span>
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">{t.videoSubtitle}</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isGeneratingDemo}
                onClick={handleGenerateDemoVideo}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#0F172A] hover:bg-slate-800 border border-amber-500/40 text-xs font-bold text-amber-300 cursor-pointer disabled:opacity-50"
              >
                {isGeneratingDemo ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5 text-[#F59E0B]" />
                )}
                <span>{t.demoVideo}</span>
              </button>
            </div>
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
            <div className="space-y-3.5">
              {/* Hidden source video element + Visible Interactive Canvas Stage */}
              <div className="rounded-xl overflow-hidden bg-black border border-slate-700 flex justify-center relative">
                <video
                  ref={videoRef}
                  src={videoUrl}
                  playsInline
                  onLoadedMetadata={(e) => {
                    const v = e.currentTarget;
                    setVideoDuration(v.duration || 0);
                    v.currentTime = 0.05;
                  }}
                  onSeeked={() => drawPreviewFrame()}
                  onEnded={() => {
                    setIsPreviewing(false);
                    teardownChain();
                  }}
                  className="hidden"
                />

                <div
                  ref={stageContainerRef}
                  onPointerMove={handleStagePointerMove}
                  onPointerUp={handleStagePointerUp}
                  onPointerCancel={handleStagePointerUp}
                  className="relative inline-block max-h-[380px] select-none touch-none"
                >
                  <canvas
                    ref={previewCanvasRef}
                    className="max-h-[380px] max-w-full w-auto h-auto block"
                  />

                  {/* Interactive Drag & Resize Handles for every Blur/Mosaic/Mask overlay */}
                  {overlays.map((ov) => {
                    const isSel = selectedOverlayId === ov.id;
                    return (
                      <div
                        key={ov.id}
                        onPointerDown={(e) => handleOverlayPointerDown(e, ov, 'move')}
                        style={{
                          left: `${ov.x * 100}%`,
                          top: `${ov.y * 100}%`,
                          width: `${ov.w * 100}%`,
                          height: `${ov.h * 100}%`,
                        }}
                        className={`absolute cursor-move border-2 ${
                          ov.shape === 'circle' ? 'rounded-full' : 'rounded-lg'
                        } ${
                          isSel
                            ? 'border-[#F59E0B] bg-amber-500/10'
                            : 'border-indigo-400/70 border-dashed hover:border-white'
                        }`}
                      >
                        <button
                          type="button"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            setOverlays((prev) => prev.filter((x) => x.id !== ov.id));
                          }}
                          className="absolute -top-2.5 -end-2.5 w-6 h-6 rounded-full bg-red-600 text-white flex items-center justify-center text-xs font-black cursor-pointer"
                          title={t.delete}
                        >
                          ×
                        </button>
                        <div
                          onPointerDown={(e) => handleOverlayPointerDown(e, ov, 'resize')}
                          className="absolute -bottom-2 -end-2 w-5 h-5 rounded-full bg-[#F59E0B] border-2 border-slate-950 cursor-nwse-resize"
                        />
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                <span className="truncate max-w-xs">
                  {videoName} {videoDuration > 0 ? `(${formatTime(videoDuration)})` : ''}
                </span>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="text-[#6366F1] hover:underline font-bold cursor-pointer"
                >
                  {t.uploadVideo}
                </button>
              </div>

              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  disabled={isExporting}
                  onClick={togglePreview}
                  className="flex-1 min-w-[140px] inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-[#6366F1] hover:bg-indigo-500 text-white font-bold text-sm transition-colors cursor-pointer disabled:opacity-50"
                >
                  {isPreviewing ? (
                    <Square className="w-4 h-4 fill-current" />
                  ) : (
                    <Play className="w-4 h-4 fill-current" />
                  )}
                  <span>{isPreviewing ? t.stopPlaying : t.previewVideo}</span>
                </button>

                <button
                  type="button"
                  disabled={isExporting}
                  onClick={handleExportVideo}
                  className="flex-1 min-w-[170px] inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-[#F59E0B] hover:bg-amber-400 text-slate-950 font-extrabold text-sm transition-colors cursor-pointer disabled:opacity-50"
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

        {/* Right: Video Speed + Privacy Blur / Face Masks / 1000Hz Bleep Tools */}
        <section className="xl:col-span-5 rounded-2xl bg-[#1E293B] border border-slate-700/80 p-4 sm:p-5 space-y-4">
          {/* Speed Control for Video (0.5x - 2.5x) */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-slate-100 flex items-center gap-2">
                <Gauge className="w-4 h-4 text-[#F59E0B]" />
                <span>{t.speedControlTitle}</span>
              </h3>
              <span className="font-mono text-sm font-black px-2 py-0.5 rounded-lg bg-[#0F172A] border border-amber-500/40 text-[#F59E0B]">
                {videoSpeed.toFixed(2)}x
              </span>
            </div>
            <input
              type="range"
              min={0.5}
              max={2.5}
              step={0.05}
              value={videoSpeed}
              onChange={(e) => setVideoSpeed(parseFloat(e.target.value))}
              className="studio-slider gold"
            />
            <div className="flex flex-wrap gap-1.5">
              {SPEED_PRESETS.map((sp) => (
                <button
                  key={sp}
                  type="button"
                  onClick={() => setVideoSpeed(sp)}
                  className={`px-2 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                    Math.abs(videoSpeed - sp) < 0.02
                      ? 'bg-[#F59E0B] text-slate-950'
                      : 'bg-[#0F172A] text-slate-300 border border-slate-700'
                  }`}
                >
                  {sp}x
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setPreservePitch((v) => !v)}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer ${
                preservePitch
                  ? 'bg-emerald-500/15 border-emerald-500/45 text-emerald-200'
                  : 'bg-[#0F172A] border-slate-700 text-slate-300'
              }`}
            >
              <span>{t.preservePitchLabel}</span>
              <span className="font-extrabold">
                {preservePitch ? t.preservePitchOn : t.preservePitchOff}
              </span>
            </button>
          </div>

          <hr className="border-slate-700/70" />

          {/* 3 Pro Video Tool Tabs: Face Blur | Face Masks | 1000Hz Bleep */}
          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={() => setActiveTool('blur')}
              className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-xl text-xs font-extrabold cursor-pointer ${
                activeTool === 'blur'
                  ? 'bg-[#6366F1] text-white'
                  : 'bg-[#0F172A] text-slate-300 border border-slate-700'
              }`}
            >
              <EyeOff className="w-3.5 h-3.5" />
              <span className="truncate">{t.videoBlurTool}</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTool('mask')}
              className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-xl text-xs font-extrabold cursor-pointer ${
                activeTool === 'mask'
                  ? 'bg-[#6366F1] text-white'
                  : 'bg-[#0F172A] text-slate-300 border border-slate-700'
              }`}
            >
              <Smile className="w-3.5 h-3.5" />
              <span className="truncate">{t.videoMaskTool}</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTool('bleep')}
              className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-xl text-xs font-extrabold cursor-pointer ${
                activeTool === 'bleep'
                  ? 'bg-yellow-500 text-slate-950'
                  : 'bg-[#0F172A] text-yellow-200 border border-yellow-500/35'
              }`}
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              <span className="truncate">{t.videoBleepTool}</span>
            </button>
          </div>

          {/* Tool 1: Face Blur / Pixelate Censor */}
          {activeTool === 'blur' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="text-slate-300">
                  {t.intensityLabel}: {blurIntensity}
                </span>
                {overlays.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setOverlays([])}
                    className="text-red-400 hover:text-red-300 cursor-pointer"
                  >
                    {t.clearOverlays}
                  </button>
                )}
              </div>
              <input
                type="range"
                min={2}
                max={10}
                step={1}
                value={blurIntensity}
                onChange={(e) => {
                  const val = parseInt(e.target.value, 10);
                  setBlurIntensity(val);
                  if (selectedOverlayId) {
                    setOverlays((prev) =>
                      prev.map((o) => (o.id === selectedOverlayId ? { ...o, intensity: val } : o))
                    );
                  }
                }}
                className="studio-slider"
              />
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => addCensorOverlay('blur', 'rect')}
                  className="px-3 py-2.5 rounded-xl bg-[#0F172A] hover:bg-slate-800 border border-slate-700 text-xs font-bold text-slate-200 cursor-pointer"
                >
                  ⬜ {t.addBlurRect}
                </button>
                <button
                  type="button"
                  onClick={() => addCensorOverlay('blur', 'circle')}
                  className="px-3 py-2.5 rounded-xl bg-[#0F172A] hover:bg-slate-800 border border-slate-700 text-xs font-bold text-slate-200 cursor-pointer"
                >
                  ⚪ {t.addBlurCircle}
                </button>
                <button
                  type="button"
                  onClick={() => addCensorOverlay('pixelate', 'rect')}
                  className="px-3 py-2.5 rounded-xl bg-[#0F172A] hover:bg-slate-800 border border-indigo-500/40 text-xs font-bold text-indigo-200 cursor-pointer"
                >
                  ▦ {t.addPixelRect}
                </button>
                <button
                  type="button"
                  onClick={() => addCensorOverlay('pixelate', 'circle')}
                  className="px-3 py-2.5 rounded-xl bg-[#0F172A] hover:bg-slate-800 border border-indigo-500/40 text-xs font-bold text-indigo-200 cursor-pointer"
                >
                  🟣 {t.addPixelCircle}
                </button>
              </div>
              <p className="text-[11px] text-slate-400">{t.overlayHint}</p>
            </div>
          )}

          {/* Tool 2: Face Masks & Stickers */}
          {activeTool === 'mask' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="text-slate-300">{t.videoMaskTool}</span>
                {overlays.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setOverlays([])}
                    className="text-red-400 hover:text-red-300 cursor-pointer"
                  >
                    {t.clearOverlays}
                  </button>
                )}
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                {FACE_MASKS.map((mask) => (
                  <button
                    key={mask.id}
                    type="button"
                    onClick={() => addCensorOverlay('mask', 'rect', mask.id)}
                    className="flex flex-col items-center justify-center gap-1 p-2 rounded-xl bg-[#0F172A] hover:bg-slate-800 border border-slate-700 hover:border-[#F59E0B] text-xs font-bold text-slate-200 cursor-pointer"
                  >
                    <span className="text-2xl leading-none">{mask.emoji}</span>
                    <span className="text-[10px] truncate max-w-full">
                      {lang === 'ar' ? mask.nameAr : mask.nameEn}
                    </span>
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-slate-400">{t.overlayHint}</p>
            </div>
          )}

          {/* Tool 3: Censor Bleep 1000Hz for Video */}
          {activeTool === 'bleep' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleInstantVideoBleep}
                  className="flex-1 min-w-[130px] inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-yellow-500 hover:bg-yellow-400 text-slate-950 font-black text-xs cursor-pointer"
                >
                  <span>🤬</span>
                  <span>{t.bleepHoldBtn}</span>
                </button>
                <div className="flex items-center gap-1.5 bg-[#0F172A] border border-slate-700 rounded-xl px-2 py-1">
                  <input
                    type="number"
                    min={0}
                    step={0.1}
                    value={bleepStartInput}
                    onChange={(e) => setBleepStartInput(parseFloat(e.target.value) || 0)}
                    className="w-14 bg-transparent text-xs font-mono text-center text-slate-100 outline-none"
                  />
                  <span className="text-slate-500 text-xs">–</span>
                  <input
                    type="number"
                    min={0.1}
                    step={0.1}
                    value={bleepEndInput}
                    onChange={(e) => setBleepEndInput(parseFloat(e.target.value) || 0.5)}
                    className="w-14 bg-transparent text-xs font-mono text-center text-slate-100 outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleAddVideoBleepRange}
                    className="p-1.5 rounded-lg bg-[#6366F1] hover:bg-indigo-500 text-white cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {bleeps.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {bleeps.map((b) => (
                    <span
                      key={b.id}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-yellow-500/15 border border-yellow-500/40 text-[11px] font-mono font-bold text-yellow-200"
                    >
                      <span>
                        {b.startSec.toFixed(1)}s–{b.endSec.toFixed(1)}s
                      </span>
                      <button
                        type="button"
                        onClick={() => setBleeps((prev) => prev.filter((x) => x.id !== b.id))}
                        className="text-red-400 hover:text-red-300 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              ) : (
                <p className="text-[11px] text-slate-400">{t.bleepHint}</p>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Full Voice Filter Selector for Video */}
      <section className="rounded-2xl bg-[#1E293B] border border-slate-700/80 p-4 space-y-3">
        <h3 className="text-sm font-extrabold text-slate-200">{t.filtersTitle}</h3>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6 gap-2">
          {allFilters.map((f) => {
            const active = selectedFilterId === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setSelectedFilterId(f.id)}
                className={`flex items-center gap-2 p-2.5 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#6366F1]/22 border-[#6366F1] text-white'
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
