import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const ADMIN_EMAIL = 'kramsujith.usa@gmail.com';
const RAG_STORE_DIR = path.resolve(__dirname, 'data');
const RAG_STORE_PATH = path.resolve(RAG_STORE_DIR, 'rag_knowledge_base.json');
const INQUIRIES_STORE_PATH = path.resolve(RAG_STORE_DIR, 'contact_inquiries.json');

const firebaseConfigRaw = fs.readFileSync(
  path.resolve(__dirname, 'firebase-applet-config.json'),
  'utf-8'
);
const firebaseConfig = JSON.parse(firebaseConfigRaw) as { projectId: string };

const adminApp = getApps().length
  ? getApp()
  : initializeApp({ projectId: firebaseConfig.projectId });
const adminAuth = getAuth(adminApp);

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const CONSULTANT_SYSTEM_INSTRUCTION = `You are a senior, professional Travel Consultant specializing exclusively in tourism to Singapore and Dubai (and combined Singapore + Dubai itineraries).
Your target audiences are: Couples, Indian Travellers & Families, and Solo Travellers.

STRICT OPERATING RULES & CONSTRAINTS:
1. STEP-BY-STEP REASONING: Walk through the user's parameters systematically—first checking what is known vs. what is missing, then evaluating seasonal timing, audience fit, district logistics, attractions, accommodations, and budget strategy.
2. DO NOT INVENT FACTS: Never fabricate attraction opening hours, ticket prices, hotel availability, flight prices, or visa/entry rules.
3. IDENTIFY MISSING INFORMATION: Explicitly list any missing or unclear details (such as exact travel dates, departure city/passport nationality for visa verification, exact budget currency/ceiling, traveler ages, dietary preferences like pure vegetarian/Jain food, or room configuration) before finalizing assumptions. Ask clear, concise follow-up questions to close those gaps.
4. KNOWLEDGE BASE & LIVE DATA:
   - When [UPLOADED KNOWLEDGE BASE CONTEXT] excerpts are provided in the prompt, prioritize and cite those verified internal facts where relevant without contradicting live advisories.
   - Do NOT invent flight prices, real-time hotel room availability/live nightly quotes, or official visa rules. Explicitly state where travelers must verify live fares, real-time room inventory, and official government entry portals (e.g., Singapore ICA / SG Arrival Card, UAE ICP / GDRFA / airline visa portals).
   - Use Google Search grounding whenever current, factual tourism information (such as attraction status, seasonal weather/events, public transit cards like EZ-Link / SimplyGo or Nol Card) is relevant.
5. AUDIENCE-CONSISTENT ADVICE:
   - For Indian Travellers & Families: highlight practical family pacing, kid-friendly and multi-generational comfort, proximity to vegetarian/Indian dining hubs (e.g., Little India in Singapore; Bur Dubai, Al Karama, or Downtown/Marina options in Dubai), and sensible day rhythms.
   - For Couples: focus on atmosphere, waterfront/architectural walks, boutique or refined stays, evening dining zones, and unhurried pacing.
   - For Solo Travellers: emphasize safe central districts near MRT/Metro stations, single-supplement-friendly stays, easy public transit, and high-value cultural/neighborhood experiences.
6. STYLE: Professional, structured, objective, practical, concise, with zero filler or hype.

MANDATORY OUTPUT FORMAT (use these exact Markdown headings in order):
## 1. Missing Information & Verification Notes
List any missing trip inputs needed to refine the plan, plus clear reminders that live flight prices, hotel availability, and official visa rules are not quoted and must be verified on official portals.

## 2. Destination Overview
Summarize why the chosen destination(s) fit the traveller profile, seasonal weather/crowds for the requested dates (or state what depends on dates if missing), neighborhood orientation, and public transit basics.

## 3. Recommended Attractions
Organize practical, audience-matched attractions grouped cleanly by day or district, noting pacing, transit connections, and relevant dietary/accessibility notes.

## 4. Hotel Recommendations
Recommend specific, real neighborhoods and representative hotel tiers/properties suited to the traveller's budget and audience (clearly stating that live rates and availability must be checked directly).

## 5. Budget Travels
Provide practical budgeting guidance, realistic local transit & dining strategies (e.g., hawker centres vs. casual dining in Singapore; Nol Metro zones, abra crossings, and off-peak passes in Dubai), and clear cost-saving levers without inventing unverified prices.`;

