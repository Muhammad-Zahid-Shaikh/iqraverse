const express = require('express');
const { query } = require('../lib/db');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

// Returns topics grouped by subject for a given grade, e.g. GET /api/curriculum/5
router.get('/:grade', requireAuth, async (req, res) => {
  const grade = Number(req.params.grade);
  if (!grade) return res.status(400).json({ error: 'Invalid grade' });

  const { rows } = await query(
    'SELECT subject, topic, order_index FROM curriculum_topics WHERE grade = $1 ORDER BY subject, order_index',
    [grade]
  );

  const bySubject = {};
  rows.forEach((r) => {
    bySubject[r.subject] = bySubject[r.subject] || [];
    bySubject[r.subject].push(r.topic);
  });

  res.json({ grade, subjects: bySubject });
});

module.exports = router;
