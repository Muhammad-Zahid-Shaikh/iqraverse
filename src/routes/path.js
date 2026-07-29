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
  const { profileId, level, goal } = req.body;
  if (!level || !goal) return res.status(400).json({ error: 'level and goal are required' });

  const system = `You are the learning-path architect inside IQRAVERSE AI. Respond ONLY with valid JSON, no markdown fences, no commentary, in exactly this shape: {"stages":[{"stage":"short stage name","focus":["item1","item2","item3"],"note":"one short sentence on why this stage matters"}]}. Include 4 to 6 stages, ordered chronologically.`;

  try {
    const raw = await askClaude({ system, messages: [{ role: 'user', content: `Current stage: ${level}. Goal: ${goal}` }] });
    const parsed = JSON.parse(stripFences(raw));

    if (profileId) {
      await db.read();
      db.data.learningPaths.push({ id: uuid(), profileId, goal, stages: parsed.stages, createdAt: new Date().toISOString() });
      await db.write();
    }
    res.json({ goal, level, stages: parsed.stages });
  } catch (e) {
    console.error('[' + __filename + ']', e);
    res.status(502).json({ error: 'Could not generate learning path', detail: String(e.message || e) });
  }
});

router.get('/history/:profileId', async (req, res) => {
  await db.read();
  res.json(db.data.learningPaths.filter((p) => p.profileId === req.params.profileId));
});

module.exports = router;
