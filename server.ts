import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const ALLOWED_IMAGE_MIME = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
]);

async function createApp() {
  const app = express();
  app.use(express.json({ limit: '12mb' }));

  app.post('/api/ocr', async (req: Request, res: Response) => {
    try {
      const { imageBase64, mimeType } = req.body ?? {};

      if (!imageBase64 || typeof imageBase64 !== 'string') {
        res.status(400).json({ error: 'ምስል አልተገኘም። እባክዎ ምስል ይምረጡ ወይም ይለጥፉ።' });
        return;
      }

      const normalizedMime =
        typeof mimeType === 'string' && ALLOWED_IMAGE_MIME.has(mimeType.toLowerCase())
          ? mimeType.toLowerCase() === 'image/jpg'
            ? 'image/jpeg'
            : mimeType.toLowerCase()
          : 'image/png';

      if (!process.env.GEMINI_API_KEY) {
        res.status(503).json({
          error: 'OCR አገልግሎት አልተዋቀረም (GEMINI_API_KEY ይጎድላል)። CSV/Excel ወይም ጽሑፍ መለጠፍን ይጠቀሙ።',
        });
        return;
      }

      const cleanBase64 = imageBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction:
          'You are a strict table-row OCR extractor for Ethiopian Christmas gift exchange participant lists in Amharic (Ge\'ez script) and English. ' +
          'CRITICAL RULES: ' +
          '1. Return EXACTLY ONE object per real person/participant row. NEVER split a single person across multiple rows, and NEVER emit individual tokens, characters, borders, lines, headers, row numbers, page numbers, or totals as participants. ' +
          '2. Skip header rows (e.g., #, ተ.ቁ, ስም, ጾታ, ዕድሜ, ስልክ, Name, Gender, Age, Phone). ' +
          '3. For gender, normalize strictly to "M" (ወንድ, ወ, Male, M) or "F" (ሴት, ሴ, Female, F), or "" if missing/unclear. NEVER invent or guess gender from a name. ' +
          '4. Preserve Amharic full names accurately. Do NOT include row index numbers, gender words, or phone numbers inside the "name" field. ' +
          '5. Deduplicate identical repeated rows if an image overlaps or repeats. Return empty string "" for missing age or phone.',
        input: [
          {
            type: 'image',
            mime_type: normalizedMime,
            data: cleanBase64,
          },
          {
            type: 'text',
            text: 'Extract only real participant rows (name, gender, age, phone) from this table/list image as structured JSON. Do not include headers, numbers, borders, or empty lines.',
          },
        ],
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              participants: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    name: {
                      type: 'string',
                      description: 'Clean full name of the person only (no row numbers, gender labels, or phone numbers)',
                    },
                    gender: {
                      type: 'string',
                      description: '"M", "F", or "" if not explicitly written in the image',
                    },
                    age: {
                      type: 'string',
                      description: 'Age digits only (e.g. "28") or "" if missing',
                    },
                    phone: {
                      type: 'string',
                      description: 'Phone number or "" if missing',
                    },
                  },
                  required: ['name', 'gender', 'age', 'phone'],
                },
              },
            },
            required: ['participants'],
          },
        },
        generation_config: { thinking_level: 'low' },
        store: false,
      });

      const rawText = interaction.output_text?.trim() || '{}';
      const parsed = JSON.parse(rawText) as {
        participants?: Array<{ name?: string; gender?: string; age?: string; phone?: string }>;
      };

      const rawList = Array.isArray(parsed.participants) ? parsed.participants : [];
      const seenKeys = new Set<string>();
      const rows: Array<{ name: string; gender: string; age: string; phone: string }> = [];

      for (const row of rawList.slice(0, 500)) {
        const name = String(row?.name ?? '').replace(/\s+/g, ' ').trim();
        if (!name || name.length < 2) continue;
        const rawG = String(row?.gender ?? '').trim().toUpperCase();
        const gender = rawG === 'M' ? 'M' : rawG === 'F' ? 'F' : '';
        const age = String(row?.age ?? '').replace(/[^\d]/g, '').trim();
        const phone = String(row?.phone ?? '').trim();

        const dedupKey = `${name.toLowerCase()}|${phone.replace(/[^\d]/g, '')}`;
        if (seenKeys.has(dedupKey)) continue;
        seenKeys.add(dedupKey);

        rows.push({ name, gender, age, phone });
      }

      res.json({ participants: rows, rawCount: rawList.length });
    } catch (err: unknown) {
      console.error('OCR extraction failed:', err);
      const message =
        err instanceof Error && err.message.includes('API_KEY')
          ? 'API ቁልፍ ልክ አይደለም። እባክዎ በ Settings > Secrets ውስጥ ያረጋግጡ።'
          : 'ምስሉን ማንበብ አልተቻለም። ምስሉ ግልጽ መሆኑን ያረጋግጡ ወይም ጽሑፉን ይለጥፉ።';
      res.status(500).json({ error: message });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

createApp().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
