const express = require('express');
const multer = require('multer');
const path = require('path');
const { randomUUID: uuid } = require('crypto');
const { query } = require('../lib/db');
const { requireAuth } = require('../middleware/auth');
const { extractText, chunkText } = require('../lib/pdf');

const router = express.Router();
const upload = multer({ dest: path.join(__dirname, '..', '..', 'uploads') });

function toBook(row, chunkCount) {
  return {
    id: row.id, title: row.title, author: row.author, language: row.language,
    level: row.level, subject: row.subject, kind: row.kind, isDemo: row.is_demo,
    uploadedBy: row.uploaded_by_id, pages: chunkCount, createdAt: row.created_at,
  };
}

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

    const bookId = uuid();
    await query(
      `INSERT INTO books (id, title, author, language, level, subject, kind, uploaded_by_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [bookId, title, author || 'Unknown', language || 'English', level || 'Unspecified', subject || 'General', kind || 'book', req.user.id]
    );
    for (let i = 0; i < rawChunks.length; i++) {
      await query(
        `INSERT INTO book_chunks (id, book_id, idx, text) VALUES ($1, $2, $3, $4)`,
        [uuid(), bookId, i, rawChunks[i]]
      );
    }

    const { rows } = await query('SELECT * FROM books WHERE id = $1', [bookId]);
    res.status(201).json({ book: toBook(rows[0], rawChunks.length), chunkCount: rawChunks.length });
  } catch (e) {
    console.error('[books.js]', e);
    res.status(500).json({ error: 'Failed to process PDF', detail: String(e.message || e) });
  }
});

router.get('/', async (req, res) => {
  const { language, level, subject, kind } = req.query;
  const clauses = [];
  const params = [];
  if (language) { params.push(language); clauses.push(`language = $${params.length}`); }
  if (level) { params.push(level); clauses.push(`level = $${params.length}`); }
  if (subject) { params.push(subject); clauses.push(`subject = $${params.length}`); }
  if (kind) { params.push(kind); clauses.push(`kind = $${params.length}`); }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const { rows } = await query(`SELECT * FROM books ${where} ORDER BY created_at DESC`, params);
  res.json(rows.map((r) => toBook(r, null)));
});

router.get('/:id', async (req, res) => {
  const { rows } = await query('SELECT * FROM books WHERE id = $1', [req.params.id]);
  if (!rows.length) return res.status(404).json({ error: 'Not found' });
  res.json(toBook(rows[0], null));
});

module.exports = router;
