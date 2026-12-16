/**
 * HintAI knowledge base.
 *
 * - Documents (PDF, images, text) are converted to text once at upload time
 *   (PDFs/images via your Gemini key, text files locally), split into chunks
 *   and stored in the local SQLite database.
 * - Saved answers are question/answer pairs you write or save from a response.
 * - At question time everything is searched locally with BM25 in a few
 *   milliseconds; only the best few passages are added to the prompt.
 */
import { getDatabase } from "../database/config";
import { getLocalKeys, refreshLocalKeys } from "../storage/local-keys";
import { blobToBase64 } from "../functions/common.function";

export type KnowledgeDocument = {
  id: string;
  name: string;
  mime: string | null;
  char_count: number;
  enabled: number;
  created_at: number;
};

export type SavedAnswer = {
  id: string;
  question: string;
  answer: string;
  created_at: number;
  updated_at: number;
};

const ENABLED_KEY = "hintai_knowledge_enabled";
const VERSION_KEY = "hintai_knowledge_version";
const CHUNK_SIZE = 900;
const CHUNK_OVERLAP = 150;
const MAX_CONTEXT_CHUNKS = 4;
const MIN_CHUNK_SCORE = 1.2;
const SAVED_ANSWER_STRONG = 0.75;
const SAVED_ANSWER_RELATED = 0.45;

// ---------------------------------------------------------------- settings

export const isKnowledgeEnabled = () =>
  localStorage.getItem(ENABLED_KEY) !== "false";

export const setKnowledgeEnabled = (enabled: boolean) =>
  localStorage.setItem(ENABLED_KEY, String(enabled));

/** Tell every window (via the storage event) that the knowledge base changed. */
function bumpVersion() {
  localStorage.setItem(VERSION_KEY, String(Date.now()));
  invalidateIndex();
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key === VERSION_KEY) invalidateIndex();
  });
}

const newId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

// ---------------------------------------------------------------- text tools

const STOPWORDS = new Set(
  "a an and are as at be been but by can could did do does for from had has have how i if in into is it its just me my of on or our so than that the their them then there these they this to too us was we were what when where which who why will with would you your yours about tell explain describe please".split(
    " "
  )
);

