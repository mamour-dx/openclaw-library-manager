const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');

// ── CONFIG ──────────────────────────────────────────────────
const LIBRARY_DIR = process.env.LIBRARY_DIR || '/home/openclaw/library';
const INDEX_FILE = path.join(LIBRARY_DIR, 'index.json');
const PORT = process.env.PORT || 3456;

// ── HELPERS ─────────────────────────────────────────────────
function ensureDir(dir) { if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true }); }

function loadIndex() {
  if (fs.existsSync(INDEX_FILE)) {
    try { return JSON.parse(fs.readFileSync(INDEX_FILE, 'utf-8')); }
    catch { /* fall through */ }
  }
  return { subjects: {}, files: {} };
}

function saveIndex(idx) {
  ensureDir(LIBRARY_DIR);
  fs.writeFileSync(INDEX_FILE, JSON.stringify(idx, null, 2), 'utf-8');
}

function slugify(str) {
  return str.toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
}

// Turn a filename into a rough natural-language description
function autoDescribe(filename, folder) {
  const name = path.basename(filename, path.extname(filename));
  // Replace separators with spaces, capitalize first letter
  let desc = name.replace(/[_\-]+/g, ' ').replace(/\s+/g, ' ').trim();
  desc = desc.charAt(0).toUpperCase() + desc.slice(1);
  return desc;
}

// Extract plausible keywords from filename
function autoKeywords(filename, folder) {
  const name = path.basename(filename, path.extname(filename));
  const parts = name.toLowerCase().replace(/[_\-]+/g, ' ').split(/\s+/);
  const stopwords = new Set(['le','la','les','de','du','des','un','une','et','ou','en','cours','td','tp','pdf','doc','support','fichier','complet']);
  return parts.filter(p => p.length > 2 && !stopwords.has(p));
}

ensureDir(LIBRARY_DIR);
if (!fs.existsSync(INDEX_FILE)) saveIndex({ subjects: {}, files: {} });

// ── EXPRESS ─────────────────────────────────────────────────
const app = express();
app.use(express.json());

const upload = multer({
  dest: '/tmp/lib-uploads/',
  limits: { fileSize: 80 * 1024 * 1024 },
  fileFilter: (_, file, cb) => {
    const ok = ['.pdf','.docx','.pptx','.xlsx','.txt','.md','.zip','.png','.jpg','.jpeg'];
    cb(null, ok.includes(path.extname(file.originalname).toLowerCase()));
  }
});

// ── SCAN (bootstrap) ────────────────────────────────────────
// Scans the library folder, discovers all files, auto-generates
// index entries for anything not already indexed.
app.post('/api/scan', (req, res) => {
  const idx = loadIndex();
  let added = 0, skipped = 0;

  const dirs = fs.readdirSync(LIBRARY_DIR, { withFileTypes: true })
    .filter(d => d.isDirectory()).map(d => d.name);

  for (const dir of dirs) {
    // Auto-create subject if missing
    if (!idx.subjects[dir]) {
      const label = dir.replace(/[_\-]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
      idx.subjects[dir] = { label, description: '' };
    }

    const dirPath = path.join(LIBRARY_DIR, dir);
    const files = fs.readdirSync(dirPath).filter(f => !f.startsWith('.') && f !== 'index.json');

    for (const file of files) {
      const key = `${dir}/${file}`;
      if (idx.files[key]) { skipped++; continue; }

      const stat = fs.statSync(path.join(dirPath, file));
      idx.files[key] = {
        description: autoDescribe(file, dir),
        keywords: autoKeywords(file, dir),
        contributor: req.body.defaultContributor || 'Admin',
        size: stat.size,
        uploadedAt: stat.mtime.toISOString()
      };
      added++;
    }
  }

  // Clean orphans (indexed but file doesn't exist)
  for (const key of Object.keys(idx.files)) {
    if (!fs.existsSync(path.join(LIBRARY_DIR, key))) {
      delete idx.files[key];
    }
  }

  saveIndex(idx);
  res.json({ added, skipped, total: Object.keys(idx.files).length });
});

// ── SUBJECTS ────────────────────────────────────────────────
app.get('/api/subjects', (_, res) => {
  const idx = loadIndex();
  const dirs = fs.readdirSync(LIBRARY_DIR, { withFileTypes: true })
    .filter(d => d.isDirectory()).map(d => d.name);

  const out = {};
  for (const dir of dirs) {
    out[dir] = idx.subjects[dir] || { label: dir, description: '' };
    // Count files
    const files = fs.readdirSync(path.join(LIBRARY_DIR, dir)).filter(f => !f.startsWith('.'));
    out[dir].count = files.length;
  }
  res.json(out);
});

app.post('/api/subjects', (req, res) => {
  const { label, description } = req.body;
  if (!label) return res.status(400).json({ error: 'label requis' });

  const slug = req.body.slug ? slugify(req.body.slug) : slugify(label);
  ensureDir(path.join(LIBRARY_DIR, slug));

  const idx = loadIndex();
  idx.subjects[slug] = { label, description: description || '' };
  saveIndex(idx);

  res.json({ slug, label, description });
});

app.patch('/api/subjects/:slug', (req, res) => {
  const idx = loadIndex();
  if (!idx.subjects[req.params.slug]) return res.status(404).json({ error: 'not found' });
  if (req.body.label) idx.subjects[req.params.slug].label = req.body.label;
  if (req.body.description !== undefined) idx.subjects[req.params.slug].description = req.body.description;
  saveIndex(idx);
  res.json(idx.subjects[req.params.slug]);
});

app.delete('/api/subjects/:slug', (req, res) => {
  const dirPath = path.join(LIBRARY_DIR, req.params.slug);
  if (!fs.existsSync(dirPath)) return res.status(404).json({ error: 'not found' });
  const files = fs.readdirSync(dirPath).filter(f => !f.startsWith('.'));
  if (files.length > 0) return res.status(400).json({ error: 'Matière non vide' });

  fs.rmdirSync(dirPath);
  const idx = loadIndex();
  delete idx.subjects[req.params.slug];
  saveIndex(idx);
  res.json({ ok: true });
});

// ── FILES ───────────────────────────────────────────────────
app.get('/api/files', (_, res) => {
  const idx = loadIndex();
  const result = [];

  const dirs = fs.readdirSync(LIBRARY_DIR, { withFileTypes: true })
    .filter(d => d.isDirectory()).map(d => d.name);

  for (const dir of dirs) {
    const dirPath = path.join(LIBRARY_DIR, dir);
    for (const file of fs.readdirSync(dirPath).filter(f => !f.startsWith('.'))) {
      const key = `${dir}/${file}`;
      const stat = fs.statSync(path.join(dirPath, file));
      const info = idx.files[key] || {};
      result.push({
        subject: dir,
        subjectLabel: idx.subjects[dir]?.label || dir,
        filename: file,
        description: info.description || '',
        keywords: info.keywords || [],
        contributor: info.contributor || '',
        size: info.size || stat.size,
        uploadedAt: info.uploadedAt || stat.mtime.toISOString()
      });
    }
  }

  res.json(result);
});

app.post('/api/files', upload.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Aucun fichier' });

  const { subject, description, keywords, contributor } = req.body;
  if (!subject) { fs.unlinkSync(req.file.path); return res.status(400).json({ error: 'Matière requise' }); }

  const dirPath = path.join(LIBRARY_DIR, subject);
  if (!fs.existsSync(dirPath)) { fs.unlinkSync(req.file.path); return res.status(400).json({ error: 'Matière inexistante' }); }

  const ext = path.extname(req.file.originalname);
  const base = path.basename(req.file.originalname, ext)
    .replace(/[^a-zA-Z0-9àâäéèêëïîôùûüç_\-\s]/g, '').replace(/\s+/g, '_').substring(0, 100);
  const finalName = `${base}${ext}`;
  const dest = path.join(dirPath, finalName);

  if (fs.existsSync(dest)) { fs.unlinkSync(req.file.path); return res.status(400).json({ error: `"${finalName}" existe déjà` }); }

  fs.renameSync(req.file.path, dest);

  const idx = loadIndex();
  const key = `${subject}/${finalName}`;
  const kw = keywords ? keywords.split(',').map(k => k.trim().toLowerCase()).filter(Boolean) : autoKeywords(finalName, subject);

  idx.files[key] = {
    description: description || autoDescribe(finalName, subject),
    keywords: kw,
    contributor: contributor || 'Anonyme',
    size: fs.statSync(dest).size,
    uploadedAt: new Date().toISOString()
  };
  saveIndex(idx);

  res.json({ subject, filename: finalName, key });
});

