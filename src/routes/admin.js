const express = require('express');
const bcrypt = require('bcryptjs');
const { randomUUID: uuid } = require('crypto');
const fs = require('fs');
const path = require('path');
const { query } = require('../lib/db');
const { requireAuth, requireAdmin } = require('../middleware/auth');

const router = express.Router();

// One-time setup: create the very first admin account.
// Requires ADMIN_BOOTSTRAP_SECRET from .env — this is how you get admin
// access without any admin already existing to grant it to you.
// This route refuses to run again once at least one admin exists.
router.post('/bootstrap', async (req, res) => {
  const { name, email, password, secret } = req.body;
  if (!secret || secret !== process.env.ADMIN_BOOTSTRAP_SECRET) {
    return res.status(403).json({ error: 'Invalid or missing bootstrap secret' });
  }
  const existingAdmin = await query(`SELECT id FROM users WHERE role = 'admin' LIMIT 1`);
  if (existingAdmin.rows.length) {
    return res.status(409).json({ error: 'An admin account already exists. Use /api/admin/promote instead.' });
  }
  if (!name || !email || !password) return res.status(400).json({ error: 'name, email, password are required' });

  const passwordHash = await bcrypt.hash(password, 10);
  await query(
    `INSERT INTO users (id, name, email, password_hash, role, parent_verified) VALUES ($1, $2, $3, $4, 'admin', TRUE)`,
    [uuid(), name, email, passwordHash]
  );
  res.status(201).json({ ok: true, message: 'Admin account created. Log in at /admin.html.' });
});

// Account recovery: reset (or create) an admin account's password using
// ADMIN_BOOTSTRAP_SECRET as proof of ownership. Unlike /bootstrap, this
// works even if an admin already exists — it's the actual "forgot password"
// path for the one account that has no email-based reset yet.
router.post('/recover', async (req, res) => {
  const { email, newPassword, secret } = req.body;
  if (!secret || secret !== process.env.ADMIN_BOOTSTRAP_SECRET) {
    return res.status(403).json({ error: 'Invalid or missing recovery secret' });
  }
  if (!email || !newPassword) return res.status(400).json({ error: 'email and newPassword are required' });
  if (newPassword.length < 6) return res.status(400).json({ error: 'newPassword must be at least 6 characters' });

  const passwordHash = await bcrypt.hash(newPassword, 10);
  const existing = await query('SELECT id FROM users WHERE email = $1', [email]);

  if (existing.rows.length) {
    await query(`UPDATE users SET password_hash = $1, role = 'admin', parent_verified = TRUE WHERE email = $2`, [passwordHash, email]);
  } else {
    await query(
      `INSERT INTO users (id, name, email, password_hash, role, parent_verified) VALUES ($1, 'Admin', $2, $3, 'admin', TRUE)`,
      [uuid(), email, passwordHash]
    );
  }
  res.json({ ok: true, message: 'Password reset. You can log in now.' });
});

// Promote an existing user to admin — only callable by an existing admin.
router.post('/promote', requireAuth, requireAdmin, async (req, res) => {
  const { email } = req.body;
  const { rows } = await query(`UPDATE users SET role = 'admin' WHERE email = $1 RETURNING id, name, email, role`, [email]);
  if (!rows.length) return res.status(404).json({ error: 'No account with that email' });
  res.json({ ok: true, user: rows[0] });
});

router.get('/stats', requireAuth, requireAdmin, async (req, res) => {
  const totalParents = await query(`SELECT COUNT(*) FROM users WHERE role = 'parent'`);
  const totalAdmins = await query(`SELECT COUNT(*) FROM users WHERE role = 'admin'`);
  const totalProfiles = await query(`SELECT COUNT(*) FROM profiles`);
  const totalBooks = await query(`SELECT COUNT(*) FROM books`);
  const totalQuizAttempts = await query(`SELECT COUNT(*) FROM quiz_attempts`);
  const totalLearningPaths = await query(`SELECT COUNT(*) FROM learning_paths`);
  const activeSubs = await query(`SELECT plan, COUNT(*) FROM subscriptions WHERE status = 'active' GROUP BY plan`);
  const byPlan = {};
  let activeCount = 0;
  activeSubs.rows.forEach((r) => { byPlan[r.plan] = Number(r.count); activeCount += Number(r.count); });

  res.json({
    totalParents: Number(totalParents.rows[0].count),
    totalAdmins: Number(totalAdmins.rows[0].count),
    totalProfiles: Number(totalProfiles.rows[0].count),
    totalBooks: Number(totalBooks.rows[0].count),
    totalQuizAttempts: Number(totalQuizAttempts.rows[0].count),
    totalLearningPaths: Number(totalLearningPaths.rows[0].count),
    activeSubscriptions: activeCount,
    subscriptionsByPlan: byPlan,
  });
});

