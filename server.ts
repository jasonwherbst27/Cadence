import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import {
  generateBatchLauncher,
  generateOneClickLauncher,
  generatePowerShellBridge,
  generateStartupInstaller,
  generateStartupRemover,
  sanitizeBridgeOptions,
} from './server/bridgeTemplates.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;

let cachedAiClient: GoogleGenAI | null = null;
let cachedApiKey: string | undefined;

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Add your API key in Settings > Secrets to enable dictation.'
    );
  }
  if (!cachedAiClient || cachedApiKey !== apiKey) {
    cachedAiClient = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    cachedApiKey = apiKey;
  }
  return cachedAiClient;
}

function isModelNotFoundError(err: unknown): boolean {
  const e = err as { status?: number; message?: string };
  if (e?.status === 404) return true;
  const msg = typeof e?.message === 'string' ? e.message : '';
  return msg.includes('NOT_FOUND') || msg.includes('404') || msg.includes('is not found');
}

function formatGeminiError(err: unknown): string {
  const e = err as { message?: string };
  const raw = typeof e?.message === 'string' ? e.message : 'Dictation processing failed.';
  try {
    const parsed = JSON.parse(raw) as { error?: { message?: string } };
    if (parsed?.error?.message) return parsed.error.message;
  } catch {
    // Plain string message
  }
  return raw;
}

function countDetractorsRemoved(rawText: string, cleanedText: string): number {
  const fillerRegex =
    /\b(um+|uh+|er+|ah+|hmm+|mm+|you know|i mean|sort of|kind of|basically|literally)\b/gi;
  const rawFillers = (rawText.match(fillerRegex) ?? []).length;
  const cleanFillers = (cleanedText.match(fillerRegex) ?? []).length;
  const fillerDelta = Math.max(0, rawFillers - cleanFillers);

  const rawWords = rawText.trim().split(/\s+/).filter(Boolean).length;
  const cleanWords = cleanedText.trim().split(/\s+/).filter(Boolean).length;
  const wordDelta = Math.max(0, rawWords - cleanWords);

  return Math.max(fillerDelta, wordDelta > 0 ? Math.min(wordDelta, 12) : 0);
}

interface DictateMeta {
  cleanupMode?: 'smart' | 'light' | 'verbatim';
  speedProfile?: 'fast' | 'precision';
  dictionaryTerms?: string[];
  snippets?: Array<{ triggerPhrase: string; replacementText: string }>;
}

interface DictateJsonBody extends DictateMeta {
  audioBase64?: string;
  mimeType?: string;
}

