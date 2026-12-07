import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const ttsAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const ALLOWED_VOICES = new Set(['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr']);

function getWavDurationSeconds(wavBuffer: Buffer): number {
  if (wavBuffer.length <= 44) return 0;
  const byteRate = wavBuffer.readUInt32LE(28);
  const safeByteRate = byteRate > 0 ? byteRate : 48000;
  const dataMarker = Buffer.from('data', 'ascii');
  const dataOffset = wavBuffer.indexOf(dataMarker);
  if (dataOffset !== -1 && dataOffset + 8 <= wavBuffer.length) {
    const dataSize = wavBuffer.readUInt32LE(dataOffset + 4);
    if (dataSize > 0 && dataSize <= wavBuffer.length) {
      return Number((dataSize / safeByteRate).toFixed(3));
    }
  }
  return Number(((wavBuffer.length - 44) / safeByteRate).toFixed(3));
}

async function synthesizeBeatSpeech(
  text: string,
  voiceName: string,
  stylePrompt: string
): Promise<{ audioBase64: string; durationSec: number; modelUsed: string }> {
  const modelsToTry = ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts'];
  let lastError: unknown = null;

  for (const model of modelsToTry) {
    try {
      const response = await ttsAi.models.generateContent({
        model,
        contents: [
          {
            role: 'user',
            parts: [
              {
                text,
                speechMetadata: {
                  style: stylePrompt,
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName },
            },
          },
        },
      });

      const base64Audio =
        response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;

      if (base64Audio) {
        const wavBuffer = Buffer.from(base64Audio, 'base64');
        const durationSec = getWavDurationSeconds(wavBuffer);
        return {
          audioBase64: base64Audio,
          durationSec,
          modelUsed: model,
        };
      }
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('No audio was returned by the speech model.');
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/tts', async (req, res) => {
    try {
      const { text, voiceName, style } = req.body ?? {};
      if (typeof text !== 'string' || text.trim().length === 0) {
        res.status(400).json({ error: 'Voiceover text is required.' });
        return;
      }
      if (text.length > 2000) {
        res.status(400).json({ error: 'Voiceover text must be under 2,000 characters.' });
        return;
      }

      const selectedVoice =
        typeof voiceName === 'string' && ALLOWED_VOICES.has(voiceName)
          ? voiceName
          : 'Puck';

      const stylePrompt =
        typeof style === 'string' && style.trim().length > 0
          ? style.trim().slice(0, 320)
          : 'Charismatic North Indian real estate video presenter speaking natural conversational Hindi-English (Hinglish) at a crisp, confident, energetic normal-to-fast Instagram Reel pace with studio broadcast clarity and accurate Indian pronunciation of Kharkhoda, Deen Dayal Jan Awas Yojana, KMP Expressway, NH-334B, IMT Kharkhoda, and Maruti Suzuki';

      const result = await synthesizeBeatSpeech(
        text.trim(),
        selectedVoice,
        stylePrompt
      );

      res.json({
        audioBase64: result.audioBase64,
        durationSec: result.durationSec,
        mimeType: 'audio/wav',
        voiceName: selectedVoice,
        modelUsed: result.modelUsed,
      });
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Failed to generate voiceover audio.';
      console.error('TTS error:', message);
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/rewrite-scene', async (req, res) => {
    try {
      const { sceneTitle, currentVoiceover, visualNotes, tone } = req.body ?? {};
      if (typeof currentVoiceover !== 'string' || currentVoiceover.trim().length === 0) {
        res.status(400).json({ error: 'Current voiceover script is required.' });
        return;
      }

      const selectedTone =
        typeof tone === 'string' && tone.trim().length > 0
          ? tone.trim().slice(0, 120)
          : 'High-energy conversational Hinglish hook';

      const prompt = [
        `Rewrite this Instagram Reel / YouTube Shorts voiceover segment for IMT Kharkhoda & Sector 6 (DDJAY Plots near the 900-acre Maruti Suzuki Plant).`,
        `Segment: ${typeof sceneTitle === 'string' ? sceneTitle : 'Scene'}`,
        `Visual direction: ${typeof visualNotes === 'string' ? visualNotes : ''}`,
        `Desired tone: ${selectedTone}`,
        `Original voiceover: "${currentVoiceover.trim()}"`,
        `Keep the exact factual anchors (Sector 6 Kharkhoda DDJAY residential plots, KMP Expressway & NH-334B Delhi Highway, 2-3 km radius International Schools/Colleges/Hospitals/Tehsil Office, operational 900-acre Maruti Suzuki mega plant at IMT Kharkhoda manufacturing 5 lakh cars/year with 10,000+ active workers, gated security & site visit call) wherever relevant to this segment, keep natural Romanized Hinglish, and match the original normal-to-fast spoken length.`,
      ].join('\n');

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction:
            'You are a top Indian real estate short-form video scriptwriter specializing in crisp, high-retention Hinglish Instagram Reels and YouTube Shorts.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              voiceover: {
                type: Type.STRING,
                description: 'Rewritten Hinglish voiceover script of similar spoken duration.',
              },
              headline: {
                type: Type.STRING,
                description: 'Short punchy on-screen Reel headline (3 to 7 words).',
              },
            },
            required: ['voiceover', 'headline'],
          },
        },
      });

      const raw = (response.text ?? '{}').trim();
      const parsed = JSON.parse(raw);
      res.json({
        voiceover: parsed.voiceover || currentVoiceover,
        headline: parsed.headline || '',
      });
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Failed to generate script variation.';
      console.error('Rewrite error:', message);
      res.status(500).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Kharkhoda Reel Studio listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
