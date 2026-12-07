import React, { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Search,
  RefreshCw,
  Upload,
  Trash2,
  ExternalLink,
  Image as ImageIcon,
  FileText,
  FolderOpen,
  Film,
  LogOut,
  Download,
} from 'lucide-react';
import {
  BrandSettings,
  ReelScene,
  buildProductionSheet,
  getTotalDuration,
} from '../data/reelScript';
import {
  DriveFileItem,
  DriveFilterMode,
  deleteDriveFile,
  downloadDriveFileBlob,
  ensureStudioFolder,
  formatDriveBytes,
  listDriveFiles,
  uploadBlobToDrive,
} from '../services/googleDrive';
import { GoogleSignInButton } from './GoogleSignInButton';
import { exportReelToWebM, type ExportProgress } from '../utils/reelExporter';

interface DriveStudioViewProps {
  user: User | null;
  needsAuth: boolean;
  isLoggingIn: boolean;
  authError: string | null;
  onLogin: () => Promise<void>;
  onLogout: () => Promise<void>;
  scenes: ReelScene[];
  brand: BrandSettings;
  voiceoverClips: Record<string, string>;
  bgmEnabled: boolean;
  bgmVolume: number;
  onApplyDriveImageToScene: (sceneId: string, objectUrl: string, fileName: string) => void;
  onLoadProjectFromDrive: (scenes: ReelScene[], brand: BrandSettings) => void;
}

