import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  Volume2,
  VolumeX,
  Music,
  Subtitles,
  Mic,
  Wand2,
  Copy,
  Check,
  Download,
  RefreshCw,
  Lock,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  BrandSettings,
  DEFAULT_BRAND_SETTINGS,
  INITIAL_REEL_SCENES,
  ReelScene,
  buildProductionSheet,
  formatPreciseTimecode,
  formatTimecode,
  getTotalDuration,
  recalculateTimeline,
} from './data/reelScript';
import { beatEngine } from './audio/beatEngine';
import { ReelStage } from './components/ReelStage';
import { TeleprompterView } from './components/TeleprompterView';
import { ExportKitView } from './components/ExportKitView';
import { DriveStudioView } from './components/DriveStudioView';
import { googleSignIn, initAuth, logout } from './services/googleDrive';

type StudioTab = 'player' | 'script' | 'teleprompter' | 'drive' | 'export';

const STORAGE_KEY_SCENES = 'kharkhoda_reel_scenes_v3';
const STORAGE_KEY_BRAND = 'kharkhoda_reel_brand_v1';
const VOICE_BREATH_PAD_SEC = 0.16;

const VOICE_OPTIONS: Array<{
  id: BrandSettings['voiceName'];
  label: string;
  desc: string;
}> = [
  { id: 'Puck', label: 'Puck', desc: 'Energetic male presenter' },
  { id: 'Fenrir', label: 'Fenrir', desc: 'Deep confident narrator' },
  { id: 'Charon', label: 'Charon', desc: 'Crisp corporate anchor' },
  { id: 'Kore', label: 'Kore', desc: 'Warm articulate host' },
  { id: 'Zephyr', label: 'Zephyr', desc: 'Bright conversational tone' },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<StudioTab>('player');

  const [scenes, setScenes] = useState<ReelScene[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_SCENES);
      if (saved) {
        const parsed = JSON.parse(saved) as ReelScene[];
        if (Array.isArray(parsed) && parsed.length === INITIAL_REEL_SCENES.length) {
          return recalculateTimeline(parsed);
        }
      }
    } catch {
      // ignore
    }
    return INITIAL_REEL_SCENES;
  });

  const [brand, setBrand] = useState<BrandSettings>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_BRAND);
      if (saved) {
        return { ...DEFAULT_BRAND_SETTINGS, ...(JSON.parse(saved) as Partial<BrandSettings>) };
      }
    } catch {
      // ignore
    }
    return DEFAULT_BRAND_SETTINGS;
  });

  // Playback state
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [bgmEnabled, setBgmEnabled] = useState(true);
  const [bgmVolume, setBgmVolume] = useState(0.24);
  const [voEnabled, setVoEnabled] = useState(true);
  const [frameOnVoiceSync, setFrameOnVoiceSync] = useState(true);
  const [voiceLevel, setVoiceLevel] = useState(0.35);

  // Voiceover audio cache (sceneId -> base64 wav) + exact spoken WAV durations
  const [voiceoverClips, setVoiceoverClips] = useState<Record<string, string>>({});
  const [voiceDurations, setVoiceDurations] = useState<Record<string, number>>({});
  const [loadingVoSceneId, setLoadingVoSceneId] = useState<string | null>(null);
  const [isGeneratingAllVo, setIsGeneratingAllVo] = useState(false);
  const [voGenProgress, setVoGenProgress] = useState<{ done: number; total: number } | null>(null);
  const [rewritingSceneId, setRewritingSceneId] = useState<string | null>(null);
  const [apiFeedback, setApiFeedback] = useState<{
    type: 'error' | 'success';
    message: string;
  } | null>(null);
  const [copiedScript, setCopiedScript] = useState(false);

  // Google Drive Auth State (in-memory token managed by googleDrive.ts)
  const [driveUser, setDriveUser] = useState<User | null>(null);
  const [needsAuth, setNeedsAuth] = useState(true);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = initAuth(
      (user) => {
        setDriveUser(user);
        setNeedsAuth(false);
      },
      () => {
        setDriveUser(null);
        setNeedsAuth(true);
      }
    );
    return () => unsubscribe();
  }, []);

  const handleGoogleLogin = async () => {
    setIsLoggingIn(true);
    setAuthError(null);
    try {
      const result = await googleSignIn();
      if (result) {
        setDriveUser(result.user);
        setNeedsAuth(false);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Google sign-in failed.';
      setAuthError(msg);
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleGoogleLogout = async () => {
    await logout();
    setDriveUser(null);
    setNeedsAuth(true);
  };

  const handleApplyDriveImageToScene = (
    sceneId: string,
    objectUrl: string,
    fileName: string
  ) => {
    setScenes((prev) =>
      prev.map((s) =>
        s.id === sceneId
          ? { ...s, imageUrl: objectUrl, imageAlt: `Google Drive photo: ${fileName}` }
          : s
      )
    );
    setApiFeedback({
      type: 'success',
      message: `Imported "${fileName}" from Google Drive into Reel scene.`,
    });
  };

  const handleLoadProjectFromDrive = (
    loadedScenes: ReelScene[],
    loadedBrand: BrandSettings
  ) => {
    setIsPlaying(false);
    setCurrentTime(0);
    setScenes(recalculateTimeline(loadedScenes));
    setBrand({ ...DEFAULT_BRAND_SETTINGS, ...loadedBrand });
    setVoiceoverClips({});
    setVoiceDurations({});
  };

  const voAudioRef = useRef<HTMLAudioElement | null>(null);
  const voSceneMetaRef = useRef<{ sceneId: string; startTime: number; endTime: number; nextStartTime: number | null } | null>(null);
  const lastPlayedSceneIdRef = useRef<string | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastFrameTsRef = useRef<number>(0);

  const totalDuration = useMemo(() => getTotalDuration(scenes), [scenes]);

  const activeSceneIndex = useMemo(() => {
    const idx = scenes.findIndex(
      (s) => currentTime >= s.startTime && currentTime < s.endTime
    );
    return idx === -1 ? scenes.length - 1 : idx;
  }, [scenes, currentTime]);

  const activeScene = scenes[activeSceneIndex] ?? scenes[0];

  // Persist edits locally
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_SCENES, JSON.stringify(scenes));
    } catch {
      // ignore
    }
  }, [scenes]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_BRAND, JSON.stringify(brand));
    } catch {
      // ignore
    }
  }, [brand]);

  const stopVoiceoverAudio = useCallback(() => {
    if (voAudioRef.current) {
      voAudioRef.current.onended = null;
      voAudioRef.current.onerror = null;
      voAudioRef.current.pause();
      voAudioRef.current.currentTime = 0;
      voAudioRef.current = null;
    }
    voSceneMetaRef.current = null;
    beatEngine.setDucked(false);
    setVoiceLevel(0.2);
  }, []);

  const playSceneVoiceover = useCallback(
    (scene: ReelScene, sceneIndex: number, offsetSeconds = 0) => {
      stopVoiceoverAudio();
      if (!voEnabled) return;
      const base64 = voiceoverClips[scene.id];
      if (!base64) return;

      const audio = new Audio(`data:audio/wav;base64,${base64}`);
      voAudioRef.current = audio;
      const nextScene = scenes[sceneIndex + 1];
      voSceneMetaRef.current = {
        sceneId: scene.id,
        startTime: scene.startTime,
        endTime: scene.endTime,
        nextStartTime: nextScene ? nextScene.startTime : null,
      };

      beatEngine.setDucked(true);

      audio.onended = () => {
        beatEngine.setDucked(false);
        const meta = voSceneMetaRef.current;
        voAudioRef.current = null;
        voSceneMetaRef.current = null;

        // Frame-on-Voice exact cut: immediately advance to next beat when spoken line finishes
        if (frameOnVoiceSync && meta) {
          if (meta.nextStartTime !== null) {
            setCurrentTime(meta.nextStartTime + 0.01);
          } else {
            setCurrentTime(totalDuration);
            setIsPlaying(false);
          }
        }
      };

      audio.onerror = () => {
        beatEngine.setDucked(false);
        voAudioRef.current = null;
        voSceneMetaRef.current = null;
      };

      if (offsetSeconds > 0.12) {
        audio.addEventListener(
          'loadedmetadata',
          () => {
            if (Number.isFinite(audio.duration) && offsetSeconds < audio.duration - 0.1) {
              audio.currentTime = offsetSeconds;
            }
          },
          { once: true }
        );
      }

      void audio.play().catch(() => {
        beatEngine.setDucked(false);
      });
    },
    [voEnabled, voiceoverClips, scenes, frameOnVoiceSync, totalDuration, stopVoiceoverAudio]
  );

  // Sync BGM volume changes
  useEffect(() => {
    beatEngine.setVolume(bgmEnabled ? bgmVolume : 0);
  }, [bgmEnabled, bgmVolume]);

  // Main Playback Loop (Audio-Master Clock when Voiceover is active!)
  useEffect(() => {
    if (!isPlaying) {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      beatEngine.stop();
      stopVoiceoverAudio();
      lastPlayedSceneIdRef.current = null;
      return;
    }

    if (bgmEnabled) {
      beatEngine.setVolume(bgmVolume);
      beatEngine.start();
    }

    lastFrameTsRef.current = performance.now();
    const tick = (now: number) => {
      const dt = (now - lastFrameTsRef.current) / 1000;
      lastFrameTsRef.current = now;

      const activeVo = voAudioRef.current;
      const meta = voSceneMetaRef.current;

      // When Frame-on-Voice sync is ON and this beat's WAV is actively playing, lock timeline directly to audio.currentTime
      if (
        frameOnVoiceSync &&
        activeVo &&
        meta &&
        !activeVo.paused &&
        !activeVo.ended &&
        activeVo.readyState >= 2
      ) {
        const audioSyncedTime = Math.min(
          meta.endTime - 0.015,
          meta.startTime + activeVo.currentTime
        );
        setCurrentTime(audioSyncedTime);
        // Smooth organic vocal level meter animation tied to playback time
        const pulse =
          0.45 +
          Math.abs(Math.sin(now * 0.017)) * 0.35 +
          Math.abs(Math.cos(now * 0.029)) * 0.2;
        setVoiceLevel(pulse);
      } else {
        setCurrentTime((prev) => {
          const next = prev + dt;
          if (next >= totalDuration) {
            setIsPlaying(false);
            return totalDuration;
          }
          return next;
        });
      }

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [isPlaying, totalDuration, bgmEnabled, bgmVolume, frameOnVoiceSync, stopVoiceoverAudio]);

  // Trigger scene voiceover + transition swoosh on every beat boundary
  useEffect(() => {
    if (!isPlaying) return;
    if (lastPlayedSceneIdRef.current !== activeScene.id) {
      if (lastPlayedSceneIdRef.current !== null && bgmEnabled) {
        beatEngine.playTransitionSwoosh();
      }
      lastPlayedSceneIdRef.current = activeScene.id;
      const offset = Math.max(0, currentTime - activeScene.startTime);
      playSceneVoiceover(activeScene, activeSceneIndex, offset);
    }
  }, [isPlaying, activeScene, activeSceneIndex, currentTime, bgmEnabled, playSceneVoiceover]);

  // Cleanup audio on unmount
  useEffect(() => {
    return () => {
      beatEngine.stop();
      stopVoiceoverAudio();
    };
  }, [stopVoiceoverAudio]);

  const handleTogglePlay = () => {
    if (!isPlaying && currentTime >= totalDuration - 0.1) {
      setCurrentTime(0);
    }
    setIsPlaying((p) => !p);
  };

  const handleRestart = () => {
    stopVoiceoverAudio();
    lastPlayedSceneIdRef.current = null;
    setCurrentTime(0);
    setIsPlaying(true);
  };

  const handleSelectScene = (index: number) => {
    const target = scenes[index];
    if (!target) return;
    setCurrentTime(target.startTime);
    lastPlayedSceneIdRef.current = null;
    if (isPlaying) {
      playSceneVoiceover(target, index, 0);
      lastPlayedSceneIdRef.current = target.id;
    }
  };

  const handleScrub = (nextTime: number) => {
    setCurrentTime(nextTime);
    lastPlayedSceneIdRef.current = null;
    if (isPlaying) {
      const idx = scenes.findIndex((s) => nextTime >= s.startTime && nextTime < s.endTime);
      const targetIdx = idx === -1 ? scenes.length - 1 : idx;
      const target = scenes[targetIdx];
      if (target) {
        playSceneVoiceover(target, targetIdx, Math.max(0, nextTime - target.startTime));
        lastPlayedSceneIdRef.current = target.id;
      }
    }
  };

  const handleUpdateScene = (sceneId: string, patch: Partial<ReelScene>) => {
    setScenes((prev) =>
      recalculateTimeline(
        prev.map((s) => (s.id === sceneId ? { ...s, ...patch } : s))
      )
    );
    if (typeof patch.voiceover === 'string') {
      setVoiceoverClips((prev) => {
        if (!prev[sceneId]) return prev;
        const next = { ...prev };
        delete next[sceneId];
        return next;
      });
      setVoiceDurations((prev) => {
        if (!prev[sceneId]) return prev;
        const next = { ...prev };
        delete next[sceneId];
        return next;
      });
    }
  };

  const handleUpdateBrand = (patch: Partial<BrandSettings>) => {
    setBrand((prev) => ({ ...prev, ...patch }));
  };

  const handleResetAll = () => {
    setIsPlaying(false);
    setCurrentTime(0);
    setScenes(INITIAL_REEL_SCENES);
    setBrand(DEFAULT_BRAND_SETTINGS);
    setVoiceoverClips({});
    setVoiceDurations({});
    setApiFeedback({ type: 'success', message: 'Original script and default timings restored.' });
  };

  const requestSceneTts = async (
    scene: ReelScene,
    voiceName: BrandSettings['voiceName']
  ): Promise<{ audioBase64: string; durationSec: number }> => {
    const response = await fetch('/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: scene.voiceover,
        voiceName,
        style: `Charismatic North Indian real estate video presenter speaking natural Hinglish at a crisp, energetic, confident Instagram Reel pace for "${scene.title}". Clear authentic Indian pronunciation of Delhi-NCR, Sector 6, Kharkhoda, Deen Dayal Jan Awas Yojana, KMP Expressway, NH-334B, IMT Kharkhoda, and Maruti Suzuki.`,
      }),
    });
    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.error || 'Speech generation failed.');
    }
    return {
      audioBase64: data.audioBase64 as string,
      durationSec: typeof data.durationSec === 'number' && data.durationSec > 0 ? data.durationSec : scene.duration,
    };
  };

  const snapSceneDurationToVoice = (sceneId: string, spokenSec: number) => {
    const lockedDuration = Number((spokenSec + VOICE_BREATH_PAD_SEC).toFixed(2));
    setScenes((prev) =>
      recalculateTimeline(
        prev.map((s) => (s.id === sceneId ? { ...s, duration: lockedDuration } : s))
      )
    );
  };

  const generateVoiceoverForScene = async (scene: ReelScene): Promise<boolean> => {
    setApiFeedback(null);
    setLoadingVoSceneId(scene.id);
    try {
      const { audioBase64, durationSec } = await requestSceneTts(scene, brand.voiceName);
      setVoiceoverClips((prev) => ({ ...prev, [scene.id]: audioBase64 }));
      setVoiceDurations((prev) => ({ ...prev, [scene.id]: durationSec }));
      if (frameOnVoiceSync) {
        snapSceneDurationToVoice(scene.id, durationSec);
      }
      setApiFeedback({
        type: 'success',
        message: `Beat ${scene.indexLabel} voiced (${durationSec.toFixed(1)}s) and frame-locked to voice.`,
      });
      return true;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to generate voiceover.';
      setApiFeedback({ type: 'error', message: msg });
      return false;
    } finally {
      setLoadingVoSceneId(null);
    }
  };

  const handleGenerateAllVoiceovers = async (autoPlayAfter = false) => {
    setApiFeedback(null);
    setIsPlaying(false);
    stopVoiceoverAudio();
    setIsGeneratingAllVo(true);
    setVoGenProgress({ done: 0, total: scenes.length });

    let completed = 0;
    const newClips: Record<string, string> = {};
    const newDurations: Record<string, number> = {};

    try {
      await Promise.all(
        scenes.map(async (scene) => {
          const { audioBase64, durationSec } = await requestSceneTts(scene, brand.voiceName);
          newClips[scene.id] = audioBase64;
          newDurations[scene.id] = durationSec;
          completed += 1;
          setVoGenProgress({ done: completed, total: scenes.length });
        })
      );

      setVoiceoverClips((prev) => ({ ...prev, ...newClips }));
      setVoiceDurations((prev) => ({ ...prev, ...newDurations }));

      // Snap every single beat frame boundary to its exact spoken WAV length!
      const syncedScenes = recalculateTimeline(
        scenes.map((scene) => {
          const spoken = newDurations[scene.id];
          return spoken
            ? { ...scene, duration: Number((spoken + VOICE_BREATH_PAD_SEC).toFixed(2)) }
            : scene;
        })
      );
      setScenes(syncedScenes);
      setFrameOnVoiceSync(true);
      setVoEnabled(true);
      setCurrentTime(0);
      lastPlayedSceneIdRef.current = null;

      const syncedTotal = getTotalDuration(syncedScenes);
      setApiFeedback({
        type: 'success',
        message: `All ${scenes.length} Hinglish studio voiceovers generated (${syncedTotal.toFixed(1)}s total) and every frame cut is locked to the voice.`,
      });

      if (autoPlayAfter) {
        window.setTimeout(() => {
          setIsPlaying(true);
        }, 120);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Could not synthesize all voiceovers.';
      setApiFeedback({ type: 'error', message: msg });
    } finally {
      setIsGeneratingAllVo(false);
      setVoGenProgress(null);
    }
  };

  const handleSyncExistingFramesToVoice = () => {
    const syncedScenes = recalculateTimeline(
      scenes.map((scene) => {
        const spoken = voiceDurations[scene.id];
        return spoken
          ? { ...scene, duration: Number((spoken + VOICE_BREATH_PAD_SEC).toFixed(2)) }
          : scene;
      })
    );
    setScenes(syncedScenes);
    setFrameOnVoiceSync(true);
    setApiFeedback({
      type: 'success',
      message: 'All generated scenes snapped to exact spoken voiceover durations.',
    });
  };

  const handleRewriteScene = async (scene: ReelScene) => {
    setApiFeedback(null);
    setRewritingSceneId(scene.id);
    try {
      const response = await fetch('/api/rewrite-scene', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sceneTitle: `${scene.title} (${scene.subtitle})`,
          currentVoiceover: scene.voiceover,
          visualNotes: scene.visualDirection,
          tone: 'Fresh high-retention conversational Hinglish Reel variation',
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Could not generate variation.');
      }
      handleUpdateScene(scene.id, {
        voiceover: data.voiceover,
        headline: data.headline || scene.headline,
      });
      setApiFeedback({
        type: 'success',
        message: `Fresh Hinglish variation applied to ${scene.indexLabel}. ${scene.title}.`,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to rewrite scene.';
      setApiFeedback({ type: 'error', message: msg });
    } finally {
      setRewritingSceneId(null);
    }
  };

  const handleCopyFullScript = async () => {
    try {
      await navigator.clipboard.writeText(buildProductionSheet(scenes, brand));
      setCopiedScript(true);
      window.setTimeout(() => setCopiedScript(false), 2000);
    } catch {
      // ignore
    }
  };

  const handleDownloadScript = () => {
    const blob = new Blob([buildProductionSheet(scenes, brand)], {
      type: 'text/plain;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'imt-kharkhoda-sector6-reel-script.txt';
    a.click();
    URL.revokeObjectURL(url);
  };

  const readyVoCount = scenes.filter((s) => Boolean(voiceoverClips[s.id])).length;
  const isActiveSceneVoiceLocked = Boolean(voiceDurations[activeScene.id]) && frameOnVoiceSync;

  return (
    <div className="min-h-screen bg-[#F8F8F6] text-[#09090B] flex flex-col">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-[#F8F8F6]/95 backdrop-blur-sm border-b border-zinc-200/90">
        <div className="mx-auto max-w-[1360px] px-5 sm:px-8 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setActiveTab('player')}
            className="font-display text-lg font-extrabold tracking-tight text-zinc-950 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Kharkhoda Studio
          </button>

          <nav
            aria-label="Studio workspace views"
            className="hidden md:flex items-center gap-7 text-sm font-medium"
          >
            {(
              [
                { id: 'player', label: 'Reel Player' },
                { id: 'script', label: 'Script & Cues' },
                { id: 'teleprompter', label: 'Teleprompter' },
                { id: 'drive', label: 'Google Drive' },
                { id: 'export', label: 'Export & Kit' },
              ] as const
            ).map((navItem) => {
              const active = activeTab === navItem.id;
              return (
                <button
                  key={navItem.id}
                  type="button"
                  onClick={() => setActiveTab(navItem.id)}
                  className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                    active
                      ? 'text-zinc-950 border-amber-600 font-semibold'
                      : 'text-zinc-600 border-transparent hover:text-zinc-950'
                  }`}
                >
                  {navItem.label}
                </button>
              );
            })}
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('export')}
              className="px-4 py-2 rounded-lg bg-zinc-950 text-white text-xs font-semibold hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Export Video
            </button>
          </div>
        </div>

        {/* Mobile Secondary View Selector */}
        <div className="md:hidden border-t border-zinc-200 px-4 py-2 flex items-center gap-4 overflow-x-auto text-xs font-medium">
          {(
            [
              { id: 'player', label: 'Reel Player' },
              { id: 'script', label: 'Script & Cues' },
              { id: 'teleprompter', label: 'Teleprompter' },
              { id: 'drive', label: 'Google Drive' },
              { id: 'export', label: 'Export & Kit' },
            ] as const
          ).map((navItem) => (
            <button
              key={navItem.id}
              type="button"
              onClick={() => setActiveTab(navItem.id)}
              className={`whitespace-nowrap shrink-0 pb-1 border-b-2 ${
                activeTab === navItem.id
                  ? 'text-zinc-950 border-amber-600 font-semibold'
                  : 'text-zinc-500 border-transparent'
              }`}
            >
              {navItem.label}
            </button>
          ))}
        </div>
      </header>

      {/* Main Content Workspace */}
      <main className="mx-auto w-full max-w-[1360px] flex-1 px-5 sm:px-8 py-8">
        {activeTab === 'player' && (
          <div className="space-y-8">
            {/* Compact Editorial Title Strip */}
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-zinc-200 pb-6">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500 font-mono tabular-nums">
                  <span>Instagram Reel / YouTube Shorts</span>
                  <span aria-hidden="true">·</span>
                  <span>{totalDuration.toFixed(1)}s Frame-on-Voice</span>
                  <span aria-hidden="true">·</span>
                  <span>Hinglish</span>
                  <span aria-hidden="true">·</span>
                  <span>{readyVoCount}/{scenes.length} Studio VO Ready</span>
                </div>
                <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-zinc-950 text-balance">
                  IMT Kharkhoda &amp; Sector 6 Reel Studio
                </h1>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => handleGenerateAllVoiceovers(true)}
                  disabled={isGeneratingAllVo || loadingVoSceneId !== null}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-amber-500 text-zinc-950 text-xs font-bold hover:bg-amber-400 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Mic className="h-3.5 w-3.5" />
                  {isGeneratingAllVo && voGenProgress
                    ? `Voicing & Locking Frames (${voGenProgress.done}/${voGenProgress.total})...`
                    : readyVoCount === scenes.length
                    ? 'Regenerate Voiceover & Play Synced'
                    : 'Generate Perfect Voiceover & Sync Frames'}
                </button>
                <button
                  type="button"
                  onClick={handleResetAll}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg border border-zinc-300 bg-white text-zinc-700 text-xs font-medium hover:bg-zinc-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Reset Script
                </button>
              </div>
            </div>

            {apiFeedback && (
              <div
                className={`rounded-lg px-4 py-3 text-xs font-medium flex items-center justify-between gap-4 border ${
                  apiFeedback.type === 'error'
                    ? 'bg-red-50 text-red-800 border-red-200'
                    : 'bg-zinc-900 text-white border-zinc-800'
                }`}
              >
                <span>{apiFeedback.message}</span>
                <button
                  type="button"
                  onClick={() => setApiFeedback(null)}
                  className="text-xs underline opacity-80 hover:opacity-100 cursor-pointer shrink-0"
                >
                  Dismiss
                </button>
              </div>
            )}

            {/* Primary 2-Column Studio Split */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
              {/* Left Focal Anchor: 9:16 Cinema Stage + Transport & Audio Mixer */}
              <div className="lg:col-span-5 flex flex-col justify-between rounded-2xl bg-[#111114] border border-zinc-800 p-5 sm:p-6 text-white">
                <ReelStage
                  scenes={scenes}
                  activeScene={activeScene}
                  currentTime={currentTime}
                  totalDuration={totalDuration}
                  isPlaying={isPlaying}
                  brand={brand}
                  hasVoiceoverForActive={Boolean(voiceoverClips[activeScene.id])}
                  isVoiceLocked={isActiveSceneVoiceLocked}
                  voiceLevel={voiceLevel}
                  onTogglePlay={handleTogglePlay}
                  onSelectScene={handleSelectScene}
                />

                {/* Timeline Scrubber & Transport */}
                <div className="mt-5 space-y-4">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-zinc-400">
                      <span>
                        {activeScene.indexLabel}. {activeScene.title}
                      </span>
                      <span>
                        {formatPreciseTimecode(currentTime)} / {formatPreciseTimecode(totalDuration)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={totalDuration}
                      step={0.05}
                      value={currentTime}
                      onChange={(e) => handleScrub(Number(e.target.value))}
                      aria-label="Scrub reel timeline"
                      className="w-full accent-amber-400 cursor-pointer"
                    />
                  </div>

                  {/* Playback & Mixer Controls */}
                  <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1 border-t border-zinc-800">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleTogglePlay}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-400 text-zinc-950 text-xs font-bold hover:bg-amber-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {isPlaying ? (
                          <>
                            <Pause className="h-3.5 w-3.5" />
                            Pause
                          </>
                        ) : (
                          <>
                            <Play className="h-3.5 w-3.5" />
                            Play Reel
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={handleRestart}
                        aria-label="Restart reel from beginning"
                        className="p-2 rounded-lg bg-zinc-800 text-zinc-200 hover:bg-zinc-700 transition-colors cursor-pointer"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setFrameOnVoiceSync((v) => !v)}
                        title="Lock frame cuts and captions directly to spoken voiceover clock"
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          frameOnVoiceSync
                            ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                            : 'bg-zinc-900 text-zinc-500 border border-transparent'
                        }`}
                      >
                        <Lock className="h-3 w-3" />
                        Sync
                      </button>

                      <button
                        type="button"
                        onClick={() => setBgmEnabled((v) => !v)}
                        title="Toggle upbeat background beat"
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          bgmEnabled
                            ? 'bg-zinc-800 text-amber-300'
                            : 'bg-zinc-900 text-zinc-500'
                        }`}
                      >
                        <Music className="h-3.5 w-3.5" />
                        Beat
                      </button>

                      <button
                        type="button"
                        onClick={() => setVoEnabled((v) => !v)}
                        title="Toggle Hinglish voiceover track"
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          voEnabled
                            ? 'bg-zinc-800 text-white'
                            : 'bg-zinc-900 text-zinc-500'
                        }`}
                      >
                        {voEnabled ? (
                          <Volume2 className="h-3.5 w-3.5" />
                        ) : (
                          <VolumeX className="h-3.5 w-3.5" />
                        )}
                        VO
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          handleUpdateBrand({ showCaptions: !brand.showCaptions })
                        }
                        title="Toggle kinetic Hinglish captions"
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          brand.showCaptions
                            ? 'bg-zinc-800 text-white'
                            : 'bg-zinc-900 text-zinc-500'
                        }`}
                      >
                        <Subtitles className="h-3.5 w-3.5" />
                        CC
                      </button>
                    </div>
                  </div>

                  {/* Beat Volume Slider */}
                  <div className="flex items-center justify-between gap-3 text-[11px] text-zinc-400">
                    <span>Upbeat Beat Mix (Auto-Ducks on VO)</span>
                    <input
                      type="range"
                      min={0}
                      max={0.65}
                      step={0.02}
                      value={bgmVolume}
                      onChange={(e) => setBgmVolume(Number(e.target.value))}
                      aria-label="Background music volume"
                      className="w-32 accent-amber-400 cursor-pointer"
                    />
                    <span className="font-mono tabular-nums w-9 text-right">
                      {Math.round((bgmVolume / 0.65) * 100)}%
                    </span>
                  </div>
                </div>
              </div>

              {/* Right Column: Active Scene Director & Live Voiceover Inspector */}
              <div className="lg:col-span-7 flex flex-col justify-between rounded-2xl bg-white border border-zinc-200 p-6 sm:p-7 space-y-6">
                <div className="space-y-6">
                  {/* Active Beat Header */}
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-zinc-100 pb-5">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-zinc-500 tabular-nums">
                        <span>
                          {formatPreciseTimecode(activeScene.startTime)} –{' '}
                          {formatPreciseTimecode(activeScene.endTime)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {voiceDurations[activeScene.id]
                            ? `Voice ${voiceDurations[activeScene.id].toFixed(1)}s · Frame Locked`
                            : `${activeScene.duration.toFixed(1)}s Beat`}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{activeScene.subtitle}</span>
                      </div>
                      <h2 className="mt-1 font-display text-2xl font-bold text-zinc-950">
                        {activeScene.indexLabel}. {activeScene.title}
                      </h2>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => generateVoiceoverForScene(activeScene)}
                        disabled={loadingVoSceneId !== null || isGeneratingAllVo}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-zinc-950 text-white text-xs font-semibold hover:bg-zinc-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Mic className="h-3.5 w-3.5 text-amber-400" />
                        {loadingVoSceneId === activeScene.id
                          ? 'Synthesizing...'
                          : voiceoverClips[activeScene.id]
                          ? 'Re-voice & Lock Frame'
                          : 'Voice Beat & Lock Frame'}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleRewriteScene(activeScene)}
                        disabled={rewritingSceneId !== null}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-zinc-300 text-zinc-800 text-xs font-medium hover:bg-zinc-50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Wand2 className="h-3.5 w-3.5" />
                        {rewritingSceneId === activeScene.id
                          ? 'Rewriting...'
                          : 'Test Alternate Hook'}
                      </button>
                    </div>
                  </div>

                  {/* Hinglish Voiceover Editor */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <label
                        htmlFor="scene-vo-input"
                        className="font-semibold text-zinc-800"
                      >
                        Voiceover Script (Hinglish)
                      </label>
                      <span className="font-mono text-zinc-500 tabular-nums">
                        {activeScene.voiceover.trim().split(/\s+/).filter(Boolean).length} words ·{' '}
                        {voiceDurations[activeScene.id]
                          ? `Spoken WAV: ${voiceDurations[activeScene.id].toFixed(2)}s`
                          : 'Not yet voiced'}
                      </span>
                    </div>
                    <textarea
                      id="scene-vo-input"
                      rows={4}
                      value={activeScene.voiceover}
                      onChange={(e) =>
                        handleUpdateScene(activeScene.id, { voiceover: e.target.value })
                      }
                      className="w-full rounded-xl border border-zinc-300 bg-[#FBFBFA] px-4 py-3 text-sm leading-relaxed text-zinc-900 focus:outline-none focus:border-zinc-900"
                    />
                  </div>

                  {/* On-Screen Headline + Duration + Voice Persona */}
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
                    <label className="sm:col-span-6 space-y-1.5">
                      <span className="text-xs font-semibold text-zinc-800">
                        On-Screen Headline
                      </span>
                      <input
                        type="text"
                        value={activeScene.headline}
                        onChange={(e) =>
                          handleUpdateScene(activeScene.id, { headline: e.target.value })
                        }
                        className="w-full rounded-lg border border-zinc-300 px-3.5 py-2 text-sm text-zinc-950 focus:outline-none focus:border-zinc-900"
                      />
                    </label>

                    <label className="sm:col-span-3 space-y-1.5">
                      <span className="text-xs font-semibold text-zinc-800">
                        Frame Duration (s)
                      </span>
                      <input
                        type="number"
                        min={2}
                        max={25}
                        step={0.1}
                        value={activeScene.duration}
                        onChange={(e) => {
                          const val = Math.max(2, Math.min(25, Number(e.target.value) || 4));
                          handleUpdateScene(activeScene.id, { duration: val });
                        }}
                        className="w-full rounded-lg border border-zinc-300 px-3.5 py-2 text-sm font-mono tabular-nums text-zinc-950 focus:outline-none focus:border-zinc-900"
                      />
                    </label>

                    <label className="sm:col-span-3 space-y-1.5">
                      <span className="text-xs font-semibold text-zinc-800">
                        Narrator Voice
                      </span>
                      <select
                        value={brand.voiceName}
                        onChange={(e) =>
                          handleUpdateBrand({
                            voiceName: e.target.value as BrandSettings['voiceName'],
                          })
                        }
                        className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-950 focus:outline-none focus:border-zinc-900"
                      >
                        {VOICE_OPTIONS.map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  {/* Visual & B-Roll Direction */}
                  <div className="space-y-1.5">
                    <label
                      htmlFor="scene-visual-input"
                      className="text-xs font-semibold text-zinc-800"
                    >
                      Visual &amp; B-Roll Direction
                    </label>
                    <textarea
                      id="scene-visual-input"
                      rows={2}
                      value={activeScene.visualDirection}
                      onChange={(e) =>
                        handleUpdateScene(activeScene.id, {
                          visualDirection: e.target.value,
                        })
                      }
                      className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-xs leading-relaxed text-zinc-700 focus:outline-none focus:border-zinc-900"
                    />
                  </div>
                </div>

                {/* Quick Live CTA Customization Bar */}
                <div className="pt-5 border-t border-zinc-200 grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  <label className="space-y-1">
                    <span className="text-[11px] font-medium text-zinc-500">
                      CTA Phone Number
                    </span>
                    <input
                      type="text"
                      value={brand.phoneNumber}
                      onChange={(e) => handleUpdateBrand({ phoneNumber: e.target.value })}
                      className="w-full rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-mono tabular-nums text-zinc-900 focus:outline-none focus:border-zinc-900"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] font-medium text-zinc-500">
                      DM Keyword
                    </span>
                    <input
                      type="text"
                      value={brand.dmKeyword}
                      onChange={(e) => handleUpdateBrand({ dmKeyword: e.target.value })}
                      className="w-full rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-mono text-zinc-900 focus:outline-none focus:border-zinc-900"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] font-medium text-zinc-500">
                      Urgency Overlay
                    </span>
                    <input
                      type="text"
                      value={brand.urgencyLabel}
                      onChange={(e) => handleUpdateBrand({ urgencyLabel: e.target.value })}
                      className="w-full rounded-lg border border-zinc-200 px-3 py-1.5 text-xs text-zinc-900 focus:outline-none focus:border-zinc-900"
                    />
                  </label>
                </div>
              </div>
            </div>

            {/* Full-Width 5-Scene Frame-on-Voice Storyboard Strip */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-lg font-bold text-zinc-950">
                  5-Beat Frame-on-Voice Timeline
                </h2>
                <div className="flex items-center gap-4 text-xs">
                  {readyVoCount > 0 && (
                    <button
                      type="button"
                      onClick={handleSyncExistingFramesToVoice}
                      className="font-semibold text-amber-700 hover:text-amber-900 underline underline-offset-4 cursor-pointer"
                    >
                      Snap All Frames to Voice Durations
                    </button>
                  )}
                  <span className="font-mono text-zinc-500 tabular-nums">
                    Total {formatPreciseTimecode(totalDuration)}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
                {scenes.map((scene, idx) => {
                  const isActive = idx === activeSceneIndex;
                  const spokenDur = voiceDurations[scene.id];
                  return (
                    <button
                      key={scene.id}
                      type="button"
                      onClick={() => handleSelectScene(idx)}
                      className={`group text-left rounded-xl overflow-hidden border transition-all cursor-pointer bg-white ${
                        isActive
                          ? 'border-amber-600 ring-1 ring-amber-500/40'
                          : 'border-zinc-200 hover:border-zinc-400'
                      }`}
                    >
                      <div className="relative h-28 w-full bg-zinc-900 overflow-hidden">
                        <img
                          src={scene.imageUrl}
                          alt={scene.imageAlt}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/78 via-black/15 to-transparent" />
                        <div className="absolute bottom-2 left-2.5 right-2.5 flex items-center justify-between text-[11px] font-mono text-white tabular-nums">
                          <span>
                            {formatPreciseTimecode(scene.startTime)}–{formatPreciseTimecode(scene.endTime)}
                          </span>
                          <span className="text-amber-300">{scene.duration.toFixed(1)}s</span>
                        </div>
                      </div>

                      <div className="p-3.5 space-y-1">
                        <p className="text-sm font-display font-bold text-zinc-950 truncate">
                          {scene.indexLabel}. {scene.title}
                        </p>
                        <p className="text-xs text-zinc-500 truncate">{scene.subtitle}</p>
                        <p className="pt-1 text-[11px] font-mono text-zinc-600 tabular-nums">
                          {spokenDur
                            ? `Voice Locked · ${spokenDur.toFixed(1)}s`
                            : 'Ready to Voice'}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'script' && (
          <section className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-zinc-200 pb-6">
              <div>
                <p className="text-xs font-mono text-zinc-500">
                  Full Hinglish Production Breakdown · {totalDuration.toFixed(1)}s
                </p>
                <h1 className="mt-1 font-display text-3xl font-bold tracking-tight text-zinc-950">
                  Shotlist, Visual Cues &amp; Voiceover Script
                </h1>
              </div>
              <div className="flex items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={handleCopyFullScript}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-zinc-300 bg-white text-xs font-semibold text-zinc-800 hover:bg-zinc-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {copiedScript ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                      Copied Script
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copy Full Script
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleDownloadScript}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-zinc-950 text-white text-xs font-semibold hover:bg-zinc-800 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download .TXT
                </button>
              </div>
            </div>

            <div className="divide-y divide-zinc-200 rounded-2xl bg-white border border-zinc-200 overflow-hidden">
              {scenes.map((scene, idx) => (
                <div
                  key={scene.id}
                  className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
                >
                  <div className="lg:col-span-3 flex gap-4 items-start">
                    <img
                      src={scene.imageUrl}
                      alt={scene.imageAlt}
                      referrerPolicy="no-referrer"
                      className="w-16 h-24 rounded-lg object-cover shrink-0 bg-zinc-900"
                    />
                    <div className="min-w-0 space-y-1">
                      <p className="font-mono text-xs text-amber-700 font-semibold tabular-nums">
                        {formatPreciseTimecode(scene.startTime)} –{' '}
                        {formatPreciseTimecode(scene.endTime)}
                      </p>
                      <h2 className="font-display text-lg font-bold text-zinc-950">
                        {scene.indexLabel}. {scene.title}
                      </h2>
                      <p className="text-xs text-zinc-500">{scene.subtitle}</p>
                      <button
                        type="button"
                        onClick={() => {
                          handleSelectScene(idx);
                          setActiveTab('player');
                        }}
                        className="mt-1 text-xs font-semibold text-zinc-900 underline underline-offset-4 hover:text-amber-700 cursor-pointer"
                      >
                        Preview in Stage
                      </button>
                    </div>
                  </div>

                  <div className="lg:col-span-4 space-y-2">
                    <p className="text-xs font-semibold text-zinc-700">
                      Visual Direction &amp; On-Screen Text
                    </p>
                    <p className="text-xs font-semibold text-amber-800">
                      Headline: {scene.headline}
                    </p>
                    <textarea
                      rows={3}
                      value={scene.visualDirection}
                      onChange={(e) =>
                        handleUpdateScene(scene.id, { visualDirection: e.target.value })
                      }
                      className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs leading-relaxed text-zinc-700 focus:outline-none focus:border-zinc-900"
                    />
                  </div>

                  <div className="lg:col-span-5 space-y-2">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-semibold text-zinc-700">
                        Voiceover (Hinglish)
                      </p>
                      <button
                        type="button"
                        onClick={() => generateVoiceoverForScene(scene)}
                        disabled={loadingVoSceneId !== null}
                        className="text-xs font-semibold text-zinc-900 hover:text-amber-700 cursor-pointer"
                      >
                        {loadingVoSceneId === scene.id
                          ? 'Generating...'
                          : voiceDurations[scene.id]
                          ? `Voice Locked (${voiceDurations[scene.id].toFixed(1)}s) · Re-voice`
                          : 'Generate WAV & Lock Frame'}
                      </button>
                    </div>
                    <textarea
                      rows={4}
                      value={scene.voiceover}
                      onChange={(e) =>
                        handleUpdateScene(scene.id, { voiceover: e.target.value })
                      }
                      className="w-full rounded-lg border border-zinc-300 bg-white px-3.5 py-2.5 text-sm leading-relaxed text-zinc-900 focus:outline-none focus:border-zinc-900"
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {activeTab === 'teleprompter' && <TeleprompterView scenes={scenes} />}

        {activeTab === 'drive' && (
          <DriveStudioView
            user={driveUser}
            needsAuth={needsAuth}
            isLoggingIn={isLoggingIn}
            authError={authError}
            onLogin={handleGoogleLogin}
            onLogout={handleGoogleLogout}
            scenes={scenes}
            brand={brand}
            voiceoverClips={voiceoverClips}
            bgmEnabled={bgmEnabled}
            bgmVolume={bgmVolume}
            onApplyDriveImageToScene={handleApplyDriveImageToScene}
            onLoadProjectFromDrive={handleLoadProjectFromDrive}
          />
        )}

        {activeTab === 'export' && (
          <ExportKitView
            scenes={scenes}
            brand={brand}
            voiceoverClips={voiceoverClips}
            bgmEnabled={bgmEnabled}
            bgmVolume={bgmVolume}
            onUpdateBrand={handleUpdateBrand}
            onGenerateAllVoiceovers={() => handleGenerateAllVoiceovers(false)}
            isGeneratingAllVo={isGeneratingAllVo}
            isDriveConnected={!needsAuth && Boolean(driveUser)}
            onOpenDriveTab={() => setActiveTab('drive')}
          />
        )}
      </main>

      <footer className="mt-10 border-t border-zinc-200 bg-white/70">
        <div className="mx-auto max-w-[1360px] px-5 sm:px-8 py-5 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-zinc-500">
          <span>Kharkhoda Studio · IMT Kharkhoda &amp; Sector 6 DDJAY Reel Workspace</span>
          <span className="font-mono tabular-nums">
            9:16 Vertical · {formatTimecode(totalDuration)} · {brand.phoneNumber}
          </span>
        </div>
      </footer>
    </div>
  );
}