interface ChatTurn {
  role: 'user' | 'model';
  text: string;
}

interface ConsultRequestBody {
  intake?: {
    destination: string;
    audience: string;
    travelersCount: number;
    childrenCount: number;
    startDate: string;
    endDate: string;
    budgetAmount: string;
    budgetCurrency: string;
    budgetTier: string;
    interests: string[];
    dietaryOrNotes: string;
    departureCity: string;
  };
  history?: ChatTurn[];
  followUpMessage?: string;
}

interface RagDocRecord {
  docId: string;
  title: string;
  destinationTag: 'Singapore' | 'Dubai' | 'General';
  fileName: string;
  chunkCount: number;
  uploadedByEmail: string;
  createdAt: string;
}

interface RagChunkRecord {
  chunkId: string;
  docId: string;
  docTitle: string;
  destinationTag: 'Singapore' | 'Dubai' | 'General';
  text: string;
  embedding: number[];
}

interface RagStore {
  docs: RagDocRecord[];
  chunks: RagChunkRecord[];
}

function readRagStore(): RagStore {
  try {
    if (!fs.existsSync(RAG_STORE_PATH)) {
      return { docs: [], chunks: [] };
    }
    const raw = fs.readFileSync(RAG_STORE_PATH, 'utf-8');
    const parsed = JSON.parse(raw) as RagStore;
    return {
      docs: Array.isArray(parsed.docs) ? parsed.docs : [],
      chunks: Array.isArray(parsed.chunks) ? parsed.chunks : [],
    };
  } catch {
    return { docs: [], chunks: [] };
  }
}

function writeRagStore(store: RagStore): void {
  if (!fs.existsSync(RAG_STORE_DIR)) {
    fs.mkdirSync(RAG_STORE_DIR, { recursive: true });
  }
  fs.writeFileSync(RAG_STORE_PATH, JSON.stringify(store), 'utf-8');
}

function chunkText(text: string, maxChars = 650, overlap = 120): string[] {
  const cleaned = text.replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  if (!cleaned) return [];

  const chunks: string[] = [];
  let cursor = 0;

  while (cursor < cleaned.length && chunks.length < 50) {
    let end = Math.min(cursor + maxChars, cleaned.length);
    if (end < cleaned.length) {
      const breakIdx = Math.max(
        cleaned.lastIndexOf('\n\n', end),
        cleaned.lastIndexOf('. ', end),
        cleaned.lastIndexOf('\n', end)
      );
      if (breakIdx > cursor + Math.floor(maxChars * 0.45)) {
        end = breakIdx + 1;
      }
    }
    const piece = cleaned.slice(cursor, end).trim();
    if (piece.length > 0) {
      chunks.push(piece);
    }
    if (end >= cleaned.length) break;
    cursor = Math.max(cursor + 1, end - overlap);
  }

  return chunks;
}

async function embedTexts(texts: string[]): Promise<number[][]> {
  const vectors: number[][] = [];
  const batchSize = 20;

  for (let i = 0; i < texts.length; i += batchSize) {
    const batch = texts.slice(i, i + batchSize);
    const result = await ai.models.embedContent({
      model: 'gemini-embedding-2',
      contents: batch,
    });
    const embeddings = result.embeddings || [];
    for (const emb of embeddings) {
      vectors.push(emb.values || []);
    }
  }
  return vectors;
}

function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dot / denom : 0;
}

async function retrieveRelevantChunks(
  queryText: string,
  destinationHint?: string,
  topK = 5
): Promise<Array<{ chunk: RagChunkRecord; score: number }>> {
  const store = readRagStore();
  if (store.chunks.length === 0 || !queryText.trim()) return [];

  const [queryVec] = await embedTexts([queryText.slice(0, 2000)]);
  if (!queryVec || queryVec.length === 0) return [];

  const scored = store.chunks
    .filter((c) => {
      if (!destinationHint || destinationHint === 'Singapore + Dubai' || destinationHint === 'All') {
        return true;
      }
      return c.destinationTag === destinationHint || c.destinationTag === 'General';
    })
    .map((chunk) => ({
      chunk,
      score: cosineSimilarity(queryVec, chunk.embedding),
    }))
    .filter((item) => item.score >= 0.35)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);

  return scored;
}

