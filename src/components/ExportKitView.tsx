import React, { useRef, useState } from 'react';
import {
  Download,
  Copy,
  Check,
  Film,
  FileText,
  Volume2,
  X,
} from 'lucide-react';
import {
  BrandSettings,
  ReelScene,
  buildProductionSheet,
  buildSocialCaption,
  formatTimecode,
  getTotalDuration,
} from '../data/reelScript';
import { ExportProgress, exportReelToWebM } from '../utils/reelExporter';
import { ensureStudioFolder, uploadBlobToDrive } from '../services/googleDrive';

interface ExportKitViewProps {
  scenes: ReelScene[];
  brand: BrandSettings;
  voiceoverClips: Record<string, string>;
  bgmEnabled: boolean;
  bgmVolume: number;
  onUpdateBrand: (patch: Partial<BrandSettings>) => void;
  onGenerateAllVoiceovers: () => Promise<void>;
  isGeneratingAllVo: boolean;
  isDriveConnected?: boolean;
  onOpenDriveTab?: () => void;
}

export const ExportKitView: React.FC<ExportKitViewProps> = ({
  scenes,
  brand,
  voiceoverClips,
  bgmEnabled,
  bgmVolume,
  onUpdateBrand,
  onGenerateAllVoiceovers,
  isGeneratingAllVo,
  isDriveConnected = false,
  onOpenDriveTab,
}) => {
  const [exporting, setExporting] = useState(false);
  const [progress, setProgress] = useState<ExportProgress | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [driveSuccess, setDriveSuccess] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const generatedVoCount = scenes.filter((s) => Boolean(voiceoverClips[s.id])).length;
  const socialCaption = buildSocialCaption(brand);
  const dmAutoReply = `Namaste! Sector 6, Kharkhoda (IMT Kharkhoda · 900-Acre Maruti Plant ke bilkul paas) mein government-approved DDJAY residential plots (${brand.plotSizes}) available hain. Free site visit aur brochure ke liye call / WhatsApp karein: ${brand.phoneNumber}`;

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // fallback ignored
    }
  };

  const handleDownloadShotlist = () => {
    const content = buildProductionSheet(scenes, brand);
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'imt-kharkhoda-sector6-reel-script.txt';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadSceneWav = (scene: ReelScene) => {
    const base64 = voiceoverClips[scene.id];
    if (!base64) return;
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const blob = new Blob([bytes], { type: 'audio/wav' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kharkhoda-scene-${scene.indexLabel}-voiceover.wav`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleStartVideoExport = async (saveToDrive = false) => {
    setExportError(null);
    setDriveSuccess(null);
    setExporting(true);
    setProgress({ percent: 0, status: 'Initializing 720×1280 9:16 encoder...' });
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const blob = await exportReelToWebM(
        scenes,
        brand,
        voiceoverClips,
        bgmEnabled,
        bgmVolume,
        (p) => setProgress(p),
        controller.signal
      );

      const fileName = `imt-kharkhoda-sector6-reel-${Math.round(getTotalDuration(scenes))}s.webm`;

      if (saveToDrive) {
        setProgress({ percent: 99, status: 'Uploading rendered 9:16 Reel to Google Drive...' });
        const folderId = await ensureStudioFolder();
        const uploaded = await uploadBlobToDrive({
          name: fileName,
          mimeType: 'video/webm',
          blob,
          folderId,
        });
        setDriveSuccess(
          `Saved "${uploaded.name}" inside your "Kharkhoda Reel Studio" Google Drive folder.`
        );
      } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        a.click();
        URL.revokeObjectURL(url);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Could not export Reel video.';
      if (msg !== 'Export cancelled.') {
        setExportError(msg);
      }
    } finally {
      setExporting(false);
      abortRef.current = null;
    }
  };

  const handleCancelExport = () => {
    abortRef.current?.abort();
  };

  return (
    <section className="space-y-8">
      <div className="border-b border-zinc-200 pb-6">
        <p className="text-xs font-mono text-zinc-500">Publishing &amp; Lead-Generation Kit</p>
        <h1 className="mt-1 font-display text-3xl font-bold tracking-tight text-zinc-950 text-balance">
          Export 9:16 Video &amp; Campaign Assets
        </h1>
        <p className="mt-1.5 text-sm text-zinc-600 max-w-2xl">
          Customize your call-to-action details, render the full 720×1280 vertical Reel with music and voiceover, or download individual studio WAV clips and Instagram Reels captions.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Column: Render & Brand Settings */}
        <div className="lg:col-span-7 space-y-6">
          {/* Video Renderer Card */}
          <div className="rounded-xl bg-white border border-zinc-200 p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="font-display text-xl font-bold text-zinc-950">
                  01. Render 9:16 Vertical Reel (.webm)
                </h2>
                <p className="mt-1 text-sm text-zinc-600">
                  720×1280 HD · 30 fps · {getTotalDuration(scenes)} seconds ·{' '}
                  {generatedVoCount}/{scenes.length} AI Voiceover clips mixed ·{' '}
                  {bgmEnabled ? 'Upbeat Beat included' : 'Beat muted'}
                </p>
              </div>
              {generatedVoCount < scenes.length && (
                <button
                  type="button"
                  onClick={onGenerateAllVoiceovers}
                  disabled={isGeneratingAllVo || exporting}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-zinc-300 text-xs font-semibold text-zinc-800 hover:bg-zinc-50 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Volume2 className="h-3.5 w-3.5" />
                  {isGeneratingAllVo ? 'Synthesizing VO...' : 'Generate All 5 Voiceovers First'}
                </button>
              )}
            </div>

            {progress && (
              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-zinc-700 font-medium">{progress.status}</span>
                  <span className="font-mono tabular-nums text-zinc-900 font-semibold">
                    {progress.percent}%
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-zinc-100 overflow-hidden">
                  <div
                    className="h-full bg-amber-500 transition-[width] duration-150"
                    style={{ width: `${progress.percent}%` }}
                  />
                </div>
              </div>
            )}

            {exportError && (
              <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5">
                {exportError}
              </p>
            )}

            {driveSuccess && (
              <p className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3.5 py-2.5">
                {driveSuccess}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-1">
              {!exporting ? (
                <>
                  <button
                    type="button"
                    onClick={() => void handleStartVideoExport(false)}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-zinc-950 text-white text-sm font-semibold hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Film className="h-4 w-4 text-amber-400" />
                    Render &amp; Download Reel Video
                  </button>

                  {isDriveConnected ? (
                    <button
                      type="button"
                      onClick={() => void handleStartVideoExport(true)}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-amber-500 text-zinc-950 text-sm font-semibold hover:bg-amber-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Save Video to Google Drive
                    </button>
                  ) : (
                    onOpenDriveTab && (
                      <button
                        type="button"
                        onClick={onOpenDriveTab}
                        className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-zinc-300 text-zinc-800 text-sm font-medium hover:bg-zinc-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Connect Google Drive
                      </button>
                    )
                  )}
                </>
              ) : (
                <button
                  type="button"
                  onClick={handleCancelExport}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-red-600 text-white text-sm font-semibold hover:bg-red-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                  Cancel Render
                </button>
              )}

              <button
                type="button"
                onClick={handleDownloadShotlist}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-zinc-300 text-zinc-800 text-sm font-medium hover:bg-zinc-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FileText className="h-4 w-4" />
                Download Production Sheet (.txt)
              </button>
            </div>
          </div>

          {/* Brand & Lead Gen Configuration */}
          <div className="rounded-xl bg-white border border-zinc-200 p-6 space-y-5">
            <h2 className="font-display text-xl font-bold text-zinc-950">
              02. Presenter &amp; CTA Branding
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="space-y-1.5">
                <span className="text-xs font-medium text-zinc-700">Brand / Advisory Name</span>
                <input
                  type="text"
                  value={brand.brandName}
                  onChange={(e) => onUpdateBrand({ brandName: e.target.value })}
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm text-zinc-950 focus:outline-none focus:border-zinc-900"
                />
              </label>

              <label className="space-y-1.5">
                <span className="text-xs font-medium text-zinc-700">Contact Phone Number</span>
                <input
                  type="text"
                  value={brand.phoneNumber}
                  onChange={(e) => onUpdateBrand({ phoneNumber: e.target.value })}
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm font-mono tabular-nums text-zinc-950 focus:outline-none focus:border-zinc-900"
                />
              </label>

              <label className="space-y-1.5">
                <span className="text-xs font-medium text-zinc-700">DM Keyword</span>
                <input
                  type="text"
                  value={brand.dmKeyword}
                  onChange={(e) => onUpdateBrand({ dmKeyword: e.target.value })}
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm font-mono text-zinc-950 focus:outline-none focus:border-zinc-900"
                />
              </label>

              <label className="space-y-1.5">
                <span className="text-xs font-medium text-zinc-700">Urgency Banner Text</span>
                <input
                  type="text"
                  value={brand.urgencyLabel}
                  onChange={(e) => onUpdateBrand({ urgencyLabel: e.target.value })}
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm text-zinc-950 focus:outline-none focus:border-zinc-900"
                />
              </label>

              <label className="space-y-1.5 sm:col-span-2">
                <span className="text-xs font-medium text-zinc-700">Plot Offer / Sizes Line</span>
                <input
                  type="text"
                  value={brand.plotSizes}
                  onChange={(e) => onUpdateBrand({ plotSizes: e.target.value })}
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm text-zinc-950 focus:outline-none focus:border-zinc-900"
                />
              </label>
            </div>
          </div>

          {/* Individual Scene WAV Downloads */}
          <div className="rounded-xl bg-white border border-zinc-200 p-6 space-y-4">
            <div className="flex items-center justify-between gap-4">
              <h2 className="font-display text-xl font-bold text-zinc-950">
                03. Studio Voiceover Clips (.wav)
              </h2>
              <span className="text-xs font-mono text-zinc-500 tabular-nums">
                {generatedVoCount} of {scenes.length} ready
              </span>
            </div>

            <div className="divide-y divide-zinc-100">
              {scenes.map((scene) => {
                const ready = Boolean(voiceoverClips[scene.id]);
                return (
                  <div
                    key={scene.id}
                    className="py-3 flex items-center justify-between gap-4"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-zinc-900 truncate">
                        {scene.indexLabel}. {scene.title}
                      </p>
                      <p className="text-xs font-mono text-zinc-500 tabular-nums">
                        {formatTimecode(scene.startTime)} – {formatTimecode(scene.endTime)} ·{' '}
                        {ready ? 'WAV ready (24kHz)' : 'Not generated yet'}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={!ready}
                      onClick={() => handleDownloadSceneWav(scene)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-200 text-xs font-medium text-zinc-800 hover:bg-zinc-50 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download WAV
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right Column: Instagram Caption, Hashtags & DM Auto-Reply */}
        <div className="lg:col-span-5 space-y-6">
          <div className="rounded-xl bg-white border border-zinc-200 p-6 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-display text-lg font-bold text-zinc-950">
                Instagram Reels / Shorts Caption
              </h2>
              <button
                type="button"
                onClick={() => handleCopy('caption', socialCaption)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-200 text-xs font-medium text-zinc-800 hover:bg-zinc-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {copiedKey === 'caption' ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copy Caption
                  </>
                )}
              </button>
            </div>
            <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-zinc-700 bg-zinc-50 border border-zinc-200/70 rounded-lg p-4">
              {socialCaption}
            </pre>
          </div>

          <div className="rounded-xl bg-white border border-zinc-200 p-6 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-display text-lg font-bold text-zinc-950">
                &ldquo;{brand.dmKeyword}&rdquo; DM Auto-Reply Template
              </h2>
              <button
                type="button"
                onClick={() => handleCopy('dm', dmAutoReply)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-200 text-xs font-medium text-zinc-800 hover:bg-zinc-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {copiedKey === 'dm' ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copy Reply
                  </>
                )}
              </button>
            </div>
            <p className="text-xs leading-relaxed text-zinc-700 bg-zinc-50 border border-zinc-200/70 rounded-lg p-4">
              {dmAutoReply}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
};
