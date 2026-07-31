// db.js
// Real Postgres persistence via the `pg` package — plain SQL, no ORM binary
// downloads required, so it works reliably in any deployment environment.
// Requires DATABASE_URL in the environment (Railway's Postgres plugin sets
// this automatically once added and referenced by this service).

const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');

if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL is not set. Add a Postgres database and set this env var before starting the server.');
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL.includes('localhost') ? false : { rejectUnauthorized: false },
});

async function query(text, params) {
  return pool.query(text, params);
}

const DEFAULT_PLANS = [
  { name: 'Student', price: 4.99, profileLimit: 1 },
  { name: 'Family', price: 11.99, profileLimit: 4 },
  { name: 'School', price: 49, profileLimit: 50 },
];

async function initDb() {
  const schema = fs.readFileSync(path.join(__dirname, '..', '..', 'sql', 'schema.sql'), 'utf-8');
  await pool.query(schema);

  for (const p of DEFAULT_PLANS) {
    await pool.query(
      `INSERT INTO plans (name, price, profile_limit) VALUES ($1, $2, $3)
       ON CONFLICT (name) DO NOTHING`,
      [p.name, p.price, p.profileLimit]
    );
  }

  const { rows } = await pool.query(`SELECT id FROM books WHERE is_demo = TRUE LIMIT 1`);
  if (rows.length === 0) {
    const bookId = 'demo-book-photosynthesis';
    await pool.query(
      `INSERT INTO books (id, title, author, language, level, subject, kind, is_demo)
       VALUES ($1, $2, $3, $4, $5, $6, $7, TRUE)
       ON CONFLICT (id) DO NOTHING`,
      [bookId, 'Biology Sampler — Photosynthesis', 'IQRAVERSE Editorial', 'English', 'Middle (Grade 6–8)', 'Biology', 'book']
    );
    await pool.query(
      `INSERT INTO book_chunks (id, book_id, idx, text) VALUES ($1, $2, 0, $3)
       ON CONFLICT (id) DO NOTHING`,
      ['demo-chunk-1', bookId,
        'Photosynthesis is the process by which green plants convert light energy into chemical energy stored in glucose. It takes place mainly in the chloroplasts of leaf cells, using a green pigment called chlorophyll. The overall reaction can be summarised as: carbon dioxide plus water, in the presence of sunlight, produces glucose and oxygen. Photosynthesis occurs in two stages: the light-dependent reactions, which happen in the thylakoid membranes, and the light-independent reactions (the Calvin cycle), which occur in the stroma.']
    );
  }

  const curriculumCount = await pool.query(`SELECT COUNT(*) FROM curriculum_topics`);
  if (Number(curriculumCount.rows[0].count) === 0) {
    const grade5 = [
      ['English Grammar', ['Parts of speech: nouns, pronouns, verbs', 'Tenses: past, present, future', 'Sentence types: statements, questions, commands', 'Punctuation basics', 'Adjectives and adverbs', 'Subject-verb agreement']],
      ['Mathematics', ['Fractions and decimals', 'Basic geometry: shapes and angles', 'Measurement: length, weight, time', 'Multiplication and division', 'Simple word problems', 'Data handling: bar graphs and tables']],
      ['Social Studies', ["Pakistan's provinces and capitals", 'Map reading skills', 'Our community and citizenship', 'Natural resources of Pakistan', 'Major rivers and mountains', 'National days and symbols']],
      ['Islamic Studies', ['The six Kalimas', 'Stories of the Prophets (Seerah)', 'Basic Fiqh: wudu and salah', 'Akhlaq: honesty, respect, kindness', "The Quran's revelation", 'Duas for daily life']],
    ];
    for (const [subject, topics] of grade5) {
      for (let i = 0; i < topics.length; i++) {
        await pool.query(
          `INSERT INTO curriculum_topics (id, grade, subject, topic, order_index) VALUES ($1, 5, $2, $3, $4)
           ON CONFLICT (id) DO NOTHING`,
          [`g5-${subject.toLowerCase().replace(/\s+/g, '-')}-${i}`, subject, topics[i], i]
        );
      }
    }
  }
}

module.exports = { pool, query, initDb };
