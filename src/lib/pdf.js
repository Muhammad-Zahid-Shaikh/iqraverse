// pdf.js
// Extracts text from an uploaded PDF and splits it into retrievable chunks.
// In production, swap the naive `scoreChunks` keyword match below for real
// vector search (pgvector / Pinecone / Weaviate) with embeddings — this
// version keeps the demo dependency-free and fully offline-testable.

const fs = require('fs');
const pdf = require('pdf-parse');

async function extractText(filePath) {
  const buffer = fs.readFileSync(filePath);
  const data = await pdf(buffer);
  return data.text;
}

function chunkText(text, chunkSize = 1200) {
  const clean = text.replace(/\s+/g, ' ').trim();
  const chunks = [];
  for (let i = 0; i < clean.length; i += chunkSize) {
    chunks.push(clean.slice(i, i + chunkSize));
  }
  return chunks;
}

// Naive keyword-overlap retrieval — a stand-in for embedding similarity search.
function scoreChunks(chunks, query, topK = 3) {
  const terms = query.toLowerCase().split(/\W+/).filter((t) => t.length > 2);
  const scored = chunks.map((c) => {
    const lower = c.text.toLowerCase();
    const score = terms.reduce((s, t) => s + (lower.includes(t) ? 1 : 0), 0);
    return { ...c, score };
  });
  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, topK)
    .filter((c) => c.score > 0);
}

module.exports = { extractText, chunkText, scoreChunks };