export function tokenize(text: string): string[] {
  return (text.toLowerCase().match(/[a-z0-9][a-z0-9+#.\-]*/g) || [])
    .map((t) => t.replace(/[.\-]+$/, ""))
    .filter((t) => t.length > 1 && !STOPWORDS.has(t));
}

/** Split text into overlapping chunks, preferring paragraph/sentence breaks. */
export function chunkText(text: string): string[] {
  const clean = text.replace(/\r/g, "").replace(/\n{3,}/g, "\n\n").trim();
  if (!clean) return [];
  if (clean.length <= CHUNK_SIZE) return [clean];
  const chunks: string[] = [];
  let start = 0;
  while (start < clean.length) {
    let end = Math.min(start + CHUNK_SIZE, clean.length);
    if (end < clean.length) {
      const window = clean.slice(start, end);
      const breakAt = Math.max(
        window.lastIndexOf("\n\n"),
        window.lastIndexOf(". "),
        window.lastIndexOf("\n")
      );
      if (breakAt > CHUNK_SIZE * 0.5) end = start + breakAt + 1;
    }
    const piece = clean.slice(start, end).trim();
    if (piece) chunks.push(piece);
    if (end >= clean.length) break;
    start = Math.max(end - CHUNK_OVERLAP, start + 1);
  }
  return chunks;
}

// ---------------------------------------------------------------- ingestion

const TEXT_EXTENSIONS =
  /\.(txt|md|markdown|csv|tsv|json|ya?ml|xml|html?|js|jsx|ts|tsx|py|java|c|cc|cpp|h|hpp|cs|go|rs|rb|php|swift|kt|sql|sh|log|ini|toml)$/i;

export const ACCEPTED_FILE_TYPES =
  ".pdf,.png,.jpg,.jpeg,.webp,.txt,.md,.markdown,.csv,.tsv,.json,.yaml,.yml,.xml,.html,.js,.jsx,.ts,.tsx,.py,.java,.c,.cpp,.h,.cs,.go,.rs,.rb,.php,.swift,.kt,.sql,.sh,.log";

const isTextFile = (file: File) =>
  file.type.startsWith("text/") ||
  file.type === "application/json" ||
  TEXT_EXTENSIONS.test(file.name);

const MAX_INLINE_BYTES = 18 * 1024 * 1024; // Gemini inline request limit is ~20 MB

/** Ask Gemini to transcribe a PDF or image into Markdown text. */
async function extractWithGemini(file: File): Promise<string> {
  let keys = getLocalKeys();
  if (!keys.gemini) keys = await refreshLocalKeys();
  if (!keys.gemini) {
    throw new Error("Add your Gemini API key on the Dashboard first.");
  }
  if (file.size > MAX_INLINE_BYTES) {
    throw new Error(
      `${file.name} is ${(file.size / 1048576).toFixed(1)} MB; the limit is 18 MB. Split it into smaller PDFs.`
    );
  }
  const mime =
    file.type ||
    (file.name.toLowerCase().endsWith(".pdf")
      ? "application/pdf"
      : "application/octet-stream");
  const data = await blobToBase64(file);
  const model = keys.model || "gemini-3.5-flash-lite";
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": keys.gemini,
      },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              {
                text: "Transcribe ALL text in this document exactly, in reading order, as Markdown. Keep headings, lists and tables (as Markdown tables). Describe charts or diagrams in one short line each. Output only the content, no commentary.",
              },
              { inline_data: { mime_type: mime, data } },
            ],
          },
        ],
        generationConfig: { temperature: 0 },
      }),
    }
  );
  if (!res.ok) {
    let msg = `Gemini returned ${res.status}`;
    try {
      const j = await res.json();
      msg = j?.error?.message || msg;
    } catch {
      // keep default message
    }
    throw new Error(msg);
  }
  const json = await res.json();
  const parts: { text?: string }[] =
    json?.candidates?.[0]?.content?.parts || [];
  return parts.map((p) => p.text || "").join("").trim();
}

export async function extractText(file: File): Promise<string> {
  if (isTextFile(file)) return (await file.text()).trim();
  const lower = file.name.toLowerCase();
  if (
    file.type === "application/pdf" ||
    lower.endsWith(".pdf") ||
    file.type.startsWith("image/")
  ) {
    return extractWithGemini(file);
  }
  throw new Error(
    `${file.name}: unsupported type. Use PDF, an image, or a text file (export Word/Pages docs to PDF).`
  );
}

export async function addDocument(file: File): Promise<KnowledgeDocument> {
  const text = await extractText(file);
  if (!text) throw new Error(`${file.name}: no text found.`);
  const chunks = chunkText(text);
  const db = await getDatabase();
  const doc: KnowledgeDocument = {
    id: newId(),
    name: file.name,
    mime: file.type || null,
    char_count: text.length,
    enabled: 1,
    created_at: Date.now(),
  };
  await db.execute(
    "INSERT INTO knowledge_documents (id, name, mime, char_count, enabled, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    [doc.id, doc.name, doc.mime, doc.char_count, doc.enabled, doc.created_at]
  );
  // Insert chunks in batches to keep the write fast.
  const BATCH = 50;
  for (let i = 0; i < chunks.length; i += BATCH) {
    const slice = chunks.slice(i, i + BATCH);
    const placeholders = slice.map(() => "(?, ?, ?)").join(", ");
    const params = slice.flatMap((c, j) => [doc.id, i + j, c]);
    await db.execute(
      `INSERT INTO knowledge_chunks (document_id, position, content) VALUES ${placeholders}`,
      params
    );
  }
  bumpVersion();
  return doc;
}

export async function listDocuments(): Promise<KnowledgeDocument[]> {
  const db = await getDatabase();
  return db.select<KnowledgeDocument[]>(
    "SELECT id, name, mime, char_count, enabled, created_at FROM knowledge_documents ORDER BY created_at DESC"
  );
}

