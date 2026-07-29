const express = require('express');
const { randomUUID: uuid } = require('crypto');
const { db } = require('../lib/db');
const { requireAuth } = require('../middleware/auth');
const { askClaude } = require('../lib/claude');

const router = express.Router();

function stripFences(s) {
  return s.replace(/```json/gi, '').replace(/```/g, '').trim();
}

router.post('/generate', requireAuth, async (req, res) => {
  const { topic, level, count = 5 } = req.body;
  if (!topic || !level) return res.status(400).json({ error: 'topic and level are required' });

  const system = `You are the exam-setter inside IQRAVERSE AI. Respond ONLY with valid JSON, no markdown fences, in exactly this shape: {"questions":[{"question":"...","options":["...","...","...","..."],"correctIndex":0,"explanation":"one short sentence"}]}. Create exactly ${count} questions on the given topic, calibrated to the given stage, exactly 4 options each, correctIndex is 0-based.`;

  try {
    const raw = await askClaude({ system, messages: [{ role: 'user', content: `Topic: ${topic}. Stage: ${level}.` }] });
    const parsed = JSON.parse(stripFences(raw));
    res.json({ topic, level, questions: parsed.questions });
  } catch (e) {
    console.error('[' + __filename + ']', e);
    res.status(502).json({ error: 'Could not generate quiz', detail: String(e.message || e) });
  }
});

router.post('/submit', requireAuth, async (req, res) => {
  const { profileId, topic, level, answers } = req.body; // answers: [{question, correct: bool}]
  if (!profileId || !answers) return res.status(400).json({ error: 'profileId and answers are required' });

  await db.read();
  const score = answers.filter((a) => a.correct).length;
  const attempt = { id: uuid(), profileId, topic, level, score, total: answers.length, createdAt: new Date().toISOString() };
  db.data.quizAttempts.push(attempt);
  await db.write();

  const missed = answers.filter((a) => !a.correct).map((a) => a.question);
  const system = `You are an encouraging AI teacher inside IQRAVERSE AI. Given quiz results, write 2 to 3 short sentences of feedback plus one concrete next step. Plain text only, no markdown.`;
  const summary = `Stage: ${level}. Topic: ${topic}. Score: ${score} out of ${answers.length}. Missed: ${missed.length ? missed.join(' | ') : 'none'}.`;

  try {
    const feedback = await askClaude({ system, messages: [{ role: 'user', content: summary }] });
    res.json({ attempt, feedback });
  } catch (e) {
    res.json({ attempt, feedback: missed.length ? 'Review the missed topics above and try another quiz.' : 'Excellent work.' });
  }
});

router.get('/history/:profileId', async (req, res) => {
  await db.read();
  res.json(db.data.quizAttempts.filter((a) => a.profileId === req.params.profileId));
});

module.exports = router;
