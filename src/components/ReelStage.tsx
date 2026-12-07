import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Play,
  Pause,
  PhoneCall,
  MapPin,
  ShieldCheck,
  GraduationCap,
  HeartPulse,
  Trees,
  Building2,
  Send,
} from 'lucide-react';
import {
  BrandSettings,
  ReelScene,
  formatTimecode,
  getActiveCaptionLine,
} from '../data/reelScript';

interface ReelStageProps {
  scenes: ReelScene[];
  activeScene: ReelScene;
  currentTime: number;
  totalDuration: number;
  isPlaying: boolean;
  brand: BrandSettings;
  hasVoiceoverForActive: boolean;
  isVoiceLocked: boolean;
  voiceLevel: number;
  onTogglePlay: () => void;
  onSelectScene: (sceneIndex: number) => void;
}

export const ReelStage: React.FC<ReelStageProps> = ({
  scenes,
  activeScene,
  currentTime,
  totalDuration,
  isPlaying,
  brand,
  hasVoiceoverForActive,
  isVoiceLocked,
  voiceLevel,
  onTogglePlay,
  onSelectScene,
}) => {
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  const sceneElapsed = Math.max(0, currentTime - activeScene.startTime);
  const sceneProgress = Math.min(1, sceneElapsed / Math.max(0.2, activeScene.duration));
  const captionLine = getActiveCaptionLine(activeScene.voiceover, sceneProgress);
  const imageBroken = Boolean(failedImages[activeScene.id]);

  return (
    <div className="relative mx-auto w-full max-w-[360px] aspect-[9/16] rounded-[24px] overflow-hidden bg-[#09090B] shadow-2xl border border-zinc-800 select-none">
      {/* Background 9:16 Visual Layer with Ken Burns Motion */}
      <AnimatePresence mode="wait">
        <motion.div
          key={activeScene.id}
          initial={{ opacity: 0.25, scale: 1.04 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0.2 }}
          transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
          className="absolute inset-0"
        >
          {!imageBroken ? (
            <img
              src={activeScene.imageUrl}
              alt={activeScene.imageAlt}
              referrerPolicy="no-referrer"
              onError={() =>
                setFailedImages((prev) => ({ ...prev, [activeScene.id]: true }))
              }
              className={`h-full w-full object-cover ${
                isPlaying
                  ? activeScene.kenBurns === 'in'
                    ? 'reel-ken-burns-in'
                    : 'reel-ken-burns-pan'
                  : ''
              }`}
            />
          ) : (
            <div className="h-full w-full bg-gradient-to-br from-zinc-900 via-stone-900 to-amber-950/60 flex items-center justify-center p-8 text-center">
              <div className="space-y-2">
                <p className="text-xs font-mono text-amber-400">
                  {activeScene.indexLabel} · {activeScene.title}
                </p>
                <p className="text-lg font-display font-bold text-white">
                  {activeScene.headline}
                </p>
              </div>
            </div>
          )}

          {/* Measured contrast scrims for crisp readability */}
          <div className="absolute inset-0 bg-gradient-to-b from-black/70 via-black/20 to-black/88" />
        </motion.div>
      </AnimatePresence>

      {/* Top Native Reels 5-Segment Progress Indicator */}
      <div className="absolute top-3 left-3 right-3 z-20 flex items-center gap-1.5">
        {scenes.map((scene, idx) => {
          let fillPct = 0;
          if (currentTime >= scene.endTime) {
            fillPct = 100;
          } else if (currentTime > scene.startTime) {
            fillPct = ((currentTime - scene.startTime) / scene.duration) * 100;
          }
          return (
            <button
              key={scene.id}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSelectScene(idx);
              }}
              aria-label={`Jump to ${scene.title}`}
              className="h-1 flex-1 rounded-full bg-white/25 overflow-hidden cursor-pointer hover:bg-white/40 transition-colors"
            >
              <div
                className="h-full bg-amber-400 transition-[width] duration-100 ease-linear"
                style={{ width: `${fillPct}%` }}
              />
            </button>
          );
        })}
      </div>

      {/* Top Quiet Metadata Line */}
      <div className="absolute top-6 left-4 right-4 z-20 flex items-center justify-between text-[11px] font-medium text-white/90 tracking-wide">
        <span className="truncate max-w-[205px]">{brand.brandName}</span>
        <span className="font-mono tabular-nums text-white/75 shrink-0">
          {formatTimecode(currentTime)} / {formatTimecode(totalDuration)}
        </span>
      </div>

      {/* Clickable Play / Pause Surface */}
      <button
        type="button"
        onClick={onTogglePlay}
        aria-label={isPlaying ? 'Pause reel preview' : 'Play reel preview'}
        className="absolute inset-0 z-10 flex items-center justify-center group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 focus-visible:ring-inset cursor-pointer"
      >
        <span
          className={`flex h-14 w-14 items-center justify-center rounded-full bg-black/55 backdrop-blur-sm border border-white/20 text-white transition-all duration-200 ${
            isPlaying
              ? 'opacity-0 scale-90 group-hover:opacity-100 group-hover:scale-100'
              : 'opacity-100 scale-100'
          }`}
        >
          {isPlaying ? <Pause className="h-6 w-6" /> : <Play className="h-6 w-6 ml-0.5" />}
        </span>
      </button>

      {/* Scene-Specific Broadcast Motion Graphics Overlays */}
      <div className="pointer-events-none absolute inset-x-4 top-14 bottom-4 z-20 flex flex-col justify-between">
        <AnimatePresence mode="wait">
          {activeScene.overlayType === 'hook' && (
            <motion.div
              key="overlay-hook"
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
              className="mt-10 space-y-3"
            >
              <p className="text-xs font-mono text-amber-300 tracking-wide">
                {activeScene.subHeadline}
              </p>
              <h2 className="font-display text-[30px] leading-[1.06] font-extrabold text-white tracking-tight drop-shadow-md text-balance">
                {activeScene.headline}
              </h2>
              <div className="h-1 w-14 bg-amber-400 rounded-full" />
            </motion.div>
          )}

          {activeScene.overlayType === 'growth-map' && (
            <motion.div
              key="overlay-growth"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
              className="mt-3 space-y-3"
            >
              <div>
                <p className="text-[11px] font-mono text-amber-300 tracking-wide">
                  {activeScene.subHeadline}
                </p>
                <h2 className="font-display text-[23px] leading-tight font-extrabold text-white tracking-tight text-balance">
                  {activeScene.headline}
                </h2>
              </div>

              {/* Animated IMT Kharkhoda 900-Acre Scale Map Graphic */}
              <div className="rounded-xl bg-black/65 backdrop-blur-md border border-white/15 p-3">
                <svg
                  viewBox="0 0 300 108"
                  className="w-full h-[92px]"
                  role="img"
                  aria-label="IMT Kharkhoda 900-acre Maruti plant map scale"
                >
                  {/* Grid lines */}
                  <g stroke="rgba(255,255,255,0.08)" strokeWidth="1">
                    <line x1="0" y1="27" x2="300" y2="27" />
                    <line x1="0" y1="54" x2="300" y2="54" />
                    <line x1="0" y1="81" x2="300" y2="81" />
                    <line x1="75" y1="0" x2="75" y2="108" />
                    <line x1="150" y1="0" x2="150" y2="108" />
                    <line x1="225" y1="0" x2="225" y2="108" />
                  </g>
                  {/* KMP Expressway corridor line */}
                  <motion.path
                    d="M 16 94 Q 115 72 288 18"
                    fill="none"
                    stroke="#F59E0B"
                    strokeWidth="3"
                    strokeDasharray="6 4"
                    initial={{ pathLength: 0 }}
                    animate={{ pathLength: 1 }}
                    transition={{ duration: 1.2, ease: 'easeOut' }}
                  />
                  {/* 900 Acre Maruti Industrial Polygon */}
                  <motion.rect
                    x="118"
                    y="24"
                    width="116"
                    height="50"
                    rx="6"
                    fill="rgba(245, 158, 11, 0.24)"
                    stroke="#FBBF24"
                    strokeWidth="1.75"
                    initial={{ opacity: 0, scale: 0.85 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ delay: 0.25, duration: 0.45 }}
                  />
                  <text
                    x="176"
                    y="46"
                    textAnchor="middle"
                    fill="#FEF3C7"
                    fontSize="10"
                    fontWeight="700"
                    fontFamily="Plus Jakarta Sans, sans-serif"
                  >
                    MARUTI SUZUKI PLANT
                  </text>
                  <text
                    x="176"
                    y="61"
                    textAnchor="middle"
                    fill="#FCD34D"
                    fontSize="9"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    900 ACRES · IMT KHARKHODA
                  </text>
                  {/* Sector 6 pin */}
                  <circle cx="72" cy="70" r="6" fill="#FFFFFF" />
                  <circle cx="72" cy="70" r="11" fill="rgba(255,255,255,0.22)" />
                  <text
                    x="72"
                    y="93"
                    textAnchor="middle"
                    fill="#FFFFFF"
                    fontSize="9"
                    fontWeight="600"
                    fontFamily="Plus Jakarta Sans, sans-serif"
                  >
                    Sector 6
                  </text>
                  <text
                    x="252"
                    y="14"
                    textAnchor="middle"
                    fill="#FCD34D"
                    fontSize="8.5"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    KMP Expwy
                  </text>
                </svg>
              </div>

              {/* 3 Key Growth Numbers Pop-up */}
              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { val: '900', label: 'Acres Plant' },
                  { val: '5 Lakh', label: 'Cars / Year' },
                  { val: '10,000+', label: 'Active Workers' },
                ].map((metric, idx) => (
                  <motion.div
                    key={metric.label}
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.2 + idx * 0.16, duration: 0.35 }}
                    className="rounded-lg bg-black/72 backdrop-blur-md border border-white/15 px-2 py-2.5 text-center"
                  >
                    <p className="font-mono tabular-nums text-[15px] font-bold text-amber-400 leading-none">
                      {metric.val}
                    </p>
                    <p className="mt-1 text-[10px] text-white/85 leading-tight">
                      {metric.label}
                    </p>
                  </motion.div>
                ))}
              </div>
            </motion.div>
          )}

          {activeScene.overlayType === 'connectivity-map' && (
            <motion.div
              key="overlay-connectivity"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
              className="mt-3 space-y-3"
            >
              <div>
                <p className="text-[11px] font-mono text-amber-300 tracking-wide">
                  {activeScene.subHeadline}
                </p>
                <h2 className="font-display text-[23px] leading-tight font-extrabold text-white tracking-tight text-balance">
                  {activeScene.headline}
                </h2>
              </div>

              {/* Animated Connectivity Corridor Overlay */}
              <div className="rounded-xl bg-black/68 backdrop-blur-md border border-white/15 p-3 space-y-2.5">
                <svg
                  viewBox="0 0 300 94"
                  className="w-full h-[80px]"
                  role="img"
                  aria-label="Sector 6 connectivity to KMP Expressway, NH-334B, Delhi, and Gurgaon"
                >
                  {/* Route lines */}
                  <motion.path
                    d="M 46 48 L 148 48 L 254 24"
                    fill="none"
                    stroke="#FBBF24"
                    strokeWidth="2.5"
                    initial={{ pathLength: 0 }}
                    animate={{ pathLength: 1 }}
                    transition={{ duration: 0.9 }}
                  />
                  <motion.path
                    d="M 148 48 L 254 72"
                    fill="none"
                    stroke="#FFFFFF"
                    strokeWidth="2"
                    strokeDasharray="4 4"
                    initial={{ pathLength: 0 }}
                    animate={{ pathLength: 1 }}
                    transition={{ duration: 1.0, delay: 0.2 }}
                  />
                  {/* Nodes */}
                  <circle cx="46" cy="48" r="7" fill="#F59E0B" />
                  <circle cx="148" cy="48" r="5" fill="#FFFFFF" />
                  <circle cx="254" cy="24" r="5" fill="#FBBF24" />
                  <circle cx="254" cy="72" r="5" fill="#FFFFFF" />

                  <text x="46" y="71" textAnchor="middle" fill="#FFFFFF" fontSize="9.5" fontWeight="700">
                    Sector 6
                  </text>
                  <text x="148" y="34" textAnchor="middle" fill="#FDE68A" fontSize="8.5" fontFamily="JetBrains Mono, monospace">
                    KMP &amp; NH-334B
                  </text>
                  <text x="254" y="13" textAnchor="middle" fill="#FFFFFF" fontSize="9" fontWeight="600">
                    Delhi Border
                  </text>
                  <text x="254" y="88" textAnchor="middle" fill="#FFFFFF" fontSize="9" fontWeight="600">
                    Gurgaon
                  </text>
                </svg>

                <div className="flex items-center justify-between border-t border-white/15 pt-2 text-[11px] text-white/90">
                  <span className="flex items-center gap-1.5 font-medium">
                    <ShieldCheck className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                    DDJAY Govt. Approved
                  </span>
                  <span className="font-mono text-amber-300">Zero Hassle</span>
                </div>
              </div>
            </motion.div>
          )}

          {activeScene.overlayType === 'radius-infra' && (
            <motion.div
              key="overlay-infra"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
              className="mt-3 space-y-3"
            >
              <div>
                <p className="text-[11px] font-mono text-amber-300 tracking-wide">
                  Sector 6 Neighborhood
                </p>
                <h2 className="font-display text-[25px] leading-tight font-extrabold text-white tracking-tight text-balance">
                  {activeScene.headline}
                </h2>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {[
                  { icon: GraduationCap, title: 'Intl. Schools & Colleges', dist: '2 km' },
                  { icon: HeartPulse, title: 'Multi-Specialty Hospitals', dist: '2.5 km' },
                  { icon: Building2, title: 'Tehsil & Civic Office', dist: '3 km' },
                  { icon: Trees, title: 'Parks & Gated Security', dist: 'Inside' },
                ].map((item, idx) => {
                  const Icon = item.icon;
                  return (
                    <motion.div
                      key={item.title}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: 0.15 + idx * 0.12 }}
                      className="rounded-lg bg-black/68 backdrop-blur-md border border-white/15 p-2.5"
                    >
                      <div className="flex items-center justify-between mb-1">
                        <Icon className="h-4 w-4 text-amber-400" />
                        <span className="font-mono text-[10px] text-amber-200 tabular-nums">
                          {item.dist}
                        </span>
                      </div>
                      <p className="text-[11px] font-semibold text-white leading-snug">
                        {item.title}
                      </p>
                    </motion.div>
                  );
                })}
              </div>
            </motion.div>
          )}

          {activeScene.overlayType === 'cta' && (
            <motion.div
              key="overlay-cta"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
              className="mt-4 space-y-3"
            >
              <div className="inline-block bg-amber-400 text-zinc-950 font-display font-extrabold text-xs tracking-wide px-3 py-1 rounded">
                {brand.urgencyLabel}
              </div>
              <h2 className="font-display text-[26px] leading-[1.1] font-extrabold text-white tracking-tight text-balance">
                {activeScene.headline}
              </h2>

              <div className="rounded-xl bg-black/78 backdrop-blur-md border border-amber-400/50 p-3.5 space-y-2.5">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-400 text-zinc-950 shrink-0">
                    <PhoneCall className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[10px] text-white/70">Call for Site Visit &amp; Plot Details</p>
                    <p className="font-mono tabular-nums text-[15px] font-bold text-white truncate">
                      {brand.phoneNumber}
                    </p>
                  </div>
                </div>
                <div className="flex items-center justify-between border-t border-white/15 pt-2 text-[11px]">
                  <span className="flex items-center gap-1.5 text-amber-300 font-semibold">
                    <Send className="h-3.5 w-3.5 shrink-0" />
                    DM &ldquo;{brand.dmKeyword}&rdquo;
                  </span>
                  <span className="text-white/75 truncate max-w-[140px]">
                    {brand.plotSizes}
                  </span>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Bottom Word-Synced Kinetic Hinglish Captions + Live Voice Meter */}
        <div className="space-y-2.5">
          {brand.showCaptions && captionLine.words.length > 0 && (
            <motion.div
              key={captionLine.fullLine}
              initial={{ opacity: 0.7, y: 5 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.14 }}
              className="rounded-xl bg-black/82 backdrop-blur-md border border-white/12 px-3.5 py-2.5 text-center"
            >
              <p className="text-[14px] font-bold leading-snug tracking-tight flex flex-wrap justify-center gap-x-1.5 gap-y-0.5">
                {captionLine.words.map((word, idx) => {
                  const isSpoken = idx === captionLine.activeWordIndex;
                  const isPast = idx < captionLine.activeWordIndex;
                  return (
                    <span
                      key={`${word}-${idx}`}
                      className={`transition-colors duration-100 ${
                        isSpoken
                          ? 'text-amber-300 scale-[1.04]'
                          : isPast
                          ? 'text-white'
                          : 'text-white/70'
                      }`}
                    >
                      {word}
                    </span>
                  );
                })}
              </p>
            </motion.div>
          )}

          <div className="flex items-center justify-between text-[10px] text-white/80 px-0.5">
            <span className="flex items-center gap-1">
              <MapPin className="h-3 w-3 text-amber-400" />
              Sector 6 · IMT Kharkhoda
            </span>

            <div className="flex items-center gap-2">
              {hasVoiceoverForActive && isPlaying && (
                <div
                  className="flex items-end gap-[2px] h-3"
                  aria-hidden="true"
                >
                  {[0.55, 1.0, 0.75, 0.9, 0.6].map((mult, idx) => {
                    const barHeight = Math.max(
                      25,
                      Math.min(100, Math.round(voiceLevel * 100 * mult))
                    );
                    return (
                      <span
                        key={idx}
                        className="w-[2.5px] rounded-full bg-amber-400 transition-[height] duration-75"
                        style={{ height: `${barHeight}%` }}
                      />
                    );
                  })}
                </div>
              )}
              <span className="font-mono text-amber-300/95">
                {isVoiceLocked
                  ? 'Frame-on-Voice Locked'
                  : hasVoiceoverForActive
                  ? 'AI VO Active'
                  : 'Beat Preview'}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
