// quranApi.js
// A thin, cached wrapper around UmmahAPI (https://ummahapi.com) — a free,
// no-signup Islamic REST API providing Arabic text, 12 translations
// (including Urdu), word-by-word breakdown, and tafsir (Ibn Kathir,
// Ma'arif al-Qur'an, Muyassar). Quranic text and translations never
// change, so every response is cached indefinitely in Postgres after the
// first fetch — fast, and kind to the free API.
//
// IMPORTANT: this app never generates Qur'anic text, translation, or
// tafsir with Claude. All of it comes from this verified external source.

const { query } = require('./db');

const BASE_URL = 'https://ummahapi.com';

async function cachedFetch(cacheKey, path) {
  const cached = await query('SELECT payload FROM quran_cache WHERE key = $1', [cacheKey]);
  if (cached.rows.length) {
    return JSON.parse(cached.rows[0].payload);
  }

  const resp = await fetch(BASE_URL + path);
  if (!resp.ok) {
    throw new Error(`UmmahAPI request failed (${resp.status}) for ${path}`);
  }
  const json = await resp.json();
  if (json.success === false) {
    throw new Error(`UmmahAPI returned an error for ${path}`);
  }
  const data = json.data !== undefined ? json.data : json;

  await query(
    `INSERT INTO quran_cache (key, payload) VALUES ($1, $2)
     ON CONFLICT (key) DO UPDATE SET payload = $2, fetched_at = now()`,
    [cacheKey, JSON.stringify(data)]
  );
  return data;
}

async function getSurahList() {
  return cachedFetch('surahs', '/api/quran/surahs');
}

// Fetches a surah with both English and Urdu translations merged per ayah,
// plus word-by-word data. Two underlying calls (the API takes one
// translation at a time) merged by ayah number.
async function getSurah(number) {
  const [english, urdu, words] = await Promise.all([
    cachedFetch(`surah:${number}:en`, `/api/quran/surah/${number}?translation=sahih_international`),
    cachedFetch(`surah:${number}:ur`, `/api/quran/surah/${number}?translation=urdu`),
    cachedFetch(`words:${number}`, `/api/quran/words/${number}`).catch(() => null),
  ]);

  const ayahsEn = extractAyahs(english);
  const ayahsUr = extractAyahs(urdu);
  const wordsByAyah = extractWordsByAyah(words);

  const merged = ayahsEn.map((a, i) => {
    const ayahNumber = getAyahNumber(a, i);
    return {
      number: ayahNumber,
      arabic: getField(a, ['text', 'arabic', 'arabic_text']),
      transliteration: getField(a, ['transliteration']),
      translationEn: getField(a, ['translation', 'translation_en', 'english']),
      translationUr: ayahsUr[i] ? getField(ayahsUr[i], ['translation', 'translation_ur', 'urdu']) : null,
      words: wordsByAyah[ayahNumber] || wordsByAyah[i + 1] || null,
    };
  });

  return {
    number: Number(number),
    name: getField(english, ['name', 'surah_name', 'arabic_name']) || null,
    englishName: getField(english, ['englishName', 'english_name', 'name_en']) || null,
    ayahs: merged,
  };
}

async function getTafsir(tafsirKey, surah, ayah) {
  const key = `tafsir:${tafsirKey}:${surah}:${ayah}`;
  const data = await cachedFetch(key, `/api/tafsir/${tafsirKey}/surah/${surah}/ayah/${ayah}`);
  return {
    text: getField(data, ['text', 'tafsir', 'commentary']) || '',
    name: getField(data, ['tafsir_name', 'name']) || tafsirKey,
    author: getField(data, ['author_name', 'author']) || null,
  };
}

async function getTafsirList() {
  return cachedFetch('tafsir-list', '/api/tafsir');
}

// --- helpers to defensively read fields whose exact name may vary ---

function getField(obj, keys) {
  if (!obj) return null;
  for (const k of keys) {
    if (obj[k] !== undefined && obj[k] !== null) return obj[k];
  }
  return null;
}

function extractAyahs(data) {
  if (!data) return [];
  if (Array.isArray(data.ayahs)) return data.ayahs;
  if (Array.isArray(data.verses)) return data.verses;
  if (Array.isArray(data)) return data;
  return [];
}

function getAyahNumber(a, fallbackIndex) {
  return Number(getField(a, ['number', 'ayah', 'ayah_number', 'numberInSurah']) || fallbackIndex + 1);
}

function extractWordsByAyah(data) {
  const out = {};
  if (!data) return out;
  // Could be an array of {ayah, words: [...]}, or an array of ayah-groups, or a flat words array.
  const groups = Array.isArray(data.ayahs) ? data.ayahs : Array.isArray(data) ? data : [];
  groups.forEach((g, i) => {
    const ayahNum = getAyahNumber(g, i);
    const words = Array.isArray(g.words) ? g.words : Array.isArray(g) ? g : null;
    if (words) out[ayahNum] = words.map((w) => ({
      arabic: getField(w, ['arabic', 'text', 'arabic_text']),
      transliteration: getField(w, ['transliteration']),
      meaning: getField(w, ['meaning', 'translation', 'english']),
    }));
  });
  return out;
}

module.exports = { getSurahList, getSurah, getTafsir, getTafsirList };
