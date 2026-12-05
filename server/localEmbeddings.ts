/**
 * Pure local vectorization & cosine similarity module (zero external APIs).
 */

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'that', 'with', 'this', 'from', 'have', 'are', 'was',
  'were', 'will', 'would', 'could', 'should', 'into', 'about', 'their', 'they',
  'them', 'then', 'than', 'been', 'being', 'also', 'over', 'more', 'most',
  'some', 'such', 'only', 'very', 'just', 'your', 'our', 'can', 'has', 'had',
  'not', 'but', 'all', 'any', 'out', 'who', 'what', 'when', 'where', 'how',
  'its', 'across', 'through', 'during', 'before', 'after', 'between', 'using',
]);

function stem(word: string): string {
  if (word.length <= 4) return word;
  return word
    .replace(/(ing|tion|sion|ment|ness|ities|ity|ies|ied|ed|es|s)$/i, '')
    .trim() || word;
}

export function tokenize(text: string): string[] {
  const cleaned = text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) return [];

  const rawWords = cleaned
    .split(' ')
    .filter((w) => w.length > 2 && !STOP_WORDS.has(w))
    .map(stem);

  const tokens = [...rawWords];
  for (let i = 0; i < rawWords.length - 1; i++) {
    tokens.push(`${rawWords[i]}_${rawWords[i + 1]}`);
  }
  return tokens;
}

export function buildTermVector(text: string): Map<string, number> {
  const tokens = tokenize(text);
  const vec = new Map<string, number>();
  for (const token of tokens) {
    vec.set(token, (vec.get(token) ?? 0) + 1);
  }
  for (const [k, v] of vec.entries()) {
    vec.set(k, 1 + Math.log(v));
  }
  return vec;
}

export function cosineSimilarity(textA: string, textB: string): number {
  const vecA = buildTermVector(textA);
  const vecB = buildTermVector(textB);
  if (vecA.size === 0 || vecB.size === 0) return 0;

  let dot = 0;
  let normA = 0;
  let normB = 0;

  for (const [term, weightA] of vecA.entries()) {
    normA += weightA * weightA;
    const weightB = vecB.get(term);
    if (weightB !== undefined) {
      dot += weightA * weightB;
    }
  }
  for (const weightB of vecB.values()) {
    normB += weightB * weightB;
  }

  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (denom === 0) return 0;
  return Math.min(1, Math.max(0, dot / denom));
}

export function splitSentences(text: string): string[] {
  return text
    .replace(/\r\n/g, '\n')
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 18);
}

export function extractTopRelevantSentences(
  documentText: string,
  queryText: string,
  limit = 3
): Array<{ sentence: string; similarity: number }> {
  const sentences = splitSentences(documentText);
  const scored = sentences.map((sentence) => ({
    sentence,
    similarity: cosineSimilarity(sentence, queryText),
  }));
  scored.sort((a, b) => b.similarity - a.similarity);
  return scored.slice(0, limit);
}
