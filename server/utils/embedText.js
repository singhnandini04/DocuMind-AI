// Purpose: Creates vector embeddings for document text.

const EMBEDDING_MODEL = "gemini-embedding-001";
const EMBEDDING_URL = `https://generativelanguage.googleapis.com/v1beta/models/${EMBEDDING_MODEL}:batchEmbedContents`;

// Must match the "numDimensions" set in the Atlas Vector Search
// index (vector_index) — changing this requires recreating the
// index, since vector dimensions can't be changed after creation.
const EMBEDDING_DIMENSIONS = 768;

// Gemini's batch endpoint caps requests per call. Splitting our
// own request list keeps us under that ceiling regardless of
// how many chunks a large multi-file upload produces.
const MAX_PER_BATCH = 100;

const embedBatch = async (texts, apiKey, taskType) => {
  const requests = texts.map((text) => ({
    model: `models/${EMBEDDING_MODEL}`,
    content: { parts: [{ text }] },
    taskType,
    outputDimensionality: EMBEDDING_DIMENSIONS,
  }));

  const response = await fetch(EMBEDDING_URL, {
    signal: AbortSignal.timeout(30000),
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey,
    },
    body: JSON.stringify({ requests }),
  });

  const data = await response.json();

  if (!response.ok) {
    console.error("[Embed] API error:", response.status);
    throw new Error(data.error?.message || "Gemini embedding request failed");
  }

  if (data.embeddings?.length !== texts.length ||
      data.embeddings.some(e => e.values?.length !== EMBEDDING_DIMENSIONS || !e.values.every(Number.isFinite))) {
    throw new Error("Incomplete embedding response");
  }
  return data.embeddings.map((e) => e.values);
};

// ── PUBLIC: embed an array of text chunks, preserving order ───
// Splits into MAX_PER_BATCH-sized groups, calls Gemini once per
// group, and flattens results back into one array whose index
// lines up exactly with the input `texts` array.
export const embedTexts = async (
  texts,
  apiKey,
  taskType = "RETRIEVAL_DOCUMENT"
) => {
  if (!texts || texts.length === 0) return [];

  const groups = [];
  for (let i = 0; i < texts.length; i += MAX_PER_BATCH) {
    groups.push(texts.slice(i, i + MAX_PER_BATCH));
  }

  const results = [];
  for (let i = 0; i < groups.length; i += 3) {
    const batch = await Promise.all(groups.slice(i, i + 3).map(group => embedBatch(group, apiKey, taskType)));
    results.push(...batch.flat());
  }
  return results;
};
