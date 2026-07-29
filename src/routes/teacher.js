const express = require('express');
const { randomUUID: uuid } = require('crypto');
const { db } = require('../lib/db');
const { requireAuth } = require('../middleware/auth');
const { askClaude } = require('../lib/claude');
const { scoreChunks } = require('../lib/pdf');

const router = express.Router();

router.post('/ask', requireAuth, async (req, res) => {
  const { profileId, message, level, language, subject, bookId } = req.body;
  if (!message || !level) return res.status(400).json({ error: 'message and level are required' });

  await db.read();

  let context = '';
  let book = null;
  if (bookId) {
    book = db.data.books.find((b) => b.id === bookId);
    const chunks = db.data.chunks.filter((c) => c.bookId === bookId);
    const relevant = scoreChunks(chunks, message, 3);
    if (relevant.length) {
      context = relevant.map((c) => c.text).join('\n---\n');
    }
  }

  const system = [
    `You are Ustaad, the AI Teacher inside IQRAVERSE AI.`,
    `The learner's stage is "${level}"${subject ? ` and their subject focus is "${subject}"` : ''}.`,
    `Respond primarily in ${language || 'English'}.`,
    `Calibrate vocabulary and depth exactly to this stage: simple and warm for young learners, rigorous and technical for advanced ones.`,
    book ? `The learner is reading "${book.title}" by ${book.author}. Use the excerpt below as your source of truth about the book's content — do not invent plot or facts beyond it, and never quote more than a short phrase verbatim; explain and paraphrase in your own words instead.` : '',
    context ? `--- Excerpt from the book ---\n${context}\n--- end excerpt ---` : '',
    `Keep answers focused, use a concrete example when helpful, and end with a short comprehension question when appropriate.`,
  ].filter(Boolean).join('\n');

  try {
    const reply = await askClaude({ system, messages: [{ role: 'user', content: message }] });
    res.json({ reply, usedBook: book ? { id: book.id, title: book.title } : null, contextChunks: context ? 3 : 0 });
  } catch (e) {
    console.error('[' + __filename + ']', e);
    res.status(502).json({ error: 'AI Teacher is unavailable right now', detail: String(e.message || e) });
  }
});

module.exports = router;