export async function setDocumentEnabled(id: string, enabled: boolean) {
  const db = await getDatabase();
  await db.execute("UPDATE knowledge_documents SET enabled = ? WHERE id = ?", [
    enabled ? 1 : 0,
    id,
  ]);
  bumpVersion();
}

export async function deleteDocument(id: string) {
  const db = await getDatabase();
  await db.execute("DELETE FROM knowledge_chunks WHERE document_id = ?", [id]);
  await db.execute("DELETE FROM knowledge_documents WHERE id = ?", [id]);
  bumpVersion();
}

// ---------------------------------------------------------------- saved answers

export async function listSavedAnswers(): Promise<SavedAnswer[]> {
  const db = await getDatabase();
  return db.select<SavedAnswer[]>(
    "SELECT id, question, answer, created_at, updated_at FROM saved_answers ORDER BY updated_at DESC"
  );
}

export async function saveAnswer(
  question: string,
  answer: string,
  id?: string
): Promise<void> {
  const q = question.trim();
  const a = answer.trim();
  if (!q || !a) throw new Error("Both a question and an answer are needed.");
  const db = await getDatabase();
  const now = Date.now();
  if (id) {
    await db.execute(
      "UPDATE saved_answers SET question = ?, answer = ?, updated_at = ? WHERE id = ?",
      [q, a, now, id]
    );
  } else {
    await db.execute(
      "INSERT INTO saved_answers (id, question, answer, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
      [newId(), q, a, now, now]
    );
  }
  bumpVersion();
}

export async function deleteSavedAnswer(id: string) {
  const db = await getDatabase();
  await db.execute("DELETE FROM saved_answers WHERE id = ?", [id]);
  bumpVersion();
}

// ---------------------------------------------------------------- search index

type IndexedChunk = {
  doc: string;
  content: string;
  tf: Map<string, number>;
  len: number;
};

type Index = {
  chunks: IndexedChunk[];
  df: Map<string, number>;
  avgLen: number;
  answers: { item: SavedAnswer; terms: Set<string> }[];
  answerDf: Map<string, number>;
};

let indexPromise: Promise<Index> | null = null;

function invalidateIndex() {
  indexPromise = null;
}

async function buildIndex(): Promise<Index> {
  const db = await getDatabase();
  const rows = await db.select<{ name: string; content: string }[]>(
    `SELECT d.name AS name, c.content AS content
       FROM knowledge_chunks c
       JOIN knowledge_documents d ON d.id = c.document_id
      WHERE d.enabled = 1`
  );
  const df = new Map<string, number>();
  let totalLen = 0;
  const chunks: IndexedChunk[] = rows.map((r) => {
    const terms = tokenize(r.content);
    const tf = new Map<string, number>();
    for (const t of terms) tf.set(t, (tf.get(t) || 0) + 1);
    for (const t of tf.keys()) df.set(t, (df.get(t) || 0) + 1);
    totalLen += terms.length;
    return { doc: r.name, content: r.content, tf, len: terms.length };
  });

  const saved = await listSavedAnswers();
  const answerDf = new Map<string, number>();
  const answers = saved.map((item) => {
    const terms = new Set(tokenize(item.question));
    for (const t of terms) answerDf.set(t, (answerDf.get(t) || 0) + 1);
    return { item, terms };
  });

  return {
    chunks,
    df,
    avgLen: chunks.length ? totalLen / chunks.length : 1,
    answers,
    answerDf,
  };
}

function getIndex(): Promise<Index> {
  if (!indexPromise) {
    indexPromise = buildIndex().catch((e) => {
      indexPromise = null;
      throw e;
    });
  }
  return indexPromise;
}

/** Warm the index in the background so the first question is instant. */
export function preloadKnowledge() {
  getIndex().catch(() => {});
}

