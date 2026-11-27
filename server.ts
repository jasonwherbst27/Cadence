import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import {
  generateBatchLauncher,
  generatePowerShellBridge,
  generateStartupInstaller,
  generateStartupRemover,
  sanitizeBridgeOptions,
} from './server/bridgeTemplates.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;

function createGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Add your API key in Settings > Secrets to enable dictation.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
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

interface DictateBody {
  audioBase64?: string;
  mimeType?: string;
  cleanupMode?: 'smart' | 'light' | 'verbatim';
  dictionaryTerms?: string[];
  snippets?: Array<{ triggerPhrase: string; replacementText: string }>;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '16mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/dictate', async (req, res) => {
    const startedAt = Date.now();
    try {
      const body = req.body as DictateBody;
      const audioBase64 = typeof body.audioBase64 === 'string' ? body.audioBase64.trim() : '';
      const mimeType =
        typeof body.mimeType === 'string' && body.mimeType.startsWith('audio/')
          ? body.mimeType
          : 'audio/wav';
      const cleanupMode =
        body.cleanupMode === 'light' || body.cleanupMode === 'verbatim'
          ? body.cleanupMode
          : 'smart';

      if (!audioBase64) {
        res.status(400).json({ error: 'No audio payload received.' });
        return;
      }

      const dictionaryTerms = Array.isArray(body.dictionaryTerms)
        ? body.dictionaryTerms
            .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
            .slice(0, 80)
            .map((t) => t.trim())
        : [];

      const snippets = Array.isArray(body.snippets)
        ? body.snippets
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

      const ai = createGeminiClient();

      // Stage 1: Dedicated noise-resilient ASR transcription
      const transcribeStart = Date.now();
      const vocabHint =
        dictionaryTerms.length > 0
          ? ` Pay close attention to accurate spelling of these custom terms if spoken: ${dictionaryTerms.join(', ')}.`
          : '';

      const transcribeResponse = await ai.models.generateContent({
        model: 'gemini-3.5-transcribe',
        contents: {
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
        },
      });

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

      // Apply deterministic snippet check for verbatim mode or if cleanup is skipped
      let cleanedText = rawText;
      let cleanupMs = 0;

      if (cleanupMode !== 'verbatim') {
        const cleanupStart = Date.now();
        const snippetBlock =
          snippets.length > 0
            ? `\nVoice snippet replacements (if the speaker says the trigger phrase, replace it with the exact replacement text):\n${snippets
                .map((s) => `- "${s.triggerPhrase.trim()}" => ${s.replacementText.trim()}`)
                .join('\n')}`
            : '';

        const dictBlock =
          dictionaryTerms.length > 0
            ? `\nCustom vocabulary (enforce exact spelling/casing when these words appear): ${dictionaryTerms.join(', ')}.`
            : '';

        const systemInstruction =
          cleanupMode === 'smart'
            ? `You are a precision speech-to-text dictation cleaner. Transform raw dictated speech into clean, publication-ready text ready to be pasted straight into an email, chat, code editor, or document.
Rules:
1. Remove all vocal detractors and disfluencies: "um", "uh", "er", "ah", "hmm", filler "like", "you know", "I mean", false starts, and repeated stutters.
2. Resolve mid-sentence self-corrections seamlessly (e.g., "let's meet Tuesday—actually no, make it Wednesday at 3" becomes "Let's meet Wednesday at 3.").
3. Apply crisp punctuation, sentence capitalization, and natural formatting for numbers, times, dates, and URLs.
4. Interpret explicit spoken formatting cues ("new line", "new paragraph") as actual line breaks.
5. Preserve the speaker's exact intent, tone, and wording—never add new ideas, never answer questions spoken by the user, never add explanations, and never wrap the result in quotation marks.
6. Output ONLY the final cleaned text and nothing else.${dictBlock}${snippetBlock}`
            : `You are a light speech-to-text cleaner.
Rules:
1. Remove only obvious filler sounds ("um", "uh", "er", "ah") and accidental word repetitions.
2. Fix punctuation and capitalization while preserving the speaker's exact phrasing and word order.
3. Output ONLY the cleaned text with no explanations or surrounding quotes.${dictBlock}${snippetBlock}`;

        const cleanupResponse = await ai.models.generateContent({
          model: 'gemini-3.1-flash-lite',
          contents: rawText,
          config: {
            systemInstruction,
            thinkingConfig: {
              thinkingLevel: ThinkingLevel.MINIMAL,
            },
          },
        });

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
      const err = error as { status?: number; message?: string };
      const status = typeof err.status === 'number' && err.status >= 400 ? err.status : 500;
      const message = err.message || 'Dictation processing failed.';
      console.error('[POST /api/dictate] error:', message);
      res.status(status).json({ error: message });
    }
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
