const express = require('express');
const bcrypt = require('bcryptjs');
const { randomUUID: uuid } = require('crypto');
const { query } = require('../lib/db');
const { signToken, requireAuth } = require('../middleware/auth');

const router = express.Router();

function toPublicUser(row) {
  return {
    id: row.id, name: row.name, email: row.email, country: row.country,
    role: row.role, parentVerified: row.parent_verified, createdAt: row.created_at,
  };
}

// Parent/guardian sign-up. Minors never create their own account or upload ID —
// see the platform notes on COPPA/GDPR-K compliance in README.md.
router.post('/signup', async (req, res) => {
  const { name, email, password, country, recoveryPhrase } = req.body;
  if (!name || !email || !password) return res.status(400).json({ error: 'name, email, password are required' });
  if (!recoveryPhrase || recoveryPhrase.length < 4) return res.status(400).json({ error: 'A recovery phrase (at least 4 characters) is required — it lets you reset your password later without email.' });

  const existing = await query('SELECT id FROM users WHERE email = $1', [email]);
  if (existing.rows.length) return res.status(409).json({ error: 'An account with this email already exists' });

  const passwordHash = await bcrypt.hash(password, 10);
  const recoveryHash = await bcrypt.hash(recoveryPhrase, 10);
  const id = uuid();
  const { rows } = await query(
    `INSERT INTO users (id, name, email, password_hash, country, role, parent_verified, recovery_phrase_hash)
     VALUES ($1, $2, $3, $4, $5, 'parent', FALSE, $6) RETURNING *`,
    [id, name, email, passwordHash, country || null, recoveryHash]
  );
  const token = signToken({ id, email, role: 'parent' });
  res.status(201).json({ token, user: toPublicUser(rows[0]) });
});

router.post('/login', async (req, res) => {
  const { email, password } = req.body;
  const { rows } = await query('SELECT * FROM users WHERE email = $1', [email]);
  const user = rows[0];
  if (!user) return res.status(401).json({ error: 'Invalid email or password' });
  const ok = await bcrypt.compare(password, user.password_hash);
  if (!ok) return res.status(401).json({ error: 'Invalid email or password' });
  const token = signToken({ id: user.id, email: user.email, role: user.role });
  res.json({ token, user: toPublicUser(user) });
});

// Self-service password reset using the recovery phrase set at signup —
// no email service required. Accounts created before this feature existed
// (or via admin bootstrap) have no recovery phrase set; those users need
// an admin to reset their password instead (Admin panel → Users).
router.post('/forgot-password', async (req, res) => {
  const { email, recoveryPhrase, newPassword } = req.body;
  if (!email || !recoveryPhrase || !newPassword) return res.status(400).json({ error: 'email, recoveryPhrase, and newPassword are required' });
  if (newPassword.length < 6) return res.status(400).json({ error: 'newPassword must be at least 6 characters' });

  const { rows } = await query('SELECT * FROM users WHERE email = $1', [email]);
  const user = rows[0];
  if (!user || !user.recovery_phrase_hash) {
    return res.status(400).json({ error: 'No recovery phrase is set for this account. Ask an admin to reset your password instead.' });
  }
  const ok = await bcrypt.compare(recoveryPhrase, user.recovery_phrase_hash);
  if (!ok) return res.status(401).json({ error: 'That recovery phrase is incorrect.' });

  const passwordHash = await bcrypt.hash(newPassword, 10);
  await query('UPDATE users SET password_hash = $1 WHERE id = $2', [passwordHash, user.id]);
  res.json({ ok: true, message: 'Password reset. You can log in now.' });
});

// Lightweight parent verification (stand-in for Persona/Onfido/Stripe Identity).
router.post('/verify-parent', requireAuth, async (req, res) => {
  const { rows } = await query(
    `UPDATE users SET parent_verified = TRUE WHERE id = $1 RETURNING *`,
    [req.user.id]
  );
  if (!rows.length) return res.status(404).json({ error: 'User not found' });
  res.json({ ok: true, user: toPublicUser(rows[0]) });
});

// Create a child learner profile under the verified parent account.
router.post('/profiles', requireAuth, async (req, res) => {
  const { name, level, language } = req.body;
  if (!name || !level) return res.status(400).json({ error: 'name and level are required' });

  const parentResult = await query('SELECT * FROM users WHERE id = $1', [req.user.id]);
  const parent = parentResult.rows[0];
  if (!parent) return res.status(404).json({ error: 'Parent not found' });
  if (!parent.parent_verified) return res.status(403).json({ error: 'Parent verification required before adding a learner profile' });

  const id = uuid();
  const { rows } = await query(
    `INSERT INTO profiles (id, parent_id, name, level, language) VALUES ($1, $2, $3, $4, $5) RETURNING *`,
    [id, parent.id, name, level, language || 'English']
  );
  const p = rows[0];
  res.status(201).json({ id: p.id, parentId: p.parent_id, name: p.name, level: p.level, language: p.language, createdAt: p.created_at });
});

router.get('/profiles', requireAuth, async (req, res) => {
  const { rows } = await query('SELECT * FROM profiles WHERE parent_id = $1 ORDER BY created_at', [req.user.id]);
  res.json(rows.map((p) => ({ id: p.id, parentId: p.parent_id, name: p.name, level: p.level, language: p.language, createdAt: p.created_at })));
});

module.exports = router;
