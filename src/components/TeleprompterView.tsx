import React, { useEffect, useRef, useState } from 'react';
import { Play, Pause, RotateCcw, FlipHorizontal2, Minus, Plus } from 'lucide-react';
import { ReelScene, formatTimecode } from '../data/reelScript';

interface TeleprompterViewProps {
  scenes: ReelScene[];
}

export const TeleprompterView: React.FC<TeleprompterViewProps> = ({ scenes }) => {
  const [isScrolling, setIsScrolling] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [speed, setSpeed] = useState(42); // pixels per second
  const [fontSize, setFontSize] = useState(34);
  const [mirrored, setMirrored] = useState(false);
  const [ctaOnly, setCtaOnly] = useState(false);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastTsRef = useRef<number>(0);

  const visibleScenes = ctaOnly ? scenes.slice(-1) : scenes;

  useEffect(() => {
    if (countdown === null) return;
    if (countdown <= 0) {
      setCountdown(null);
      setIsScrolling(true);
      return;
    }
    const timer = window.setTimeout(() => setCountdown(countdown - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [countdown]);

  useEffect(() => {
    if (!isScrolling) {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      return;
    }

    lastTsRef.current = performance.now();
    const tick = (now: number) => {
      const dt = (now - lastTsRef.current) / 1000;
      lastTsRef.current = now;
      if (containerRef.current) {
        containerRef.current.scrollTop += speed * dt;
        const { scrollTop, scrollHeight, clientHeight } = containerRef.current;
        if (scrollTop + clientHeight >= scrollHeight - 2) {
          setIsScrolling(false);
          return;
        }
      }
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [isScrolling, speed]);

  const handleToggleStart = () => {
    if (isScrolling) {
      setIsScrolling(false);
      return;
    }
    if (countdown !== null) {
      setCountdown(null);
      return;
    }
    setCountdown(3);
  };

  const handleReset = () => {
    setIsScrolling(false);
    setCountdown(null);
    if (containerRef.current) {
      containerRef.current.scrollTop = 0;
    }
  };

  return (
    <section className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-zinc-200 pb-6">
        <div>
          <p className="text-xs font-mono text-zinc-500">On-Camera Recording Studio</p>
          <h1 className="mt-1 font-display text-3xl font-bold tracking-tight text-zinc-950 text-balance">
            Hinglish Recording Teleprompter
          </h1>
          <p className="mt-1.5 text-sm text-zinc-600 max-w-2xl">
            Read the full 50-second voiceover smoothly or isolate the 0:42–0:50 on-camera presenter call-to-action with mirror mode for beam-splitter rigs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="flex items-center p-1 bg-zinc-200/75 rounded-lg">
            <button
              type="button"
              onClick={() => {
                setCtaOnly(false);
                handleReset();
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                !ctaOnly
                  ? 'bg-white text-zinc-950 shadow-xs'
                  : 'text-zinc-600 hover:text-zinc-950'
              }`}
            >
              Full Reel (5 Beats)
            </button>
            <button
              type="button"
              onClick={() => {
                setCtaOnly(true);
                handleReset();
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                ctaOnly
                  ? 'bg-white text-zinc-950 shadow-xs'
                  : 'text-zinc-600 hover:text-zinc-950'
              }`}
            >
              CTA Presenter Only
            </button>
          </div>
        </div>
      </div>

      {/* Teleprompter Control Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-white border border-zinc-200 px-5 py-3.5">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={handleToggleStart}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-zinc-950 text-white text-xs font-semibold hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isScrolling ? (
              <>
                <Pause className="h-3.5 w-3.5" />
                Pause Scroll
              </>
            ) : countdown !== null ? (
              <>Starting in {countdown}...</>
            ) : (
              <>
                <Play className="h-3.5 w-3.5" />
                Start with 3s Cue
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-zinc-200 text-zinc-700 text-xs font-medium hover:bg-zinc-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Top
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-5 text-xs text-zinc-700">
          <label className="flex items-center gap-2.5">
            <span className="font-medium text-zinc-600 whitespace-nowrap">Scroll Speed</span>
            <input
              type="range"
              min={18}
              max={95}
              value={speed}
              onChange={(e) => setSpeed(Number(e.target.value))}
              className="w-24 accent-amber-600 cursor-pointer"
            />
            <span className="font-mono tabular-nums w-8 text-right">{speed}</span>
          </label>

          <div className="flex items-center gap-1.5">
            <span className="font-medium text-zinc-600 mr-1">Type Size</span>
            <button
              type="button"
              onClick={() => setFontSize((s) => Math.max(22, s - 4))}
              aria-label="Decrease teleprompter font size"
              className="p-1.5 rounded-md border border-zinc-200 hover:bg-zinc-50 cursor-pointer"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <span className="font-mono tabular-nums w-10 text-center">{fontSize}px</span>
            <button
              type="button"
              onClick={() => setFontSize((s) => Math.min(54, s + 4))}
              aria-label="Increase teleprompter font size"
              className="p-1.5 rounded-md border border-zinc-200 hover:bg-zinc-50 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setMirrored((m) => !m)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              mirrored
                ? 'border-amber-500 bg-amber-50 text-amber-900'
                : 'border-zinc-200 text-zinc-700 hover:bg-zinc-50'
            }`}
          >
            <FlipHorizontal2 className="h-3.5 w-3.5" />
            {mirrored ? 'Mirrored On' : 'Mirror Flip'}
          </button>
        </div>
      </div>

      {/* High-Contrast Dark Reading Stage */}
      <div className="relative rounded-2xl bg-[#09090B] border border-zinc-800 overflow-hidden">
        {/* Eye-Line Focal Guide */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-[34%] z-10 border-y border-amber-400/25 bg-amber-400/[0.04] h-20"
        />

        {countdown !== null && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/75 backdrop-blur-xs">
            <span className="font-display text-8xl font-extrabold text-amber-400 tabular-nums">
              {countdown}
            </span>
          </div>
        )}

        <div
          ref={containerRef}
          className="h-[520px] overflow-y-auto px-8 md:px-20 py-36 space-y-14 scroll-smooth"
          style={{
            transform: mirrored ? 'scaleX(-1)' : undefined,
          }}
        >
          {visibleScenes.map((scene) => (
            <div key={scene.id} className="max-w-3xl mx-auto space-y-3">
              <div className="flex items-center gap-2 text-xs font-mono text-amber-400 tabular-nums">
                <span>
                  {formatTimecode(scene.startTime)} – {formatTimecode(scene.endTime)}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {scene.indexLabel}. {scene.title}
                </span>
                <span aria-hidden="true">·</span>
                <span className="text-zinc-400">{scene.subtitle}</span>
              </div>
              <p
                className="font-display font-bold text-white leading-[1.38] tracking-wide"
                style={{ fontSize: `${fontSize}px` }}
              >
                {scene.voiceover}
              </p>
              <p className="text-xs text-zinc-400 pt-1">
                Cue: {scene.visualDirection}
              </p>
            </div>
          ))}
          <div className="h-56" />
        </div>
      </div>
    </section>
  );
};
