const express = require('express');
const { randomUUID: uuid } = require('crypto');
const { db } = require('../lib/db');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

router.get('/plans', async (req, res) => {
  await db.read();
  res.json(db.data.plans);
});

// Shaped exactly like a Stripe Checkout confirmation handler would be —
// swap the body of this route for `stripe.subscriptions.create(...)` plus a
// webhook listener for `invoice.paid` / `customer.subscription.deleted`.
router.post('/subscribe', requireAuth, async (req, res) => {
  const { plan } = req.body;
  await db.read();
  if (!db.data.plans[plan]) return res.status(400).json({ error: 'Unknown plan' });

  const existing = db.data.subscriptions.find((s) => s.userId === req.user.id && s.status === 'active');
  if (existing) existing.status = 'cancelled';

  const sub = {
    id: uuid(),
    userId: req.user.id,
    plan,
    status: 'active',
    createdAt: new Date().toISOString(),
  };
  db.data.subscriptions.push(sub);
  await db.write();
  res.status(201).json(sub);
});

router.get('/me', requireAuth, async (req, res) => {
  await db.read();
  const sub = db.data.subscriptions.find((s) => s.userId === req.user.id && s.status === 'active');
  res.json(sub || null);
});

module.exports = router;