app.patch('/api/files/:subject/:filename', (req, res) => {
  const key = `${req.params.subject}/${req.params.filename}`;
  if (!fs.existsSync(path.join(LIBRARY_DIR, key))) return res.status(404).json({ error: 'not found' });

  const idx = loadIndex();
  if (!idx.files[key]) idx.files[key] = { description: '', keywords: [], contributor: '', uploadedAt: new Date().toISOString() };

  if (req.body.description !== undefined) idx.files[key].description = req.body.description;
  if (req.body.keywords !== undefined) {
    idx.files[key].keywords = Array.isArray(req.body.keywords)
      ? req.body.keywords : req.body.keywords.split(',').map(k => k.trim().toLowerCase()).filter(Boolean);
  }
  if (req.body.contributor !== undefined) idx.files[key].contributor = req.body.contributor;

  saveIndex(idx);
  res.json(idx.files[key]);
});

app.delete('/api/files/:subject/:filename', (req, res) => {
  const key = `${req.params.subject}/${req.params.filename}`;
  const fp = path.join(LIBRARY_DIR, key);
  if (!fs.existsSync(fp)) return res.status(404).json({ error: 'not found' });

  fs.unlinkSync(fp);
  const idx = loadIndex();
  delete idx.files[key];
  saveIndex(idx);
  res.json({ ok: true });
});

// ── DOWNLOAD ────────────────────────────────────────────────
app.get('/api/download/:subject/:filename', (req, res) => {
  const fp = path.join(LIBRARY_DIR, req.params.subject, req.params.filename);
  if (!fs.existsSync(fp)) return res.status(404).json({ error: 'not found' });
  res.download(fp);
});

// ── STATS ───────────────────────────────────────────────────
app.get('/api/stats', (_, res) => {
  const idx = loadIndex();
  const files = Object.values(idx.files);
  const contributors = [...new Set(files.map(f => f.contributor).filter(Boolean))];
  const subjects = Object.keys(idx.subjects).length;
  const totalSize = files.reduce((sum, f) => sum + (f.size || 0), 0);
  const unindexed = files.filter(f => !f.description || f.description === autoDescribe(f.filename, '')).length;
  res.json({ files: files.length, subjects, contributors: contributors.length, contributorNames: contributors, totalSize, unindexed });
});

// ── STATIC ──────────────────────────────────────────────────
app.use(express.static(path.join(__dirname, 'public')));
app.get('*', (_, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

// ── ERROR ───────────────────────────────────────────────────
app.use((err, req, res, next) => {
  if (err.code === 'LIMIT_FILE_SIZE') return res.status(400).json({ error: 'Fichier trop volumineux (max 80MB)' });
  console.error(err);
  res.status(500).json({ error: err.message });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`\n🦞 Library Manager → http://localhost:${PORT}`);
  console.log(`   Library: ${LIBRARY_DIR}\n`);
});
