const express = require('express');
const { randomUUID: uuid } = require('crypto');
const { query } = require('../lib/db');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

function toPlanObject(rows) {
  const out = {};
  rows.forEach((r) => { out[r.name] = { price: Number(r.price), profileLimit: r.profile_limit }; });
  return out;
}

router.get('/plans', async (req, res) => {
  const { rows } = await query('SELECT * FROM plans');
  res.json(toPlanObject(rows));
});

// Shaped exactly like a Stripe Checkout confirmation handler would be —
// swap the body of this route for `stripe.subscriptions.create(...)` plus a
// webhook listener for `invoice.paid` / `customer.subscription.deleted`.
router.post('/subscribe', requireAuth, async (req, res) => {
  const { plan } = req.body;
  const planRow = await query('SELECT * FROM plans WHERE name = $1', [plan]);
  if (!planRow.rows.length) return res.status(400).json({ error: 'Unknown plan' });

  await query(`UPDATE subscriptions SET status = 'cancelled' WHERE user_id = $1 AND status = 'active'`, [req.user.id]);

  const id = uuid();
  const { rows } = await query(
    `INSERT INTO subscriptions (id, user_id, plan, status) VALUES ($1, $2, $3, 'active') RETURNING *`,
    [id, req.user.id, plan]
  );
  const s = rows[0];
  res.status(201).json({ id: s.id, userId: s.user_id, plan: s.plan, status: s.status, createdAt: s.created_at });
});

router.get('/me', requireAuth, async (req, res) => {
  const { rows } = await query(`SELECT * FROM subscriptions WHERE user_id = $1 AND status = 'active' LIMIT 1`, [req.user.id]);
  const s = rows[0];
  res.json(s ? { id: s.id, userId: s.user_id, plan: s.plan, status: s.status, createdAt: s.created_at } : null);
});

module.exports = router;