export const DriveStudioView: React.FC<DriveStudioViewProps> = ({
  user,
  needsAuth,
  isLoggingIn,
  authError,
  onLogin,
  onLogout,
  scenes,
  brand,
  voiceoverClips,
  bgmEnabled,
  bgmVolume,
  onApplyDriveImageToScene,
  onLoadProjectFromDrive,
}) => {
  const [files, setFiles] = useState<DriveFileItem[]>([]);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState<DriveFilterMode>('all');
  const [studioFolderId, setStudioFolderId] = useState<string | undefined>(undefined);
  const [selectedSceneId, setSelectedSceneId] = useState<string>(scenes[0]?.id ?? '');
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [renderProgress, setRenderProgress] = useState<ExportProgress | null>(null);

  // Mandatory explicit confirmation modal state for destructive operations
  const [pendingDeleteFile, setPendingDeleteFile] = useState<DriveFileItem | null>(null);
  const [pendingOverwriteProject, setPendingOverwriteProject] = useState<{
    fileName: string;
    scenes: ReelScene[];
    brand: BrandSettings;
  } | null>(null);

  const loadFiles = useCallback(
    async (
      nextSearch = searchQuery,
      nextFilter = filterMode,
      folderIdOverride = studioFolderId
    ) => {
      if (needsAuth || !user) return;
      setLoadingFiles(true);
      try {
        let resolvedFolderId = folderIdOverride;
        if (nextFilter === 'studio' && !resolvedFolderId) {
          resolvedFolderId = await ensureStudioFolder();
          setStudioFolderId(resolvedFolderId);
        }
        const result = await listDriveFiles(nextSearch, nextFilter, resolvedFolderId);
        setFiles(result);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Failed to load Google Drive files.';
        setStatusMessage({ type: 'error', text: msg });
      } finally {
        setLoadingFiles(false);
      }
    },
    [needsAuth, user, searchQuery, filterMode, studioFolderId]
  );

  useEffect(() => {
    if (!needsAuth && user) {
      void loadFiles();
    }
  }, [needsAuth, user, filterMode]);

  const handleSaveScriptToDrive = async () => {
    setBusyAction('script');
    setStatusMessage(null);
    try {
      const folderId = studioFolderId ?? (await ensureStudioFolder());
      setStudioFolderId(folderId);
      const sheet = buildProductionSheet(scenes, brand);
      const stamp = new Date().toISOString().slice(0, 10);
      const uploaded = await uploadBlobToDrive({
        name: `Kharkhoda-Reel-Script-${stamp}.txt`,
        mimeType: 'text/plain',
        blob: new Blob([sheet], { type: 'text/plain;charset=utf-8' }),
        folderId,
      });
      setStatusMessage({
        type: 'success',
        text: `Saved "${uploaded.name}" to your Google Drive folder "Kharkhoda Reel Studio".`,
      });
      await loadFiles(searchQuery, filterMode, folderId);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to save script to Drive.';
      setStatusMessage({ type: 'error', text: msg });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveProjectBackup = async () => {
    setBusyAction('project');
    setStatusMessage(null);
    try {
      const folderId = studioFolderId ?? (await ensureStudioFolder());
      setStudioFolderId(folderId);
      const payload = JSON.stringify({ scenes, brand }, null, 2);
      const stamp = new Date().toISOString().slice(0, 10);
      const uploaded = await uploadBlobToDrive({
        name: `Kharkhoda-Studio-Project-${stamp}.json`,
        mimeType: 'application/json',
        blob: new Blob([payload], { type: 'application/json' }),
        folderId,
      });
      setStatusMessage({
        type: 'success',
        text: `Project backup "${uploaded.name}" saved to Google Drive.`,
      });
      await loadFiles(searchQuery, filterMode, folderId);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to save project backup.';
      setStatusMessage({ type: 'error', text: msg });
    } finally {
      setBusyAction(null);
    }
  };

  const handleUploadVoiceoversToDrive = async () => {
    const voicedScenes = scenes.filter((s) => Boolean(voiceoverClips[s.id]));
    if (voicedScenes.length === 0) {
      setStatusMessage({
        type: 'error',
        text: 'Generate voiceovers in Reel Player first before uploading WAV files to Drive.',
      });
      return;
    }

    setBusyAction('voiceovers');
    setStatusMessage(null);
    try {
      const folderId = studioFolderId ?? (await ensureStudioFolder());
      setStudioFolderId(folderId);
      for (const scene of voicedScenes) {
        const base64 = voiceoverClips[scene.id];
        const binary = atob(base64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) {
          bytes[i] = binary.charCodeAt(i);
        }
        await uploadBlobToDrive({
          name: `Kharkhoda-Scene-${scene.indexLabel}-${scene.title.replace(/\s+/g, '-')}.wav`,
          mimeType: 'audio/wav',
          blob: new Blob([bytes], { type: 'audio/wav' }),
          folderId,
        });
      }
      setStatusMessage({
        type: 'success',
        text: `Uploaded ${voicedScenes.length} studio WAV voiceover file(s) to "Kharkhoda Reel Studio" on Google Drive.`,
      });
      await loadFiles(searchQuery, filterMode, folderId);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to upload voiceover clips.';
      setStatusMessage({ type: 'error', text: msg });
    } finally {
      setBusyAction(null);
    }
  };

  const handleRenderAndUploadReel = async () => {
    setBusyAction('render-upload');
    setStatusMessage(null);
    setRenderProgress({ percent: 0, status: 'Preparing 9:16 Reel renderer...' });
    try {
      const folderId = studioFolderId ?? (await ensureStudioFolder());
      setStudioFolderId(folderId);
      const videoBlob = await exportReelToWebM(
        scenes,
        brand,
        voiceoverClips,
        bgmEnabled,
        bgmVolume,
        (p) => setRenderProgress(p)
      );
      setRenderProgress({ percent: 99, status: 'Uploading rendered 9:16 Reel to Google Drive...' });
      const stamp = new Date().toISOString().slice(0, 10);
      const uploaded = await uploadBlobToDrive({
        name: `IMT-Kharkhoda-Sector6-Reel-${Math.round(getTotalDuration(scenes))}s-${stamp}.webm`,
        mimeType: 'video/webm',
        blob: videoBlob,
        folderId,
      });
      setStatusMessage({
        type: 'success',
        text: `Rendered video "${uploaded.name}" uploaded to Google Drive folder "Kharkhoda Reel Studio".`,
      });
      await loadFiles(searchQuery, filterMode, folderId);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to render and upload Reel video.';
      setStatusMessage({ type: 'error', text: msg });
    } finally {
      setBusyAction(null);
      setRenderProgress(null);
    }
  };

  const handleUseImageForScene = async (file: DriveFileItem) => {
    setBusyAction(`import-${file.id}`);
    setStatusMessage(null);
    try {
      const blob = await downloadDriveFileBlob(file.id);
      const objectUrl = URL.createObjectURL(blob);
      const targetId = selectedSceneId || scenes[0].id;
      const targetScene = scenes.find((s) => s.id === targetId);
      onApplyDriveImageToScene(targetId, objectUrl, file.name);
      setStatusMessage({
        type: 'success',
        text: `Applied "${file.name}" to ${targetScene?.indexLabel}. ${targetScene?.title}. Switch to Reel Player to preview.`,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Could not import image from Google Drive.';
      setStatusMessage({ type: 'error', text: msg });
    } finally {
      setBusyAction(null);
    }
  };

  const handleInspectProjectFile = async (file: DriveFileItem) => {
    setBusyAction(`load-${file.id}`);
    setStatusMessage(null);
    try {
      const blob = await downloadDriveFileBlob(file.id);
      const text = await blob.text();
      const parsed = JSON.parse(text) as { scenes?: ReelScene[]; brand?: BrandSettings };
      if (!Array.isArray(parsed.scenes) || !parsed.brand) {
        throw new Error('This JSON file is not a valid Kharkhoda Reel Studio backup.');
      }
      setPendingOverwriteProject({
        fileName: file.name,
        scenes: parsed.scenes,
        brand: parsed.brand,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Could not read project JSON from Drive.';
      setStatusMessage({ type: 'error', text: msg });
    } finally {
      setBusyAction(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!pendingDeleteFile) return;
    const target = pendingDeleteFile;
    setPendingDeleteFile(null);
    setBusyAction(`delete-${target.id}`);
    setStatusMessage(null);
    try {
      await deleteDriveFile(target.id);
      setFiles((prev) => prev.filter((f) => f.id !== target.id));
      setStatusMessage({
        type: 'success',
        text: `Deleted "${target.name}" from Google Drive.`,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to delete file from Drive.';
      setStatusMessage({ type: 'error', text: msg });
    } finally {
      setBusyAction(null);
    }
  };

  if (needsAuth || !user) {
    return (
      <section className="space-y-8">
        <div className="border-b border-zinc-200 pb-6">
          <p className="text-xs font-mono text-zinc-500">Cloud Media &amp; Campaign Storage</p>
          <h1 className="mt-1 font-display text-3xl font-bold tracking-tight text-zinc-950 text-balance">
            Connect Google Drive to Kharkhoda Studio
          </h1>
          <p className="mt-1.5 text-sm text-zinc-600 max-w-2xl">
            Sign in with Google to import real Sector 6 and IMT Kharkhoda site photos directly into any Reel beat, back up your Hinglish script and studio WAV voiceovers, and save rendered 9:16 videos to Drive.
          </p>
        </div>

        <div className="max-w-xl rounded-2xl bg-white border border-zinc-200 p-8 space-y-6">
          <div className="space-y-2">
            <h2 className="font-display text-xl font-bold text-zinc-950">
              Google Drive Workspace Access
            </h2>
            <p className="text-sm text-zinc-600 leading-relaxed">
              Your Google account stays connected in memory for this session. Nothing is uploaded or deleted without your explicit action.
            </p>
          </div>

          <ul className="space-y-2.5 text-sm text-zinc-700 border-y border-zinc-100 py-5">
            <li>01. Import real site photos from Drive straight onto any Reel scene</li>
            <li>02. Render &amp; upload your finished 9:16 Reel video (.webm) to Drive</li>
            <li>03. Save studio WAV voiceovers, scripts, and JSON project backups</li>
          </ul>

          {authError && (
            <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5">
              {authError}
            </p>
          )}

          <div>
            <GoogleSignInButton
              onClick={onLogin}
              disabled={isLoggingIn}
              label={isLoggingIn ? 'Signing in...' : 'Sign in with Google'}
            />
          </div>
        </div>
      </section>
    );
  }

  const voicedCount = scenes.filter((s) => Boolean(voiceoverClips[s.id])).length;

  return (
    <section className="space-y-6">
      {/* Header Strip */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-zinc-200 pb-6">
        <div>
          <p className="text-xs font-mono text-zinc-500">
            Connected Google Drive · {user.email || user.displayName}
          </p>
          <h1 className="mt-1 font-display text-3xl font-bold tracking-tight text-zinc-950">
            Google Drive Assets &amp; Cloud Exports
          </h1>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => void loadFiles()}
            disabled={loadingFiles}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-zinc-300 bg-white text-xs font-medium text-zinc-800 hover:bg-zinc-50 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingFiles ? 'animate-spin' : ''}`} />
            Refresh Drive
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-zinc-300 bg-white text-xs font-medium text-zinc-700 hover:bg-zinc-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </div>

      {statusMessage && (
        <div
          className={`rounded-lg px-4 py-3 text-xs font-medium flex items-center justify-between gap-4 border ${
            statusMessage.type === 'error'
              ? 'bg-red-50 text-red-800 border-red-200'
              : 'bg-zinc-900 text-white border-zinc-800'
          }`}
        >
          <span>{statusMessage.text}</span>
          <button
            type="button"
            onClick={() => setStatusMessage(null)}
            className="underline opacity-80 hover:opacity-100 cursor-pointer shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Quick Cloud Save Actions Bar */}
      <div className="rounded-2xl bg-white border border-zinc-200 p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-lg font-bold text-zinc-950">
              Save Studio Deliverables to Google Drive
            </h2>
            <p className="text-xs text-zinc-500">
              Saves cleanly inside your &ldquo;Kharkhoda Reel Studio&rdquo; Drive folder.
            </p>
          </div>
          <span className="text-xs font-mono text-zinc-500 tabular-nums">
            {voicedCount}/{scenes.length} WAV clips ready
          </span>
        </div>

        {renderProgress && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-zinc-700 font-medium">{renderProgress.status}</span>
              <span className="font-mono tabular-nums font-semibold">
                {renderProgress.percent}%
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-zinc-100 overflow-hidden">
              <div
                className="h-full bg-amber-500 transition-[width] duration-150"
                style={{ width: `${renderProgress.percent}%` }}
              />
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleRenderAndUploadReel}
            disabled={busyAction !== null}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-zinc-950 text-white text-xs font-semibold hover:bg-zinc-800 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Film className="h-3.5 w-3.5 text-amber-400" />
            {busyAction === 'render-upload'
              ? 'Rendering & Uploading...'
              : 'Render & Upload 9:16 Reel (.webm)'}
          </button>

          <button
            type="button"
            onClick={handleUploadVoiceoversToDrive}
            disabled={busyAction !== null || voicedCount === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg border border-zinc-300 bg-white text-zinc-800 text-xs font-medium hover:bg-zinc-50 disabled:opacity-45 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="h-3.5 w-3.5" />
            {busyAction === 'voiceovers'
              ? 'Uploading WAVs...'
              : `Upload WAV Voiceovers (${voicedCount})`}
          </button>

          <button
            type="button"
            onClick={handleSaveScriptToDrive}
            disabled={busyAction !== null}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg border border-zinc-300 bg-white text-zinc-800 text-xs font-medium hover:bg-zinc-50 disabled:opacity-45 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileText className="h-3.5 w-3.5" />
            {busyAction === 'script' ? 'Saving Script...' : 'Save Script (.txt)'}
          </button>

          <button
            type="button"
            onClick={handleSaveProjectBackup}
            disabled={busyAction !== null}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg border border-zinc-300 bg-white text-zinc-800 text-xs font-medium hover:bg-zinc-50 disabled:opacity-45 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FolderOpen className="h-3.5 w-3.5" />
            {busyAction === 'project' ? 'Saving Backup...' : 'Save Project Backup (.json)'}
          </button>
        </div>
      </div>

      {/* Drive File Browser & Site Photo Importer */}
      <div className="rounded-2xl bg-white border border-zinc-200 overflow-hidden">
        <div className="p-5 border-b border-zinc-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center p-1 bg-zinc-100 rounded-lg">
              {(
                [
                  { id: 'all', label: 'Recent Files' },
                  { id: 'images', label: 'Site Photos' },
                  { id: 'studio', label: 'Studio Folder' },
                  { id: 'projects', label: 'Scripts & JSON' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterMode(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    filterMode === tab.id
                      ? 'bg-white text-zinc-950 shadow-xs'
                      : 'text-zinc-600 hover:text-zinc-950'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <label className="flex items-center gap-2 text-xs text-zinc-600 ml-1">
              <span className="whitespace-nowrap">Import photo into:</span>
              <select
                value={selectedSceneId}
                onChange={(e) => setSelectedSceneId(e.target.value)}
                className="rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-900 focus:outline-none focus:border-zinc-900"
              >
                {scenes.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.indexLabel}. {s.title}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void loadFiles(searchQuery, filterMode);
            }}
            className="flex items-center gap-2"
          >
            <div className="relative flex-1 sm:w-64">
              <Search className="h-3.5 w-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search Google Drive files..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full rounded-lg border border-zinc-300 pl-8 pr-3 py-1.5 text-xs text-zinc-900 focus:outline-none focus:border-zinc-900"
              />
            </div>
            <button
              type="submit"
              className="px-3.5 py-1.5 rounded-lg bg-zinc-900 text-white text-xs font-medium hover:bg-zinc-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Search
            </button>
          </form>
        </div>

        {/* File Rows */}
        {loadingFiles ? (
          <div className="p-12 text-center text-sm text-zinc-500">
            Loading files from Google Drive...
          </div>
        ) : files.length === 0 ? (
          <div className="p-12 text-center space-y-1.5">
            <p className="text-sm font-semibold text-zinc-800">No matching files found</p>
            <p className="text-xs text-zinc-500">
              Try switching filters or save your current Reel script or video to create the Kharkhoda Reel Studio folder.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-zinc-100">
            {files.map((file) => {
              const isImage = file.mimeType.startsWith('image/');
              const isJson =
                file.mimeType === 'application/json' || file.name.endsWith('.json');
              const modifiedDate = file.modifiedTime
                ? new Date(file.modifiedTime).toLocaleDateString('en-IN', {
                    day: '2-digit',
                    month: 'short',
                    year: 'numeric',
                  })
                : '';

              return (
                <div
                  key={file.id}
                  className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-zinc-50/70 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="h-9 w-9 rounded-lg bg-zinc-100 border border-zinc-200 flex items-center justify-center text-zinc-600 shrink-0 overflow-hidden">
                      {isImage && file.thumbnailLink ? (
                        <img
                          src={file.thumbnailLink}
                          alt={file.name}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                      ) : isImage ? (
                        <ImageIcon className="h-4 w-4" />
                      ) : (
                        <FileText className="h-4 w-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-zinc-950 truncate">
                        {file.name}
                      </p>
                      <div className="flex items-center gap-2 text-xs text-zinc-500 font-mono tabular-nums">
                        <span>{formatDriveBytes(file.size)}</span>
                        {modifiedDate && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{modifiedDate}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {isImage && (
                      <button
                        type="button"
                        onClick={() => void handleUseImageForScene(file)}
                        disabled={busyAction !== null}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 text-zinc-950 text-xs font-semibold hover:bg-amber-400 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <ImageIcon className="h-3.5 w-3.5" />
                        {busyAction === `import-${file.id}`
                          ? 'Applying...'
                          : 'Use in Beat'}
                      </button>
                    )}

                    {isJson && (
                      <button
                        type="button"
                        onClick={() => void handleInspectProjectFile(file)}
                        disabled={busyAction !== null}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-300 bg-white text-zinc-800 text-xs font-medium hover:bg-zinc-50 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Load Project
                      </button>
                    )}

                    {file.webViewLink && (
                      <a
                        href={file.webViewLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-zinc-200 text-xs font-medium text-zinc-700 hover:bg-zinc-100 whitespace-nowrap shrink-0"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        Open
                      </a>
                    )}

                    <button
                      type="button"
                      onClick={() => setPendingDeleteFile(file)}
                      disabled={busyAction !== null}
                      aria-label={`Delete ${file.name} from Google Drive`}
                      className="p-1.5 rounded-lg border border-zinc-200 text-zinc-500 hover:text-red-600 hover:border-red-200 hover:bg-red-50 transition-colors cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Mandatory Explicit Confirmation Modal for Deleting a Google Drive File */}
      {pendingDeleteFile && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-drive-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
        >
          <div className="w-full max-w-md rounded-2xl bg-white border border-zinc-200 p-6 shadow-2xl space-y-4">
            <h3 id="delete-drive-title" className="font-display text-lg font-bold text-zinc-950">
              Delete file from Google Drive?
            </h3>
            <p className="text-sm text-zinc-600 leading-relaxed">
              This will permanently remove{' '}
              <span className="font-semibold text-zinc-950">
                &ldquo;{pendingDeleteFile.name}&rdquo;
              </span>{' '}
              from your Google Drive. This action cannot be undone.
            </p>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setPendingDeleteFile(null)}
                className="px-4 py-2 rounded-lg border border-zinc-300 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDelete()}
                className="px-4 py-2 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700 cursor-pointer"
              >
                Delete Permanently
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Modal Before Replacing Active Studio Script with a Drive Backup */}
      {pendingOverwriteProject && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="load-project-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
        >
          <div className="w-full max-w-md rounded-2xl bg-white border border-zinc-200 p-6 shadow-2xl space-y-4">
            <h3 id="load-project-title" className="font-display text-lg font-bold text-zinc-950">
              Load studio project from Google Drive?
            </h3>
            <p className="text-sm text-zinc-600 leading-relaxed">
              Loading{' '}
              <span className="font-semibold text-zinc-950">
                &ldquo;{pendingOverwriteProject.fileName}&rdquo;
              </span>{' '}
              will replace your current Reel beats and brand settings in this workspace.
            </p>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setPendingOverwriteProject(null)}
                className="px-4 py-2 rounded-lg border border-zinc-300 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onLoadProjectFromDrive(
                    pendingOverwriteProject.scenes,
                    pendingOverwriteProject.brand
                  );
                  setStatusMessage({
                    type: 'success',
                    text: `Loaded project "${pendingOverwriteProject.fileName}" into Kharkhoda Studio.`,
                  });
                  setPendingOverwriteProject(null);
                }}
                className="px-4 py-2 rounded-lg bg-zinc-950 text-white text-xs font-semibold hover:bg-zinc-800 cursor-pointer"
              >
                Load Project
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