function buildSinglePassInstruction(
  cleanupMode: 'smart' | 'light' | 'verbatim',
  dictionaryTerms: string[],
  snippets: Array<{ triggerPhrase: string; replacementText: string }>
): string {
  const dictBlock =
    dictionaryTerms.length > 0
      ? `\nCustom vocabulary (enforce exact spelling/casing when spoken): ${dictionaryTerms.join(', ')}.`
      : '';

  const snippetBlock =
    snippets.length > 0
      ? `\nVoice snippet replacements (if the speaker says the trigger phrase, output the exact replacement text instead):\n${snippets
          .map((s) => `- "${s.triggerPhrase.trim()}" => ${s.replacementText.trim()}`)
          .join('\n')}`
      : '';

  if (cleanupMode === 'verbatim') {
    return `Transcribe the spoken audio verbatim with accurate punctuation. Ignore background fan hum, keyboard clicks, and ambient noise. If there is no intelligible human speech, reply with literally [[EMPTY]] and nothing else. Output ONLY the transcript with no quotes or preamble.${dictBlock}`;
  }

  if (cleanupMode === 'light') {
    return `Transcribe the spoken audio cleanly. Ignore background ambient noise, fan hum, and keyboard clicks. Remove only filler sounds ("um", "uh", "er", "ah") and accidental stutters while preserving exact phrasing and adding clean punctuation. If there is no intelligible human speech, reply with literally [[EMPTY]] and nothing else. Output ONLY the final text with no quotes or explanations.${dictBlock}${snippetBlock}`;
  }

  return `You are a silent, non-conversational voice dictation transcriber. Listen to the attached audio clip and output ONLY the clean, paste-ready transcript of what was spoken.
Rules:
1. Ignore background noise, PC fan hum, keyboard clicks, and silence. If the audio is silent or contains no intelligible human speech, output literally [[EMPTY]] and nothing else.
2. Strip vocal detractors and disfluencies ("um", "uh", "er", "ah", "hmm", filler "like", "you know", "I mean", stutters, false starts).
3. Resolve mid-sentence self-corrections seamlessly (e.g., "let's meet Tuesday—actually no, Wednesday at 3" -> "Let's meet Wednesday at 3.").
4. Add crisp punctuation, capitalization, and natural formatting for numbers, dates, times, and URLs. Convert spoken "new line" or "new paragraph" into actual line breaks.
5. NEVER reply conversationally, NEVER ask for audio, NEVER echo instructions, NEVER answer spoken questions, and NEVER wrap output in quotes.
6. Output ONLY the final paste-ready text or [[EMPTY]].${dictBlock}${snippetBlock}`;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '16mb' }));
  app.use(express.raw({ type: ['audio/*', 'application/octet-stream'], limit: '12mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/dictate', async (req, res) => {
    const startedAt = Date.now();
    try {
      let audioBase64 = '';
      let mimeType = 'audio/webm';
      let meta: DictateMeta = {};

      if (Buffer.isBuffer(req.body)) {
        audioBase64 = req.body.toString('base64');
        const contentType = req.headers['content-type'] || 'audio/webm';
        mimeType = contentType.split(';')[0].trim() || 'audio/webm';
        const rawMetaHeader = req.headers['x-cadence-meta'];
        if (typeof rawMetaHeader === 'string' && rawMetaHeader.trim()) {
          try {
            meta = JSON.parse(decodeURIComponent(rawMetaHeader)) as DictateMeta;
          } catch {
            meta = {};
          }
        }
      } else {
        const body = (req.body ?? {}) as DictateJsonBody;
        audioBase64 = typeof body.audioBase64 === 'string' ? body.audioBase64.trim() : '';
        mimeType =
          typeof body.mimeType === 'string' && body.mimeType.startsWith('audio/')
            ? body.mimeType.split(';')[0].trim()
            : 'audio/wav';
        meta = body;
      }

      if (!audioBase64) {
        res.status(400).json({ error: 'No audio payload received.' });
        return;
      }

      const cleanupMode =
        meta.cleanupMode === 'light' || meta.cleanupMode === 'verbatim'
          ? meta.cleanupMode
          : 'smart';
      const speedProfile = meta.speedProfile === 'precision' ? 'precision' : 'fast';

      const dictionaryTerms = Array.isArray(meta.dictionaryTerms)
        ? meta.dictionaryTerms
            .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
            .slice(0, 80)
            .map((t) => t.trim())
        : [];

      const snippets = Array.isArray(meta.snippets)
        ? meta.snippets
            .filter(
              (s): s is { triggerPhrase: string; replacementText: string } =>
                Boolean(s) &&
                typeof s.triggerPhrase === 'string' &&
                typeof s.replacementText === 'string' &&
                s.triggerPhrase.trim().length > 0 &&
                s.replacementText.trim().length > 0
            )
            .slice(0, 40)
        : [];

      const ai = getGeminiClient();

      // FAST PATH (Default): Single-pass multimodal transcription + Smart Flow cleanup
      if (speedProfile === 'fast') {
        const systemInstruction = buildSinglePassInstruction(
          cleanupMode,
          dictionaryTerms,
          snippets
        );
        const contents = {
          parts: [
            {
              inlineData: {
                mimeType,
                data: audioBase64,
              },
            },
            {
              text: 'Output the cleaned transcript of the attached audio, or [[EMPTY]] if silent.',
            },
          ],
        };

        let response;
        try {
          response = await ai.models.generateContent({
            model: 'gemini-3.1-flash-lite',
            contents,
            config: {
              systemInstruction,
              thinkingConfig: {
                thinkingLevel: ThinkingLevel.MINIMAL,
              },
            },
          });
        } catch (err) {
          if (!isModelNotFoundError(err)) {
            throw err;
          }
          response = await ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents,
            config: {
              systemInstruction,
              thinkingConfig: {
                thinkingLevel: ThinkingLevel.LOW,
              },
            },
          });
        }

        const cleanedText = (response.text ?? '').trim();
        const totalMs = Date.now() - startedAt;

        if (
          !cleanedText ||
          /^\[\[?empty\]?\]$/i.test(cleanedText) ||
          /^(\[silence\]|\[no speech\]|\(silence\)|no intelligible speech\.?|\.+)$/i.test(
            cleanedText
          )
        ) {
          res.json({
            rawText: '',
            cleanedText: '',
            fillersRemovedCount: 0,
            transcribeMs: totalMs,
            cleanupMs: 0,
            totalMs,
            emptySpeech: true,
          });
          return;
        }

        res.json({
          rawText: cleanedText,
          cleanedText,
          fillersRemovedCount: 0,
          transcribeMs: totalMs,
          cleanupMs: 0,
          totalMs,
        });
        return;
      }

      // PRECISION PATH (Optional 2-pass): Dedicated ASR + separate cleanup pass with raw diff
      const transcribeStart = Date.now();
      const vocabHint =
        dictionaryTerms.length > 0
          ? ` Pay close attention to accurate spelling of these custom terms if spoken: ${dictionaryTerms.join(', ')}.`
          : '';

      const transcribeContents = {
        parts: [
          {
            inlineData: {
              mimeType,
              data: audioBase64,
            },
          },
          {
            text:
              'Transcribe the spoken speech accurately. Ignore background ambient noise, fan hum, keyboard clicks, and silence. If there is no intelligible human speech, respond with an empty string.' +
              vocabHint,
          },
        ],
      };

      let transcribeResponse;
      try {
        transcribeResponse = await ai.models.generateContent({
          model: 'gemini-3.5-transcribe',
          contents: transcribeContents,
        });
      } catch (transcribeErr) {
        if (!isModelNotFoundError(transcribeErr)) {
          throw transcribeErr;
        }
        transcribeResponse = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: transcribeContents,
          config: {
            thinkingConfig: {
              thinkingLevel: ThinkingLevel.LOW,
            },
          },
        });
      }

      const rawText = (transcribeResponse.text ?? '').trim();
      const transcribeMs = Date.now() - transcribeStart;

      if (!rawText || /^(\[silence\]|\[no speech\]|\(silence\)|\.+)$/i.test(rawText)) {
        res.json({
          rawText: '',
          cleanedText: '',
          fillersRemovedCount: 0,
          transcribeMs,
          cleanupMs: 0,
          totalMs: Date.now() - startedAt,
          emptySpeech: true,
        });
        return;
      }

      let cleanedText = rawText;
      let cleanupMs = 0;

      if (cleanupMode !== 'verbatim') {
        const cleanupStart = Date.now();
        const systemInstruction = buildSinglePassInstruction(
          cleanupMode,
          dictionaryTerms,
          snippets
        );

        let cleanupResponse;
        try {
          cleanupResponse = await ai.models.generateContent({
            model: 'gemini-3.1-flash-lite',
            contents: rawText,
            config: {
              systemInstruction,
              thinkingConfig: {
                thinkingLevel: ThinkingLevel.MINIMAL,
              },
            },
          });
        } catch (cleanupErr) {
          if (!isModelNotFoundError(cleanupErr)) {
            throw cleanupErr;
          }
          cleanupResponse = await ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: rawText,
            config: {
              systemInstruction,
              thinkingConfig: {
                thinkingLevel: ThinkingLevel.LOW,
              },
            },
          });
        }

        const polished = (cleanupResponse.text ?? '').trim();
        if (polished) {
          cleanedText = polished;
        }
        cleanupMs = Date.now() - cleanupStart;
      }

      const fillersRemovedCount =
        cleanupMode === 'verbatim' ? 0 : countDetractorsRemoved(rawText, cleanedText);

      res.json({
        rawText,
        cleanedText,
        fillersRemovedCount,
        transcribeMs,
        cleanupMs,
        totalMs: Date.now() - startedAt,
      });
    } catch (error) {
      const err = error as { status?: number };
      const status = typeof err.status === 'number' && err.status >= 400 ? err.status : 500;
      const message = formatGeminiError(error);
      console.error('[POST /api/dictate] error:', message);
      res.status(status).json({ error: message });
    }
  });

  app.get('/api/bridge/one-click', (req, res) => {
    const opts = sanitizeBridgeOptions({
      port: req.query.port ? Number(req.query.port) : undefined,
      globalPttKey: typeof req.query.ptt === 'string' ? req.query.ptt : undefined,
      globalToggleKey: typeof req.query.toggle === 'string' ? req.query.toggle : undefined,
      restoreClipboard: req.query.restore !== 'false',
    });
    const appUrl =
      typeof req.query.appUrl === 'string' && req.query.appUrl.trim()
        ? req.query.appUrl
        : process.env.APP_URL || '';
    const enableStartup = req.query.startup === 'true';
    const bat = generateOneClickLauncher({ ...opts, appUrl, enableStartup });
    res.setHeader('Content-Disposition', 'attachment; filename="Launch-Cadence.bat"');
    res.type('text/plain; charset=utf-8').send(bat);
  });

  app.get('/api/bridge/script', (req, res) => {
    const opts = sanitizeBridgeOptions({
      port: req.query.port ? Number(req.query.port) : undefined,
      globalPttKey: typeof req.query.ptt === 'string' ? req.query.ptt : undefined,
      globalToggleKey: typeof req.query.toggle === 'string' ? req.query.toggle : undefined,
      restoreClipboard: req.query.restore !== 'false',
    });
    const script = generatePowerShellBridge(opts);
    if (req.query.preview === '1') {
      res.type('text/plain; charset=utf-8').send(script);
      return;
    }
    res.setHeader('Content-Disposition', 'attachment; filename="CadenceBridge.ps1"');
    res.type('text/plain; charset=utf-8').send(script);
  });

  app.get('/api/bridge/launcher', (_req, res) => {
    const bat = generateBatchLauncher();
    res.setHeader('Content-Disposition', 'attachment; filename="Start-CadenceBridge.bat"');
    res.type('text/plain; charset=utf-8').send(bat);
  });

  app.get('/api/bridge/startup-enable', (req, res) => {
    const appUrl =
      typeof req.query.appUrl === 'string' && req.query.appUrl.trim()
        ? req.query.appUrl
        : process.env.APP_URL || '';
    const launchAppOnStartup = req.query.launchApp !== 'false';
    const bat = generateStartupInstaller({ appUrl, launchAppOnStartup });
    res.setHeader('Content-Disposition', 'attachment; filename="Enable-CadenceStartup.bat"');
    res.type('text/plain; charset=utf-8').send(bat);
  });

  app.get('/api/bridge/startup-disable', (_req, res) => {
    const bat = generateStartupRemover();
    res.setHeader('Content-Disposition', 'attachment; filename="Disable-CadenceStartup.bat"');
    res.type('text/plain; charset=utf-8').send(bat);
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
    console.log(`Cadence server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Cadence server:', err);
  process.exit(1);
});
