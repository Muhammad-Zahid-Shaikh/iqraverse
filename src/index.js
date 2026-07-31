require('dotenv').config();
const express = require('express');
const cors = require('cors');
const morgan = require('morgan');
const { initDb } = require('./lib/db');
const { MOCK_MODE } = require('./lib/claude');

const authRoutes = require('./routes/auth');
const subscriptionRoutes = require('./routes/subscriptions');
const bookRoutes = require('./routes/books');
const teacherRoutes = require('./routes/teacher');
const examRoutes = require('./routes/exam');
const pathRoutes = require('./routes/path');
const adminRoutes = require('./routes/admin');
const demoRoutes = require('./routes/demo');
const quranRoutes = require('./routes/quran');
const curriculumRoutes = require('./routes/curriculum');

const app = express();
app.use(cors());
app.use(morgan('dev'));
app.use(express.json({ limit: '2mb' }));
app.use(express.static(require('path').join(__dirname, '..', 'web')));

app.get('/api/health', (req, res) => {
  res.json({ ok: true, mockMode: MOCK_MODE, time: new Date().toISOString() });
});

app.use('/api/auth', authRoutes);
app.use('/api/subscriptions', subscriptionRoutes);
app.use('/api/books', bookRoutes);
app.use('/api/teacher', teacherRoutes);
app.use('/api/exam', examRoutes);
app.use('/api/path', pathRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/demo', demoRoutes);
app.use('/api/quran', quranRoutes);
app.use('/api/curriculum', curriculumRoutes);

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'Internal server error' });
});

const PORT = process.env.PORT || 4000;

initDb().then(() => {
  app.listen(PORT, () => {
    console.log(`IQRAVERSE API listening on :${PORT}${MOCK_MODE ? ' (MOCK MODE — no ANTHROPIC_API_KEY set)' : ''}`);
  });
}).catch((e) => {
  console.error('Failed to initialize database:', e);
  process.exit(1);
});

module.exports = app;
