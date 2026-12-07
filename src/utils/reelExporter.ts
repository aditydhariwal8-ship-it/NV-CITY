import {
  BrandSettings,
  ReelScene,
  formatTimecode,
  getActiveCaptionLine,
  getTotalDuration,
} from '../data/reelScript';
import { beatEngine } from '../audio/beatEngine';

export interface ExportProgress {
  percent: number;
  status: string;
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export async function exportReelToWebM(
  scenes: ReelScene[],
  brand: BrandSettings,
  voiceoverClips: Record<string, string>,
  includeBgm: boolean,
  bgmVolume: number,
  onProgress: (progress: ExportProgress) => void,
  signal?: AbortSignal
): Promise<Blob> {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('Video recording is not supported in this browser.');
  }

  onProgress({ percent: 2, status: 'Loading high-resolution 9:16 frames...' });

  const width = 720;
  const height = 1280;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not initialize 2D canvas renderer.');

  // Preload all scene images
  const imageMap = new Map<string, HTMLImageElement | null>();
  await Promise.all(
    scenes.map(async (scene) => {
      const img = await loadImage(scene.imageUrl);
      imageMap.set(scene.id, img);
    })
  );

  // Decode any generated Gemini WAV voiceovers into AudioBuffers for clean mixing
  const { ctx: audioCtx, destination, stream: audioStream } =
    beatEngine.getMasterDestination();
  const decodedVo = new Map<string, AudioBuffer>();

  for (const scene of scenes) {
    const base64 = voiceoverClips[scene.id];
    if (!base64) continue;
    try {
      const binary = atob(base64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      const buffer = await audioCtx.decodeAudioData(bytes.buffer.slice(0));
      decodedVo.set(scene.id, buffer);
    } catch {
      // Ignore invalid buffer for single scene
    }
  }

  const videoStream = canvas.captureStream(30);
  const combinedStream = new MediaStream([
    ...videoStream.getVideoTracks(),
    ...audioStream.getAudioTracks(),
  ]);

  const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
    ? 'video/webm;codecs=vp9,opus'
    : MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus')
    ? 'video/webm;codecs=vp8,opus'
    : 'video/webm';

  const recorder = new MediaRecorder(combinedStream, {
    mimeType,
    videoBitsPerSecond: 4_500_000,
  });

  const chunks: Blob[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data.size > 0) chunks.push(ev.data);
  };

  const totalDuration = getTotalDuration(scenes);
  const activeSources: AudioBufferSourceNode[] = [];