router.get('/users', requireAuth, requireAdmin, async (req, res) => {
  const { rows } = await query(`
    SELECT u.*, COUNT(DISTINCT p.id) AS profile_count, s.plan AS active_plan
    FROM users u
    LEFT JOIN profiles p ON p.parent_id = u.id
    LEFT JOIN subscriptions s ON s.user_id = u.id AND s.status = 'active'
    GROUP BY u.id, s.plan
    ORDER BY u.created_at DESC
  `);
  res.json(rows.map((u) => ({
    id: u.id, name: u.name, email: u.email, role: u.role, country: u.country,
    parentVerified: u.parent_verified, createdAt: u.created_at,
    profileCount: Number(u.profile_count), plan: u.active_plan || null,
  })));
});

// Lets the admin help a locked-out parent reset their password, since
// there's no email-based self-service reset yet.
router.put('/users/:id/reset-password', requireAuth, requireAdmin, async (req, res) => {
  const { newPassword } = req.body;
  if (!newPassword || newPassword.length < 6) return res.status(400).json({ error: 'newPassword must be at least 6 characters' });
  const passwordHash = await bcrypt.hash(newPassword, 10);
  const { rows } = await query(`UPDATE users SET password_hash = $1 WHERE id = $2 RETURNING id`, [passwordHash, req.params.id]);
  if (!rows.length) return res.status(404).json({ error: 'Not found' });
  res.json({ ok: true });
});

router.get('/books', requireAuth, requireAdmin, async (req, res) => {
  const { rows } = await query('SELECT * FROM books ORDER BY created_at DESC');
  res.json(rows.map((b) => ({
    id: b.id, title: b.title, author: b.author, language: b.language, level: b.level,
    subject: b.subject, kind: b.kind, isDemo: b.is_demo, createdAt: b.created_at,
  })));
});

router.delete('/books/:id', requireAuth, requireAdmin, async (req, res) => {
  const { rows } = await query('SELECT * FROM books WHERE id = $1', [req.params.id]);
  if (!rows.length) return res.status(404).json({ error: 'Not found' });
  await query('DELETE FROM books WHERE id = $1', [req.params.id]); // chunks cascade via FK
  res.json({ ok: true });
});

router.get('/plans', requireAuth, requireAdmin, async (req, res) => {
  const { rows } = await query('SELECT * FROM plans');
  const out = {};
  rows.forEach((r) => { out[r.name] = { price: Number(r.price), profileLimit: r.profile_limit }; });
  res.json(out);
});

router.put('/plans/:name', requireAuth, requireAdmin, async (req, res) => {
  const { price, profileLimit } = req.body;
  const existing = await query('SELECT * FROM plans WHERE name = $1', [req.params.name]);
  if (!existing.rows.length) return res.status(404).json({ error: 'Unknown plan' });
  const current = existing.rows[0];
  await query('UPDATE plans SET price = $1, profile_limit = $2 WHERE name = $3', [
    price != null ? Number(price) : current.price,
    profileLimit != null ? Number(profileLimit) : current.profile_limit,
    req.params.name,
  ]);
  const { rows } = await query('SELECT * FROM plans');
  const out = {};
  rows.forEach((r) => { out[r.name] = { price: Number(r.price), profileLimit: r.profile_limit }; });
  res.json(out);
});

router.get('/quiz-attempts', requireAuth, requireAdmin, async (req, res) => {
  const { rows } = await query('SELECT * FROM quiz_attempts ORDER BY created_at DESC LIMIT 100');
  res.json(rows);
});

module.exports = router;
