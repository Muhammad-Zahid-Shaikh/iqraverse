const express = require('express');
const multer = require('multer');
const path = require('path');
const { randomUUID: uuid } = require('crypto');
const { db } = require('../lib/db');
const { requireAuth } = require('../middleware/auth');
const { extractText, chunkText } = require('../lib/pdf');

const router = express.Router();
const upload = multer({ dest: path.join(__dirname, '..', '..', 'uploads') });

// Upload a book/syllabus/paper/thesis PDF. Text is extracted and chunked so
// the AI Teacher can retrieve the right passage instead of relying on
// memory (also avoids reproducing large verbatim spans of the source).
router.post('/upload', requireAuth, upload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No file uploaded (field name: file)' });
  const { title, author, language, level, subject, kind } = req.body;
  if (!title) return res.status(400).json({ error: 'title is required' });

  try {
    const text = await extractText(req.file.path);
    const rawChunks = chunkText(text);

    await db.read();
    const book = {
      id: uuid(),
      title,
      author: author || 'Unknown',
      language: language || 'English',
      level: level || 'Unspecified',
      subject: subject || 'General',
      kind: kind || 'book', // book | syllabus | paper | thesis | research
      uploadedBy: req.user.id,
      pages: rawChunks.length,
      createdAt: new Date().toISOString(),
    };
    db.data.books.push(book);
    rawChunks.forEach((text, index) => {
      db.data.chunks.push({ id: uuid(), bookId: book.id, index, text });
    });
    await db.write();

    res.status(201).json({ book, chunkCount: rawChunks.length });
  } catch (e) {
    res.status(500).json({ error: 'Failed to process PDF', detail: String(e.message || e) });
  }
});

router.get('/', async (req, res) => {
  await db.read();
  const { language, level, subject, kind } = req.query;
  let books = db.data.books;
  if (language) books = books.filter((b) => b.language === language);
  if (level) books = books.filter((b) => b.level === level);
  if (subject) books = books.filter((b) => b.subject === subject);
  if (kind) books = books.filter((b) => b.kind === kind);
  res.json(books);
});

router.get('/:id', async (req, res) => {
  await db.read();
  const book = db.data.books.find((b) => b.id === req.params.id);
  if (!book) return res.status(404).json({ error: 'Not found' });
  res.json(book);
});

module.exports = router;