  return new Promise<Blob>((resolve, reject) => {
    let rafId = 0;
    let finished = false;

    const cleanup = () => {
      if (rafId) cancelAnimationFrame(rafId);
      beatEngine.stop();
      beatEngine.setDucked(false);
      activeSources.forEach((src) => {
        try {
          src.stop();
        } catch {
          // already stopped
        }
      });
    };

    if (signal) {
      signal.addEventListener('abort', () => {
        if (finished) return;
        finished = true;
        cleanup();
        if (recorder.state !== 'inactive') recorder.stop();
        reject(new Error('Export cancelled.'));
      });
    }

    recorder.onerror = () => {
      if (finished) return;
      finished = true;
      cleanup();
      reject(new Error('Video encoder encountered an error.'));
    };

    recorder.onstop = () => {
      cleanup();
      if (finished) return;
      finished = true;
      onProgress({ percent: 100, status: 'Reel ready for download.' });
      resolve(new Blob(chunks, { type: mimeType }));
    };

    // Start audio
    if (includeBgm) {
      beatEngine.setVolume(bgmVolume);
      beatEngine.setDucked(decodedVo.size > 0);
      beatEngine.start();
    } else {
      beatEngine.setVolume(0);
    }

    // Schedule Gemini voiceovers at exact scene start timestamps
    const startAudioTime = audioCtx.currentTime + 0.08;
    for (const scene of scenes) {
      const buf = decodedVo.get(scene.id);
      if (!buf) continue;
      const src = audioCtx.createBufferSource();
      src.buffer = buf;
      const voGain = audioCtx.createGain();
      voGain.gain.value = 1.05;
      src.connect(voGain);
      voGain.connect(destination);
      src.start(startAudioTime + scene.startTime);
      activeSources.push(src);
    }

    recorder.start(250);
    const startPerf = performance.now();

    const renderFrame = () => {
      if (finished) return;
      const elapsedSec = (performance.now() - startPerf) / 1000;
      if (elapsedSec >= totalDuration) {
        if (recorder.state !== 'inactive') recorder.stop();
        return;
      }

      const activeScene =
        scenes.find((s) => elapsedSec >= s.startTime && elapsedSec < s.endTime) ??
        scenes[scenes.length - 1];
      const sceneElapsed = Math.max(0, elapsedSec - activeScene.startTime);
      const sceneProgress = Math.min(1, sceneElapsed / Math.max(1, activeScene.duration));

      // Clear background
      ctx.fillStyle = '#09090B';
      ctx.fillRect(0, 0, width, height);

      // Draw image with Ken Burns zoom/pan
      const img = imageMap.get(activeScene.id);
      if (img) {
        const scale =
          activeScene.kenBurns === 'in'
            ? 1.0 + sceneProgress * 0.09
            : 1.08 - sceneProgress * 0.05;
        const panX =
          activeScene.kenBurns === 'pan' ? (sceneProgress - 0.5) * 32 : 0;
        const drawW = width * scale;
        const drawH = height * scale;
        const dx = (width - drawW) / 2 + panX;
        const dy = (height - drawH) / 2;
        ctx.drawImage(img, dx, dy, drawW, drawH);
      }

      // Contrast scrim
      const grad = ctx.createLinearGradient(0, 0, 0, height);
      grad.addColorStop(0, 'rgba(0,0,0,0.68)');
      grad.addColorStop(0.35, 'rgba(0,0,0,0.22)');
      grad.addColorStop(0.7, 'rgba(0,0,0,0.45)');
      grad.addColorStop(1, 'rgba(0,0,0,0.88)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);

      // Top 5-segment progress bar
      const segGap = 10;
      const barPadding = 28;
      const segW = (width - barPadding * 2 - segGap * (scenes.length - 1)) / scenes.length;
      scenes.forEach((s, idx) => {
        const bx = barPadding + idx * (segW + segGap);
        ctx.fillStyle = 'rgba(255,255,255,0.25)';
        drawRoundedRect(ctx, bx, 26, segW, 6, 3);
        ctx.fill();

        let fill = 0;
        if (elapsedSec >= s.endTime) fill = 1;
        else if (elapsedSec > s.startTime) {
          fill = (elapsedSec - s.startTime) / s.duration;
        }
        if (fill > 0) {
          ctx.fillStyle = '#FBBF24';
          drawRoundedRect(ctx, bx, 26, segW * fill, 6, 3);
          ctx.fill();
        }
      });

      // Top metadata row
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.font = '600 22px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(brand.brandName, 32, 74);
      ctx.textAlign = 'right';
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.font = '500 20px "JetBrains Mono", monospace';
      ctx.fillText(
        `${formatTimecode(elapsedSec)} / ${formatTimecode(totalDuration)}`,
        width - 32,
        74
      );
      ctx.textAlign = 'left';

      // Scene headline block
      const topY = activeScene.overlayType === 'hook' ? 210 : 155;
      ctx.fillStyle = '#FCD34D';
      ctx.font = '600 22px "JetBrains Mono", monospace';
      ctx.fillText(activeScene.subHeadline, 36, topY);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 50px "Bricolage Grotesque", sans-serif';
      const headLines = wrapText(ctx, activeScene.headline, width - 72);
      headLines.forEach((line, idx) => {
        ctx.fillText(line, 36, topY + 62 + idx * 58);
      });

      const afterHeadlineY = topY + 62 + headLines.length * 58 + 20;

      // Scene-specific motion graphics
      if (activeScene.overlayType === 'growth-map') {
        const stats = [
          { val: '900', label: 'Acres Plant' },
          { val: '5 Lakh', label: 'Cars / Year' },
          { val: '10,000+', label: 'Active Workers' },
        ];
        const cardW = (width - 72 - 24) / 3;
        stats.forEach((st, idx) => {
          const cx = 36 + idx * (cardW + 12);
          ctx.fillStyle = 'rgba(0,0,0,0.74)';
          drawRoundedRect(ctx, cx, afterHeadlineY + 12, cardW, 120, 14);
          ctx.fill();
          ctx.strokeStyle = 'rgba(255,255,255,0.18)';
          ctx.lineWidth = 1.5;
          ctx.stroke();

          ctx.textAlign = 'center';
          ctx.fillStyle = '#FBBF24';
          ctx.font = '700 34px "JetBrains Mono", monospace';
          ctx.fillText(st.val, cx + cardW / 2, afterHeadlineY + 68);
          ctx.fillStyle = '#FFFFFF';
          ctx.font = '500 20px "Plus Jakarta Sans", sans-serif';
          ctx.fillText(st.label, cx + cardW / 2, afterHeadlineY + 104);
        });
        ctx.textAlign = 'left';
      } else if (activeScene.overlayType === 'connectivity-map') {
        ctx.fillStyle = 'rgba(0,0,0,0.72)';
        drawRoundedRect(ctx, 36, afterHeadlineY + 12, width - 72, 130, 16);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.2)';
        ctx.stroke();
        ctx.fillStyle = '#FBBF24';
        ctx.font = '700 26px "Plus Jakarta Sans", sans-serif';
        ctx.fillText('DDJAY Government-Approved Plots', 62, afterHeadlineY + 66);
        ctx.fillStyle = 'rgba(255,255,255,0.9)';
        ctx.font = '500 22px "JetBrains Mono", monospace';
        ctx.fillText('Sector 6  →  KMP Expwy & NH-334B  →  Delhi / Gurgaon', 62, afterHeadlineY + 112);
      } else if (activeScene.overlayType === 'radius-infra') {
        const items = [
          'Intl. Schools & Colleges (2 km)',
          'Multi-Specialty Hospitals (2.5 km)',
          'Tehsil & Civic Office (3 km)',
          'Parks & Gated Security (Inside)',
        ];
        const colW = (width - 72 - 16) / 2;
        items.forEach((item, idx) => {
          const col = idx % 2;
          const row = Math.floor(idx / 2);
          const bx = 36 + col * (colW + 16);
          const by = afterHeadlineY + 12 + row * 94;
          ctx.fillStyle = 'rgba(0,0,0,0.72)';
          drawRoundedRect(ctx, bx, by, colW, 78, 12);
          ctx.fill();
          ctx.strokeStyle = 'rgba(255,255,255,0.16)';
          ctx.stroke();
          ctx.fillStyle = '#FFFFFF';
          ctx.font = '600 20px "Plus Jakarta Sans", sans-serif';
          ctx.fillText(item, bx + 18, by + 47);
        });
      } else if (activeScene.overlayType === 'cta') {
        // Urgency badge
        ctx.fillStyle = '#FBBF24';
        drawRoundedRect(ctx, 36, afterHeadlineY + 8, 300, 48, 8);
        ctx.fill();
        ctx.fillStyle = '#09090B';
        ctx.font = '800 22px "Bricolage Grotesque", sans-serif';
        ctx.fillText(brand.urgencyLabel, 54, afterHeadlineY + 40);

        // Contact card
        ctx.fillStyle = 'rgba(0,0,0,0.82)';
        drawRoundedRect(ctx, 36, afterHeadlineY + 76, width - 72, 168, 18);
        ctx.fill();
        ctx.strokeStyle = 'rgba(251,191,36,0.6)';
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.fillStyle = 'rgba(255,255,255,0.75)';
        ctx.font = '500 22px "Plus Jakarta Sans", sans-serif';
        ctx.fillText('Call for Site Visit & Plot Details', 64, afterHeadlineY + 122);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '700 38px "JetBrains Mono", monospace';
        ctx.fillText(brand.phoneNumber, 64, afterHeadlineY + 172);
        ctx.fillStyle = '#FCD34D';
        ctx.font = '600 24px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(`DM "${brand.dmKeyword}"  ·  ${brand.plotSizes}`, 64, afterHeadlineY + 216);
      }

      // Bottom Word-Synced Kinetic Hinglish Captions
      if (brand.showCaptions) {
        const cap = getActiveCaptionLine(activeScene.voiceover, sceneProgress);
        if (cap.words.length > 0) {
          ctx.font = '700 30px "Plus Jakarta Sans", sans-serif';
          const spaceW = ctx.measureText(' ').width;
          const maxLineW = width - 112;

          // Build wrapped word rows preserving original word index for active highlight
          const rows: Array<Array<{ word: string; idx: number; w: number }>> = [];
          let currentRow: Array<{ word: string; idx: number; w: number }> = [];
          let currentRowW = 0;

          cap.words.forEach((word, idx) => {
            const w = ctx.measureText(word).width;
            const nextW = currentRow.length === 0 ? w : currentRowW + spaceW + w;
            if (nextW > maxLineW && currentRow.length > 0) {
              rows.push(currentRow);
              currentRow = [{ word, idx, w }];
              currentRowW = w;
            } else {
              currentRow.push({ word, idx, w });
              currentRowW = nextW;
            }
          });
          if (currentRow.length > 0) rows.push(currentRow);

          const boxH = rows.length * 42 + 40;
          const boxY = height - boxH - 86;

          ctx.fillStyle = 'rgba(0,0,0,0.84)';
          drawRoundedRect(ctx, 36, boxY, width - 72, boxH, 16);
          ctx.fill();
          ctx.strokeStyle = 'rgba(255,255,255,0.14)';
          ctx.lineWidth = 1.5;
          ctx.stroke();

          ctx.textAlign = 'left';
          rows.forEach((row, rIdx) => {
            const rowTotalW =
              row.reduce((sum, item) => sum + item.w, 0) +
              Math.max(0, row.length - 1) * spaceW;
            let cursorX = (width - rowTotalW) / 2;
            const baselineY = boxY + 46 + rIdx * 42;
            row.forEach((item) => {
              ctx.fillStyle =
                item.idx === cap.activeWordIndex
                  ? '#FCD34D'
                  : item.idx < cap.activeWordIndex
                  ? '#FFFFFF'
                  : 'rgba(255,255,255,0.72)';
              ctx.fillText(item.word, cursorX, baselineY);
              cursorX += item.w + spaceW;
            });
          });
        }
      }

      // Bottom location stamp
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.font = '500 20px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('Sector 6 · IMT Kharkhoda', 36, height - 36);

      const pct = Math.min(99, Math.round((elapsedSec / totalDuration) * 100));
      onProgress({
        percent: pct,
        status: `Rendering ${activeScene.indexLabel}. ${activeScene.title} (${formatTimecode(elapsedSec)} / ${formatTimecode(totalDuration)})`,
      });

      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);
  });
}
