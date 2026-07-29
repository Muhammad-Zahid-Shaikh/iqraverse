const express = require('express');
const bcrypt = require('bcryptjs');
const { randomUUID: uuid } = require('crypto');
const fs = require('fs');
const path = require('path');
const { db } = require('../lib/db');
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
  await db.read();
  const alreadyHasAdmin = db.data.users.some((u) => u.role === 'admin');
  if (alreadyHasAdmin) {
    return res.status(409).json({ error: 'An admin account already exists. Use /api/admin/promote instead.' });
  }
  if (!name || !email || !password) return res.status(400).json({ error: 'name, email, password are required' });

  const passwordHash = await bcrypt.hash(password, 10);
  const admin = {
    id: uuid(), name, email, passwordHash, country: null,
    role: 'admin', parentVerified: true, createdAt: new Date().toISOString(),
  };
  db.data.users.push(admin);
  await db.write();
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

  await db.read();
  const passwordHash = await bcrypt.hash(newPassword, 10);
  let user = db.data.users.find((u) => u.email === email);

  if (user) {
    user.passwordHash = passwordHash;
    user.role = 'admin';
    user.parentVerified = true;
  } else {
    user = {
      id: uuid(), name: 'Admin', email, passwordHash, country: null,
      role: 'admin', parentVerified: true, createdAt: new Date().toISOString(),
    };
    db.data.users.push(user);
  }
  await db.write();
  res.json({ ok: true, message: 'Password reset. You can log in now.' });
});

// Promote an existing user to admin — only callable by an existing admin.
router.post('/promote', requireAuth, requireAdmin, async (req, res) => {
  const { email } = req.body;
  await db.read();
  const user = db.data.users.find((u) => u.email === email);
  if (!user) return res.status(404).json({ error: 'No account with that email' });
  user.role = 'admin';
  await db.write();
  res.json({ ok: true, user: { id: user.id, name: user.name, email: user.email, role: user.role } });
});

router.get('/stats', requireAuth, requireAdmin, async (req, res) => {
  await db.read();
  const d = db.data;
  const activeSubs = d.subscriptions.filter((s) => s.status === 'active');
  const byPlan = {};
  activeSubs.forEach((s) => { byPlan[s.plan] = (byPlan[s.plan] || 0) + 1; });
  res.json({
    totalParents: d.users.filter((u) => u.role === 'parent').length,
    totalAdmins: d.users.filter((u) => u.role === 'admin').length,
    totalProfiles: d.profiles.length,
    totalBooks: d.books.length,
    totalQuizAttempts: d.quizAttempts.length,
    totalLearningPaths: d.learningPaths.length,
    activeSubscriptions: activeSubs.length,
    subscriptionsByPlan: byPlan,
  });
});

router.get('/users', requireAuth, requireAdmin, async (req, res) => {
  await db.read();
  const users = db.data.users.map((u) => {
    const profiles = db.data.profiles.filter((p) => p.parentId === u.id);
    const sub = db.data.subscriptions.find((s) => s.userId === u.id && s.status === 'active');
    return {
      id: u.id, name: u.name, email: u.email, role: u.role, country: u.country,
      parentVerified: u.parentVerified, createdAt: u.createdAt,
      profileCount: profiles.length, plan: sub ? sub.plan : null,
    };
  });
  res.json(users);
});

// Lets the admin help a locked-out parent reset their password, since
// there's no email-based self-service reset yet.
router.put('/users/:id/reset-password', requireAuth, requireAdmin, async (req, res) => {
  const { newPassword } = req.body;
  if (!newPassword || newPassword.length < 6) return res.status(400).json({ error: 'newPassword must be at least 6 characters' });
  await db.read();
  const user = db.data.users.find((u) => u.id === req.params.id);
  if (!user) return res.status(404).json({ error: 'Not found' });
  user.passwordHash = await bcrypt.hash(newPassword, 10);
  await db.write();
  res.json({ ok: true });
});

router.get('/books', requireAuth, requireAdmin, async (req, res) => {
  await db.read();
  res.json(db.data.books);
});

router.delete('/books/:id', requireAuth, requireAdmin, async (req, res) => {
  await db.read();
  const book = db.data.books.find((b) => b.id === req.params.id);
  if (!book) return res.status(404).json({ error: 'Not found' });
  db.data.books = db.data.books.filter((b) => b.id !== req.params.id);
  db.data.chunks = db.data.chunks.filter((c) => c.bookId !== req.params.id);
  await db.write();
  if (book.filePath) {
    fs.unlink(path.join(__dirname, '..', '..', 'uploads', book.filePath), () => {});
  }
  res.json({ ok: true });
});

router.get('/plans', requireAuth, requireAdmin, async (req, res) => {
  await db.read();
  res.json(db.data.plans);
});

router.put('/plans/:name', requireAuth, requireAdmin, async (req, res) => {
  const { price, profileLimit } = req.body;
  await db.read();
  if (!db.data.plans[req.params.name]) return res.status(404).json({ error: 'Unknown plan' });
  if (price != null) db.data.plans[req.params.name].price = Number(price);
  if (profileLimit != null) db.data.plans[req.params.name].profileLimit = Number(profileLimit);
  await db.write();
  res.json(db.data.plans);
});

router.get('/quiz-attempts', requireAuth, requireAdmin, async (req, res) => {
  await db.read();
  res.json(db.data.quizAttempts.slice(-100).reverse());
});

module.exports = router;