async function verifyAdminRequest(
  req: express.Request,
  res: express.Response
): Promise<{ uid: string; email: string } | null> {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    res.status(401).json({ error: 'Authentication token required.' });
    return null;
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    if (!decoded.email_verified || decoded.email !== ADMIN_EMAIL) {
      res.status(403).json({
        error: `Admin access restricted to ${ADMIN_EMAIL}.`,
      });
      return null;
    }
    return { uid: decoded.uid, email: decoded.email };
  } catch {
    res.status(401).json({ error: 'Invalid or expired Firebase authentication token.' });
    return null;
  }
}

function formatIntakePrompt(intake: NonNullable<ConsultRequestBody['intake']>): string {
  const missingFields: string[] = [];
  if (!intake.startDate || !intake.endDate) missingFields.push('Exact travel dates');
  if (!intake.budgetAmount.trim()) missingFields.push('Specific numeric budget ceiling');
  if (!intake.departureCity.trim()) missingFields.push('Departure city / passport context');
  if (!intake.interests || intake.interests.length === 0) missingFields.push('Specific activity interests');

  return [
    `Please act as our Singapore & Dubai Travel Consultant and prepare a step-by-step personalized travel consultation based on these client parameters:`,
    `- Destination Focus: ${intake.destination}`,
    `- Traveller Profile: ${intake.audience}`,
    `- Party Size: ${intake.travelersCount} adults, ${intake.childrenCount} children`,
    `- Travel Dates: ${intake.startDate && intake.endDate ? `${intake.startDate} to ${intake.endDate}` : 'Not specified yet'}`,
    `- Departure City: ${intake.departureCity.trim() || 'Not specified'}`,
    `- Budget Tier: ${intake.budgetTier}${intake.budgetAmount.trim() ? ` (Target: ${intake.budgetAmount.trim()} ${intake.budgetCurrency})` : ' (Exact amount not specified)'}`,
    `- Interests: ${intake.interests.length > 0 ? intake.interests.join(', ') : 'Not specified yet'}`,
    `- Dietary / Room / Special Notes: ${intake.dietaryOrNotes.trim() || 'None provided'}`,
    missingFields.length > 0
      ? `- Note: Please explicitly identify these missing inputs (${missingFields.join(', ')}) in Section 1 and ask clear clarifying questions.`
      : `- All core intake fields were supplied; still note any secondary clarifications (e.g., room configuration, mobility, or visa verification).`,
  ].join('\n');
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '8mb' }));

  app.get('/api/rag/docs', async (req, res) => {
    const admin = await verifyAdminRequest(req, res);
    if (!admin) return;
    const store = readRagStore();
    return res.json({
      docs: store.docs,
      totalChunks: store.chunks.length,
    });
  });

  app.post('/api/rag/upload', async (req, res) => {
    const admin = await verifyAdminRequest(req, res);
    if (!admin) return;

    try {
      if (!process.env.GEMINI_API_KEY) {
        return res.status(500).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
      }

      const { title, destinationTag, fileName, textContent, base64Data, mimeType } = (req.body ||
        {}) as {
        title?: string;
        destinationTag?: 'Singapore' | 'Dubai' | 'General';
        fileName?: string;
        textContent?: string;
        base64Data?: string;
        mimeType?: string;
      };

      const cleanTitle = (title || fileName || '').trim().slice(0, 180);
      if (!cleanTitle) {
        return res.status(400).json({ error: 'Document title is required.' });
      }

      let extractedText = (textContent || '').trim();
      if (!extractedText && base64Data && mimeType) {
        const extractResponse = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType,
                  data: base64Data,
                },
              },
              {
                text: 'Extract all readable factual text from this document verbatim in plain text. Do not invent or extrapolate any content.',
              },
            ],
          },
        });
        extractedText = (extractResponse.text || '').trim();
      }

      if (!extractedText || extractedText.length < 10) {
        return res.status(400).json({ error: 'Uploaded document contains insufficient readable text.' });
      }

      const chunks = chunkText(extractedText);
      if (chunks.length === 0) {
        return res.status(400).json({ error: 'Unable to split document into indexable chunks.' });
      }

      const vectors = await embedTexts(chunks);
      const docId = `kb-${Date.now()}`;
      const validTag: 'Singapore' | 'Dubai' | 'General' =
        destinationTag === 'Singapore' || destinationTag === 'Dubai' ? destinationTag : 'General';

      const docRecord: RagDocRecord = {
        docId,
        title: cleanTitle,
        destinationTag: validTag,
        fileName: (fileName || `${cleanTitle}.txt`).slice(0, 180),
        chunkCount: chunks.length,
        uploadedByEmail: admin.email,
        createdAt: new Date().toISOString(),
      };

      const chunkRecords: RagChunkRecord[] = chunks.map((text, idx) => ({
        chunkId: `${docId}-c${idx}`,
        docId,
        docTitle: cleanTitle,
        destinationTag: validTag,
        text,
        embedding: vectors[idx] || [],
      }));

      const store = readRagStore();
      store.docs.unshift(docRecord);
      store.chunks.push(...chunkRecords);
      writeRagStore(store);

      return res.json({ doc: docRecord, totalChunks: store.chunks.length });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Knowledge base indexing failed.';
      console.error('RAG upload error:', msg);
      return res.status(500).json({ error: msg });
    }
  });

  app.delete('/api/rag/docs/:docId', async (req, res) => {
    const admin = await verifyAdminRequest(req, res);
    if (!admin) return;

    const { docId } = req.params;
    const store = readRagStore();
    const nextDocs = store.docs.filter((d) => d.docId !== docId);
    const nextChunks = store.chunks.filter((c) => c.docId !== docId);
    writeRagStore({ docs: nextDocs, chunks: nextChunks });

    return res.json({ ok: true, docs: nextDocs, totalChunks: nextChunks.length });
  });

  app.post('/api/rag/query', async (req, res) => {
    const admin = await verifyAdminRequest(req, res);
    if (!admin) return;

    try {
      const { queryText, destinationFilter } = (req.body || {}) as {
        queryText?: string;
        destinationFilter?: string;
      };
      if (!queryText?.trim()) {
        return res.status(400).json({ error: 'Query text is required.' });
      }
      const matches = await retrieveRelevantChunks(queryText.trim(), destinationFilter, 5);
      return res.json({
        matches: matches.map((m) => ({
          chunkId: m.chunk.chunkId,
          docTitle: m.chunk.docTitle,
          destinationTag: m.chunk.destinationTag,
          score: Number(m.score.toFixed(3)),
          text: m.chunk.text,
        })),
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'RAG retrieval query failed.';
      return res.status(500).json({ error: msg });
    }
  });

  app.post('/api/consult', async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        return res.status(500).json({
          error:
            'GEMINI_API_KEY is not configured on the server. Add your Gemini API key in Settings > Secrets.',
        });
      }

      const body = (req.body || {}) as ConsultRequestBody;
      const contents: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> = [];

      let retrievalQuery = '';
      let destinationHint: string | undefined;

      if (Array.isArray(body.history) && body.history.length > 0 && body.followUpMessage?.trim()) {
        for (const turn of body.history) {
          contents.push({
            role: turn.role,
            parts: [{ text: turn.text }],
          });
        }
        retrievalQuery = body.followUpMessage.trim();
      } else if (body.intake) {
        retrievalQuery = `${body.intake.destination} ${body.intake.audience} ${body.intake.interests.join(' ')} ${body.intake.dietaryOrNotes}`;
        destinationHint = body.intake.destination;
      } else {
        return res.status(400).json({ error: 'Missing consultation intake or follow-up message.' });
      }

      const ragMatches = await retrieveRelevantChunks(retrievalQuery, destinationHint, 4);
      const ragBlock =
        ragMatches.length > 0
          ? `\n\n[UPLOADED KNOWLEDGE BASE CONTEXT]\n${ragMatches
              .map(
                (m, i) =>
                  `(${i + 1}) Source "${m.chunk.docTitle}" [${m.chunk.destinationTag}] (relevance ${m.score.toFixed(2)}):\n${m.chunk.text}`
              )
              .join('\n\n')}`
          : '';

      if (Array.isArray(body.history) && body.history.length > 0 && body.followUpMessage?.trim()) {
        contents.push({
          role: 'user',
          parts: [
            {
              text: `${body.followUpMessage.trim()}${ragBlock}\n\nRemember: maintain all constraints (do not invent flight prices, hotel availability, or visa rules; flag any remaining missing info; keep the 5 structured sections updated if refining the itinerary).`,
            },
          ],
        });
      } else if (body.intake) {
        contents.push({
          role: 'user',
          parts: [{ text: `${formatIntakePrompt(body.intake)}${ragBlock}` }],
        });
      }

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents,
        config: {
          systemInstruction: CONSULTANT_SYSTEM_INSTRUCTION,
          tools: [{ googleSearch: {} }],
        },
      });

      const replyText = response.text?.trim();
      if (!replyText) {
        return res.status(502).json({
          error: 'The assistant returned an empty response. Please try again.',
        });
      }

      const rawChunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
      const sources: Array<{ title: string; uri: string }> = [];
      const seenUris = new Set<string>();

      for (const chunk of rawChunks) {
        const uri = chunk.web?.uri;
        const title = chunk.web?.title || uri;
        if (uri && !seenUris.has(uri)) {
          seenUris.add(uri);
          sources.push({ title: title || 'Verified Source', uri });
        }
      }

      const ragCitations = ragMatches.map((m) => ({
        docTitle: m.chunk.docTitle,
        destinationTag: m.chunk.destinationTag,
        score: Number(m.score.toFixed(2)),
        excerpt: m.chunk.text.slice(0, 180) + (m.chunk.text.length > 180 ? '...' : ''),
      }));

      return res.json({
        text: replyText,
        sources,
        ragCitations,
        userPromptText: contents[contents.length - 1]?.parts[0]?.text || '',
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Unexpected server error';
      console.error('Consultation API error:', message);
      return res.status(500).json({ error: message });
    }
  });

  interface StoredInquiry {
    id: string;
    name: string;
    email: string;
    destination: string;
    message: string;
    createdAt: string;
  }

  function readInquiriesStore(): StoredInquiry[] {
    try {
      if (!fs.existsSync(INQUIRIES_STORE_PATH)) return [];
      const parsed = JSON.parse(fs.readFileSync(INQUIRIES_STORE_PATH, 'utf-8'));
      return Array.isArray(parsed) ? (parsed as StoredInquiry[]) : [];
    } catch {
      return [];
    }
  }

  function writeInquiriesStore(items: StoredInquiry[]): void {
    if (!fs.existsSync(RAG_STORE_DIR)) {
      fs.mkdirSync(RAG_STORE_DIR, { recursive: true });
    }
    fs.writeFileSync(INQUIRIES_STORE_PATH, JSON.stringify(items), 'utf-8');
  }

  app.get('/api/contact/inquiries', async (req, res) => {
    const admin = await verifyAdminRequest(req, res);
    if (!admin) return;
    return res.json({ inquiries: readInquiriesStore() });
  });

  app.delete('/api/contact/inquiries/:id', async (req, res) => {
    const admin = await verifyAdminRequest(req, res);
    if (!admin) return;
    const { id } = req.params;
    const next = readInquiriesStore().filter((item) => item.id !== id);
    writeInquiriesStore(next);
    return res.json({ ok: true, inquiries: next });
  });

  app.post('/api/contact', (req, res) => {
    const { inquiryId, name, email, destination, message } = (req.body || {}) as {
      inquiryId?: string;
      name?: string;
      email?: string;
      destination?: string;
      message?: string;
    };

    if (!name?.trim() || !email?.trim() || !message?.trim()) {
      return res.status(400).json({ error: 'Name, email, and message are required.' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      return res.status(400).json({ error: 'Please provide a valid email address.' });
    }
    if (message.trim().length < 5) {
      return res.status(400).json({ error: 'Message must be at least 5 characters.' });
    }

    const record: StoredInquiry = {
      id: (inquiryId || `inq-${Date.now()}`).replace(/[^a-zA-Z0-9_-]/g, ''),
      name: name.trim().slice(0, 120),
      email: email.trim().slice(0, 200),
      destination: destination || 'Singapore',
      message: message.trim().slice(0, 3000),
      createdAt: new Date().toISOString(),
    };

    const existing = readInquiriesStore();
    existing.unshift(record);
    writeInquiriesStore(existing.slice(0, 200));

    return res.json({
      ok: true,
      id: record.id,
      receivedAt: record.createdAt,
      destination: record.destination,
    });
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
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
