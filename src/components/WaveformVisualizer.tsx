import React, { useEffect, useRef } from 'react';

interface WaveformVisualizerProps {
  analyser: AnalyserNode | null;
  isActive: boolean;
  audioBuffer?: AudioBuffer | null;
  accentColor?: 'indigo' | 'gold' | 'red';
  height?: number;
  trimStartRatio?: number;
  trimEndRatio?: number;
}

export const WaveformVisualizer: React.FC<WaveformVisualizerProps> = ({
  analyser,
  isActive,
  audioBuffer = null,
  accentColor = 'indigo',
  height = 112,
  trimStartRatio,
  trimEndRatio,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(240, Math.floor(rect.width));
      const h = height;
      if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
        canvas.width = Math.floor(w * dpr);
        canvas.height = Math.floor(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      return { w, h };
    };

    const drawStatic = () => {
      const { w, h } = resize();
      ctx.clearRect(0, 0, w, h);

      // Subtle center guide line
      ctx.fillStyle = '#1E293B';
      ctx.fillRect(0, h / 2 - 1, w, 2);

      const barCount = Math.min(96, Math.max(40, Math.floor(w / 6)));
      const gap = 3;
      const barW = Math.max(2, (w - gap * (barCount - 1)) / barCount);

      if (audioBuffer) {
        const channel = audioBuffer.getChannelData(0);
        const step = Math.max(1, Math.floor(channel.length / barCount));

        for (let i = 0; i < barCount; i++) {
          let peak = 0;
          const start = i * step;
          for (let j = 0; j < step; j += Math.max(1, Math.floor(step / 32))) {
            const v = Math.abs(channel[start + j] || 0);
            if (v > peak) peak = v;
          }
          const barH = Math.max(6, Math.min(h - 14, peak * (h - 12) * 1.15));
          const x = i * (barW + gap);
          const y = (h - barH) / 2;

          const ratio = i / barCount;
          const inTrim =
            trimStartRatio !== undefined && trimEndRatio !== undefined
              ? ratio >= trimStartRatio && ratio <= trimEndRatio
              : true;

          ctx.fillStyle = inTrim ? (i % 5 === 0 ? '#F59E0B' : '#6366F1') : '#334155';
          ctx.beginPath();
          ctx.roundRect(x, y, barW, barH, 3);
          ctx.fill();
        }

        // Trim markers if provided
        if (trimStartRatio !== undefined && trimEndRatio !== undefined) {
          const sx = trimStartRatio * w;
          const ex = trimEndRatio * w;
          ctx.fillStyle = '#F59E0B';
          ctx.fillRect(sx - 1.5, 0, 3, h);
          ctx.fillRect(ex - 1.5, 0, 3, h);
        }
      } else {
        // Idle decorative calm bars
        for (let i = 0; i < barCount; i++) {
          const wave = Math.sin(i * 0.35) * 0.5 + 0.5;
          const barH = 8 + wave * 18;
          const x = i * (barW + gap);
          const y = (h - barH) / 2;
          ctx.fillStyle = '#334155';
          ctx.beginPath();
          ctx.roundRect(x, y, barW, barH, 3);
          ctx.fill();
        }
      }
    };

    if (!isActive || !analyser) {
      drawStatic();
      const onResize = () => drawStatic();
      window.addEventListener('resize', onResize);
      return () => window.removeEventListener('resize', onResize);
    }

    const bufferLength = analyser.frequencyBinCount;
    const dataArray = new Uint8Array(bufferLength);

    const renderLive = () => {
      const { w, h } = resize();
      analyser.getByteFrequencyData(dataArray);
      ctx.clearRect(0, 0, w, h);

      ctx.fillStyle = '#1E293B';
      ctx.fillRect(0, h / 2 - 1, w, 2);

      const barCount = Math.min(72, Math.max(36, Math.floor(w / 7)));
      const gap = 3;
      const barW = Math.max(3, (w - gap * (barCount - 1)) / barCount);

      const grad = ctx.createLinearGradient(0, 0, w, 0);
      if (accentColor === 'red') {
        grad.addColorStop(0, '#EF4444');
        grad.addColorStop(0.5, '#F59E0B');
        grad.addColorStop(1, '#EF4444');
      } else if (accentColor === 'gold') {
        grad.addColorStop(0, '#F59E0B');
        grad.addColorStop(1, '#6366F1');
      } else {
        grad.addColorStop(0, '#6366F1');
        grad.addColorStop(0.5, '#818CF8');
        grad.addColorStop(1, '#F59E0B');
      }
      ctx.fillStyle = grad;

      for (let i = 0; i < barCount; i++) {
        const idx = Math.floor((i / barCount) * (bufferLength * 0.72));
        const val = dataArray[idx] / 255;
        const barH = Math.max(6, val * (h - 10));
        const x = i * (barW + gap);
        const y = (h - barH) / 2;
        ctx.beginPath();
        ctx.roundRect(x, y, barW, barH, 3);
        ctx.fill();
      }

      rafId = requestAnimationFrame(renderLive);
    };

    rafId = requestAnimationFrame(renderLive);
    return () => cancelAnimationFrame(rafId);
  }, [analyser, isActive, audioBuffer, accentColor, height, trimStartRatio, trimEndRatio]);

  return (
    <div className="w-full rounded-xl bg-[#0F172A] border border-slate-700/80 px-3 py-2 overflow-hidden">
      <canvas
        ref={canvasRef}
        style={{ height: `${height}px` }}
        className="w-full block"
        aria-label="Live audio waveform visualizer"
      />
    </div>
  );
};