function searchChunks(index: Index, query: string[], k: number) {
  const N = index.chunks.length;
  if (!N || !query.length) return [];
  const k1 = 1.4;
  const b = 0.75;
  const qTerms = [...new Set(query)];
  const scored: { chunk: IndexedChunk; score: number }[] = [];
  for (const chunk of index.chunks) {
    let score = 0;
    for (const t of qTerms) {
      const f = chunk.tf.get(t);
      if (!f) continue;
      const n = index.df.get(t) || 0;
      const idf = Math.log(1 + (N - n + 0.5) / (n + 0.5));
      score +=
        (idf * f * (k1 + 1)) /
        (f + k1 * (1 - b + (b * chunk.len) / index.avgLen));
    }
    if (score >= MIN_CHUNK_SCORE) scored.push({ chunk, score });
  }
  scored.sort((a, b2) => b2.score - a.score);
  return scored.slice(0, k);
}

/** IDF-weighted share of a saved question's terms that appear in the query. */
function matchSavedAnswers(index: Index, query: string[]) {
  const q = new Set(query);
  const N = Math.max(index.answers.length, 1);
  let best: { item: SavedAnswer; score: number } | null = null;
  const related: { item: SavedAnswer; score: number }[] = [];
  for (const { item, terms } of index.answers) {
    if (!terms.size) continue;
    let total = 0;
    let hit = 0;
    for (const t of terms) {
      const w = Math.log(1 + N / (index.answerDf.get(t) || 1)) + 0.5;
      total += w;
      if (q.has(t)) hit += w;
    }
    const score = total ? hit / total : 0;
    if (score >= SAVED_ANSWER_RELATED) related.push({ item, score });
    if (!best || score > best.score) best = { item, score };
  }
  related.sort((a, b) => b.score - a.score);
  return {
    strong: best && best.score >= SAVED_ANSWER_STRONG ? best.item : null,
    related: related.slice(0, 3).map((r) => r.item),
  };
}

export type KnowledgeContext = {
  /** Text to append to the system prompt (empty if nothing relevant). */
  prompt: string;
  /** A saved answer that clearly matches the question, shown instantly. */
  instantAnswer: SavedAnswer | null;
};

const EMPTY: KnowledgeContext = { prompt: "", instantAnswer: null };

export async function getKnowledgeContext(
  question: string
): Promise<KnowledgeContext> {
  if (!isKnowledgeEnabled() || !question?.trim()) return EMPTY;
  let index: Index;
  try {
    index = await getIndex();
  } catch {
    return EMPTY;
  }
  if (!index.chunks.length && !index.answers.length) return EMPTY;

  const terms = tokenize(question);
  if (!terms.length) return EMPTY;

  const { strong, related } = matchSavedAnswers(index, terms);
  const hits = searchChunks(index, terms, MAX_CONTEXT_CHUNKS);

  const sections: string[] = [];
  const answersForPrompt = strong
    ? [strong, ...related.filter((r) => r.id !== strong.id)]
    : related;
  if (answersForPrompt.length) {
    sections.push(
      "The user prepared these answers in advance. When one fits the question, base your reply on it and keep the user's wording and facts:\n" +
        answersForPrompt
          .map((a) => `Q: ${a.question}\nA: ${a.answer}`)
          .join("\n\n")
    );
  }
  if (hits.length) {
    sections.push(
      "Relevant excerpts from the user's own documents (resume, notes, files). Prefer these facts over general knowledge when they apply, and never invent details about the user:\n" +
        hits
          .map((h) => `[${h.chunk.doc}]\n${h.chunk.content}`)
          .join("\n\n---\n\n")
    );
  }

  if (strong) {
    sections.push(
      "The user's saved answer for this question is already displayed above your reply. Do not repeat it. Add only what is genuinely useful on top of it (a tailored detail, a likely follow-up), in at most 3 short bullets. If nothing useful can be added, reply with nothing."
    );
  }

  return {
    prompt: sections.length
      ? "\n\n### Personal knowledge\n" + sections.join("\n\n")
      : "",
    instantAnswer: strong,
  };
}
