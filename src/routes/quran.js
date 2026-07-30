const express = require('express');
const { requireAuth } = require('../middleware/auth');
const { getSurahList, getSurah, getTafsir, getTafsirList } = require('../lib/quranApi');

const router = express.Router();

router.get('/surahs', requireAuth, async (req, res) => {
  try {
    const data = await getSurahList();
    res.json(data);
  } catch (e) {
    console.error('[quran.js /surahs]', e);
    res.status(502).json({ error: 'Could not load the surah list right now.' });
  }
});

router.get('/surah/:number', requireAuth, async (req, res) => {
  const number = Number(req.params.number);
  if (!number || number < 1 || number > 114) return res.status(400).json({ error: 'Surah number must be 1–114' });
  try {
    const data = await getSurah(number);
    res.json(data);
  } catch (e) {
    console.error('[quran.js /surah/:number]', e);
    res.status(502).json({ error: 'Could not load this surah right now.' });
  }
});

router.get('/tafsir-list', requireAuth, async (req, res) => {
  try {
    const data = await getTafsirList();
    res.json(data);
  } catch (e) {
    console.error('[quran.js /tafsir-list]', e);
    res.status(502).json({ error: 'Could not load tafsir list right now.' });
  }
});

router.get('/tafsir/:tafsir/:surah/:ayah', requireAuth, async (req, res) => {
  const { tafsir, surah, ayah } = req.params;
  const allowed = ['ibn_kathir', 'maarif', 'muyassar', 'ibn_kathir_ar'];
  if (!allowed.includes(tafsir)) return res.status(400).json({ error: `tafsir must be one of: ${allowed.join(', ')}` });
  try {
    const data = await getTafsir(tafsir, Number(surah), Number(ayah));
    res.json(data);
  } catch (e) {
    console.error('[quran.js /tafsir]', e);
    res.status(502).json({ error: 'Could not load tafsir right now.' });
  }
});

module.exports = router;
