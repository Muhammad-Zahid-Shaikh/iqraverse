const express = require('express');
const bcrypt = require('bcryptjs');
const { randomUUID: uuid } = require('crypto');
const { db } = require('../lib/db');
const { signToken, requireAuth } = require('../middleware/auth');

const router = express.Router();

// Parent/guardian sign-up. Minors never create their own account or upload ID —
// see the platform notes on COPPA/GDPR-K compliance in README.md.
router.post('/signup', async (req, res) => {
  const { name, email, password, country } = req.body;
  if (!name || !email || !password) return res.status(400).json({ error: 'name, email, password are required' });

  await db.read();
  if (db.data.users.find((u) => u.email === email)) {
    return res.status(409).json({ error: 'An account with this email already exists' });
  }
  const passwordHash = await bcrypt.hash(password, 10);
  const user = {
    id: uuid(),
    name,
    email,
    country: country || null,
    passwordHash,
    role: 'parent',
    parentVerified: false, // set true once a lightweight identity/payment check clears
    createdAt: new Date().toISOString(),
  };
  db.data.users.push(user);
  await db.write();

  const token = signToken(user);
  res.status(201).json({ token, user: publicUser(user) });
});

router.post('/login', async (req, res) => {
  const { email, password } = req.body;
  await db.read();
  const user = db.data.users.find((u) => u.email === email);
  if (!user) return res.status(401).json({ error: 'Invalid email or password' });
  const ok = await bcrypt.compare(password, user.passwordHash);
  if (!ok) return res.status(401).json({ error: 'Invalid email or password' });
  const token = signToken(user);
  res.json({ token, user: publicUser(user) });
});

// Lightweight parent verification (stand-in for Persona/Onfido/Stripe Identity).
router.post('/verify-parent', requireAuth, async (req, res) => {
  await db.read();
  const user = db.data.users.find((u) => u.id === req.user.id);
  if (!user) return res.status(404).json({ error: 'User not found' });
  user.parentVerified = true; // in production: only set this from the vendor's webhook
  await db.write();
  res.json({ ok: true, user: publicUser(user) });
});

// Create a child learner profile under the verified parent account.
router.post('/profiles', requireAuth, async (req, res) => {
  const { name, level, language } = req.body;
  if (!name || !level) return res.status(400).json({ error: 'name and level are required' });
  await db.read();
  const parent = db.data.users.find((u) => u.id === req.user.id);
  if (!parent) return res.status(404).json({ error: 'Parent not found' });
  if (!parent.parentVerified) return res.status(403).json({ error: 'Parent verification required before adding a learner profile' });

  const profile = { id: uuid(), parentId: parent.id, name, level, language: language || 'English', createdAt: new Date().toISOString() };
  db.data.profiles.push(profile);
  await db.write();
  res.status(201).json(profile);
});

router.get('/profiles', requireAuth, async (req, res) => {
  await db.read();
  res.json(db.data.profiles.filter((p) => p.parentId === req.user.id));
});

function publicUser(u) {
  const { passwordHash, ...rest } = u;
  return rest;
}

module.exports = router;
