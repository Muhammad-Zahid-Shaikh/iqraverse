const express = require('express');
const { randomUUID: uuid } = require('crypto');
const { query } = require('../lib/db');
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
      await query(
        `INSERT INTO learning_paths (id, profile_id, goal, stages_json) VALUES ($1, $2, $3, $4)`,
        [uuid(), profileId, goal, JSON.stringify(parsed.stages)]
      );
    }
    res.json({ goal, level, stages: parsed.stages });
  } catch (e) {
    console.error('[path.js]', e);
    res.status(502).json({ error: 'Could not generate learning path', detail: String(e.message || e) });
  }
});

router.get('/history/:profileId', async (req, res) => {
  const { rows } = await query('SELECT * FROM learning_paths WHERE profile_id = $1 ORDER BY created_at DESC', [req.params.profileId]);
  res.json(rows.map((r) => ({ id: r.id, profileId: r.profile_id, goal: r.goal, stages: JSON.parse(r.stages_json), createdAt: r.created_at })));
});

module.exports = router;
