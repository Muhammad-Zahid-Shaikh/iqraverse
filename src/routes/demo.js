// demo.js
// The public, no-signup "try it free" experience. This is deliberately
// generous enough to feel like the real product — full AI Teacher answers,
// a real quiz, a real learning path — but capped per visitor so it can't be
// used as a free substitute for a subscription. Hitting a cap returns a
// clear, friendly upgrade prompt instead of a dead end.

const express = require('express');
const { db } = require('../lib/db');
const { askClaude } = require('../lib/claude');
const { checkLimit } = require('../lib/rateLimit');
const { scoreChunks } = require('../lib/pdf');

const router = express.Router();

// Tune these based on real conversion data once you're live. Generous
// enough that a genuinely curious visitor completes the "aha" moment;
// capped enough that it can't replace a real account.
const LIMITS = { ask: 6, exam: 2, path: 1 };
const WINDOW_MS = 24 * 60 * 60 * 1000; // per day, per IP

function gate(req, res, kind) {
  const key = `${kind}:${req.ip || 'anon'}`;
  const r = checkLimit(key, LIMITS[kind], WINDOW_MS);
  if (!r.allowed) {
    res.status(429).json({
      error: `You've used today's free demo limit for this feature. Create a free account to keep going — everything you tried here works without limits once you're signed up.`,
      upgrade: true,
    });
    return null;
  }
  return r;
}

function stripFences(s) {
  return s.replace(/```json/gi, '').replace(/```/g, '').trim();
}

router.post('/ask', async (req, res) => {
  const r = gate(req, res, 'ask');
  if (!r) return;
  const { message, level = 'Middle (Grade 6–8)', language = 'English' } = req.body;
  if (!message) return res.status(400).json({ error: 'message is required' });

  await db.read();
  const demoBook = db.data.books.find((b) => b.isDemo);
  let context = '';
  if (demoBook) {
    const chunks = db.data.chunks.filter((c) => c.bookId === demoBook.id);
    const relevant = scoreChunks(chunks, message, 3);
    context = relevant.map((c) => c.text).join('\n---\n');
  }

  const system = [
    `You are Ustaad, the AI Teacher inside IQRAVERSE AI. This is a FREE DEMO for a prospective customer who has not signed up yet — make this answer genuinely excellent, since it's their first impression of the product.`,
    `Calibrate to stage "${level}", respond in ${language}.`,
    demoBook && context ? `A sample book, "${demoBook.title}", is loaded for this demo. Ground your answer in this excerpt where relevant: ${context}` : '',
    `Keep it focused and concrete, and end with one short comprehension question.`,
  ].filter(Boolean).join('\n');

  try {
    const reply = await askClaude({ system, messages: [{ role: 'user', content: message }] });
    res.json({ reply, remaining: r.remaining, demoBook: demoBook ? demoBook.title : null });
  } catch (e) {
    console.error('[' + __filename + ']', e);
    res.status(502).json({ error: 'The demo teacher is unavailable right now — please try again shortly.' });
  }
});

router.post('/exam', async (req, res) => {
  const r = gate(req, res, 'exam');
  if (!r) return;
  const { topic = 'Photosynthesis', level = 'Middle (Grade 6–8)' } = req.body;

  const system = `You are the exam-setter inside IQRAVERSE AI (free demo — make this genuinely impressive). Respond ONLY with valid JSON, no markdown fences, in exactly this shape: {"questions":[{"question":"...","options":["...","...","...","..."],"correctIndex":0,"explanation":"one short sentence"}]}. Create exactly 3 well-written questions on the topic, calibrated to the stage, 4 options each.`;

  try {
    const raw = await askClaude({ system, messages: [{ role: 'user', content: `Topic: ${topic}. Stage: ${level}.` }] });
    const parsed = JSON.parse(stripFences(raw));
    res.json({ questions: parsed.questions, remaining: r.remaining });
  } catch (e) {
    console.error('[' + __filename + ']', e);
    res.status(502).json({ error: 'The demo quiz generator is unavailable right now — please try again shortly.' });
  }
});

router.post('/path', async (req, res) => {
  const r = gate(req, res, 'path');
  if (!r) return;
  const { goal = 'Become a doctor', level = 'Middle (Grade 6–8)' } = req.body;

  const system = `You are the learning-path architect inside IQRAVERSE AI (free demo — make this genuinely impressive). Respond ONLY with valid JSON, no markdown fences, in exactly this shape: {"stages":[{"stage":"short stage name","focus":["item1","item2","item3"],"note":"one short sentence"}]}. Exactly 4 stages, ordered chronologically.`;

  try {
    const raw = await askClaude({ system, messages: [{ role: 'user', content: `Current stage: ${level}. Goal: ${goal}` }] });
    const parsed = JSON.parse(stripFences(raw));
    res.json({ stages: parsed.stages, remaining: r.remaining });
  } catch (e) {
    console.error('[' + __filename + ']', e);
    res.status(502).json({ error: 'The demo path generator is unavailable right now — please try again shortly.' });
  }
});

module.exports = router;
