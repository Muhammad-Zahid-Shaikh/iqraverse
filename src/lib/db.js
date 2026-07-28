// db.js
// Demo persistence: a plain JSON file on disk, read/written with Node's
// built-in fs module. (Earlier version used the `lowdb` package, but its
// recent releases are ESM-only and broke under `require()` on Node 18 —
// this dependency-free version avoids that class of problem entirely.)
// In production this file is replaced by Prisma + Postgres — see
// prisma/schema.prisma in this same repo for the schema this mirrors.

const fs = require('fs');
const fsp = fs.promises;
const path = require('path');

const file = path.join(__dirname, '..', '..', 'data.json');

const defaultData = {
  users: [],        // parents/admins: {id, name, email, passwordHash, role, createdAt}
  profiles: [],      // child learner profiles: {id, parentId, name, level, language}
  books: [],         // {id, title, author, language, level, subject, uploadedBy, createdAt}
  chunks: [],        // {id, bookId, index, text}
  subscriptions: [], // {id, userId, plan, status, createdAt}
  quizAttempts: [],  // {id, profileId, topic, level, score, total, createdAt}
  learningPaths: [], // {id, profileId, goal, stages, createdAt}
  plans: {           // editable from the admin panel — read by routes/subscriptions.js
    Student: { price: 4.99, profileLimit: 1 },
    Family: { price: 11.99, profileLimit: 4 },
    School: { price: 49, profileLimit: 50 },
  },
};

const db = { data: null };

db.read = async function read() {
  try {
    const raw = await fsp.readFile(file, 'utf-8');
    db.data = JSON.parse(raw);
  } catch (e) {
    // File doesn't exist yet (first run) — start from defaults.
    db.data = JSON.parse(JSON.stringify(defaultData));
  }
};

db.write = async function write() {
  await fsp.writeFile(file, JSON.stringify(db.data, null, 2));
};

async function initDb() {
  await db.read();
  db.data ||= JSON.parse(JSON.stringify(defaultData));
  db.data.plans ||= defaultData.plans;
  db.data.users ||= [];
  db.data.profiles ||= [];
  db.data.books ||= [];
  db.data.chunks ||= [];
  db.data.subscriptions ||= [];
  db.data.quizAttempts ||= [];
  db.data.learningPaths ||= [];

  // Seed one sample book so the no-signup demo has something real to teach
  // from on day one. Original short text written for this demo — not a
  // copyrighted excerpt.
  if (!db.data.books.some((b) => b.isDemo)) {
    const bookId = 'demo-book-photosynthesis';
    db.data.books.push({
      id: bookId,
      title: 'Biology Sampler — Photosynthesis',
      author: 'IQRAVERSE Editorial',
      language: 'English',
      level: 'Middle (Grade 6–8)',
      subject: 'Biology',
      kind: 'book',
      uploadedBy: 'system',
      isDemo: true,
      createdAt: new Date().toISOString(),
    });
    db.data.chunks.push({
      id: 'demo-chunk-1',
      bookId,
      index: 0,
      text: 'Photosynthesis is the process by which green plants convert light energy into chemical energy stored in glucose. It takes place mainly in the chloroplasts of leaf cells, using a green pigment called chlorophyll. The overall reaction can be summarised as: carbon dioxide plus water, in the presence of sunlight, produces glucose and oxygen. Photosynthesis occurs in two stages: the light-dependent reactions, which happen in the thylakoid membranes, and the light-independent reactions (the Calvin cycle), which occur in the stroma.',
    });
  }

  await db.write();
}

module.exports = { db, initDb };
