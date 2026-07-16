const express = require('express');
const multer = require('multer');
const crypto = require('crypto');
const { collection } = require('../db');
const { minioClient, BUCKET } = require('../minio');

const router = express.Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) =>
    file.mimetype.startsWith('image/') ? cb(null, true) : cb(new Error('Hanya file gambar')),
});

const FIELDS = { projection: { _id: 0 } };

/**
 * @openapi
 * components:
 *   schemas:
 *     Kata:
 *       type: object
 *       properties:
 *         kata_makassar: { type: string, example: "balla'" }
 *         arti_indonesia: { type: string, example: "rumah" }
 *         gambar: { type: string, nullable: true, example: "balla-a1b2c3.jpg" }
 */

/**
 * @openapi
 * /api/kata:
 *   get:
 *     summary: Daftar kata / pencarian
 *     tags: [Kamus]
 *     parameters:
 *       - in: query
 *         name: q
 *         schema: { type: string }
 *         description: Cari di kata Makassar maupun arti Indonesia
 *       - in: query
 *         name: limit
 *         schema: { type: integer, default: 20, maximum: 100 }
 *       - in: query
 *         name: skip
 *         schema: { type: integer, default: 0 }
 *     responses:
 *       200:
 *         description: Daftar kata
 *   post:
 *     summary: Tambah kata baru
 *     tags: [Kamus]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [kata_makassar, arti_indonesia]
 *             properties:
 *               kata_makassar: { type: string }
 *               arti_indonesia: { type: string }
 *     responses:
 *       201: { description: Kata dibuat }
 *       409: { description: Kata sudah ada }
 */
router.get('/', async (req, res) => {
  const limit = Math.min(parseInt(req.query.limit || '20', 10), 100);
  const skip = Math.max(parseInt(req.query.skip || '0', 10), 0);
  const q = (req.query.q || '').trim();
  const filter = q
    ? {
        $or: [
          { kata_makassar: { $regex: q, $options: 'i' } },
          { arti_indonesia: { $regex: q, $options: 'i' } },
        ],
      }
    : {};
  const col = collection();
  const [total, data] = await Promise.all([
    col.countDocuments(filter),
    col.find(filter, FIELDS).sort({ kata_makassar: 1 }).skip(skip).limit(limit).toArray(),
  ]);
  res.json({ total, skip, limit, data });
});

router.post('/', async (req, res) => {
  const { kata_makassar, arti_indonesia } = req.body || {};
  if (!kata_makassar?.trim() || !arti_indonesia?.trim()) {
    return res.status(400).json({ error: 'kata_makassar dan arti_indonesia wajib diisi' });
  }
  try {
    await collection().insertOne({
      kata_makassar: kata_makassar.trim(),
      arti_indonesia: arti_indonesia.trim(),
      gambar: null,
    });
    res.status(201).json({ kata_makassar: kata_makassar.trim(), arti_indonesia: arti_indonesia.trim(), gambar: null });
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ error: 'Kata sudah ada' });
    throw err;
  }
});

/**
 * @openapi
 * /api/kata/acak:
 *   get:
 *     summary: Satu kata acak
 *     tags: [Kamus]
 *     responses:
 *       200:
 *         description: Kata acak
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Kata' }
 */
router.get('/acak', async (_req, res) => {
  const docs = await collection()
    .aggregate([{ $sample: { size: 1 } }, { $project: { _id: 0 } }])
    .toArray();
  res.json(docs[0] || null);
});

/**
 * @openapi
 * /api/kata/{kata}:
 *   get:
 *     summary: Detail satu kata Makassar
 *     tags: [Kamus]
 *     parameters:
 *       - in: path
 *         name: kata
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200:
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Kata' }
 *       404: { description: Tidak ditemukan }
 *   put:
 *     summary: Ubah arti kata
 *     tags: [Kamus]
 *     parameters:
 *       - in: path
 *         name: kata
 *         required: true
 *         schema: { type: string }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               arti_indonesia: { type: string }
 *     responses:
 *       200: { description: Berhasil diubah }
 *       404: { description: Tidak ditemukan }
 *   delete:
 *     summary: Hapus kata
 *     tags: [Kamus]
 *     parameters:
 *       - in: path
 *         name: kata
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       204: { description: Terhapus }
 *       404: { description: Tidak ditemukan }
 */
router.get('/:kata', async (req, res) => {
  const doc = await collection().findOne({ kata_makassar: req.params.kata }, FIELDS);
  if (!doc) return res.status(404).json({ error: `Kata '${req.params.kata}' tidak ditemukan` });
  res.json(doc);
});

router.put('/:kata', async (req, res) => {
  const { arti_indonesia } = req.body || {};
  if (!arti_indonesia?.trim()) return res.status(400).json({ error: 'arti_indonesia wajib diisi' });
  const result = await collection().findOneAndUpdate(
    { kata_makassar: req.params.kata },
    { $set: { arti_indonesia: arti_indonesia.trim() } },
    { returnDocument: 'after', projection: { _id: 0 } }
  );
  if (!result) return res.status(404).json({ error: 'Tidak ditemukan' });
  res.json(result);
});

router.delete('/:kata', async (req, res) => {
  const result = await collection().deleteOne({ kata_makassar: req.params.kata });
  if (result.deletedCount === 0) return res.status(404).json({ error: 'Tidak ditemukan' });
  res.status(204).end();
});

/**
 * @openapi
 * /api/kata/{kata}/gambar:
 *   post:
 *     summary: Unggah gambar ilustrasi kata (disimpan di MinIO)
 *     tags: [Kamus]
 *     parameters:
 *       - in: path
 *         name: kata
 *         required: true
 *         schema: { type: string }
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             properties:
 *               gambar:
 *                 type: string
 *                 format: binary
 *     responses:
 *       200: { description: Gambar tersimpan }
 *       404: { description: Kata tidak ditemukan }
 */
router.post('/:kata/gambar', upload.single('gambar'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: "Field 'gambar' wajib berisi file" });
  const col = collection();
  const doc = await col.findOne({ kata_makassar: req.params.kata });
  if (!doc) return res.status(404).json({ error: 'Kata tidak ditemukan' });

  const ext = (req.file.originalname.match(/\.\w+$/) || ['.jpg'])[0];
  const objectName = `${req.params.kata.replace(/[^a-z0-9]/gi, '-')}-${crypto
    .randomBytes(4)
    .toString('hex')}${ext}`;

  await minioClient.putObject(BUCKET, objectName, req.file.buffer, req.file.size, {
    'Content-Type': req.file.mimetype,
  });
  // hapus gambar lama jika ada
  if (doc.gambar) {
    try {
      await minioClient.removeObject(BUCKET, doc.gambar);
    } catch (_) {}
  }
  await col.updateOne({ kata_makassar: req.params.kata }, { $set: { gambar: objectName } });
  res.json({ kata_makassar: req.params.kata, gambar: objectName });
});

/**
 * @openapi
 * /api/kata/{kata}/kalimat:
 *   get:
 *     summary: Buat contoh kalimat dengan AI (Makassar + terjemahan Indonesia)
 *     tags: [Kamus]
 *     parameters:
 *       - in: path
 *         name: kata
 *         required: true
 *         schema: { type: string }
 *       - in: query
 *         name: jumlah
 *         schema: { type: integer, default: 3, maximum: 5 }
 *     responses:
 *       200:
 *         description: Daftar contoh kalimat
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 kata: { type: string }
 *                 kalimat:
 *                   type: array
 *                   items:
 *                     type: object
 *                     properties:
 *                       makassar: { type: string }
 *                       indonesia: { type: string }
 *       404: { description: Kata tidak ditemukan }
 *       502: { description: Layanan AI tidak terjangkau }
 */
router.get('/:kata/kalimat', async (req, res) => {
  const col = collection();
  const doc = await col.findOne({ kata_makassar: req.params.kata });
  if (!doc) return res.status(404).json({ error: 'Kata tidak ditemukan' });

  // pakai cache dari MongoDB kecuali diminta segar (?segar=1)
  if (doc.kalimat?.length && req.query.segar !== '1') {
    return res.json({
      kata: doc.kata_makassar,
      arti: doc.arti_indonesia,
      kalimat: doc.kalimat,
      cache: true,
    });
  }

  const jumlah = Math.min(Math.max(parseInt(req.query.jumlah || '3', 10), 1), 5);
  const system =
    "Kamu adalah ahli bahasa Makassar (basa Mangkasara') yang membuat contoh kalimat " +
    'sehari-hari yang benar secara tata bahasa. Selalu jawab hanya dengan JSON valid.';
  const prompt =
    `Buatkan ${jumlah} contoh kalimat sederhana dalam bahasa Makassar (basa Mangkasara') ` +
    `yang menggunakan kata "${doc.kata_makassar}" (artinya "${doc.arti_indonesia}" dalam bahasa Indonesia). ` +
    `Jawab HANYA dengan JSON array valid tanpa teks lain, format: ` +
    `[{"makassar":"...","indonesia":"..."}] di mana "indonesia" adalah terjemahan kalimatnya.`;

  const aiUrl =
    `https://text.pollinations.ai/${encodeURIComponent(prompt)}` +
    `?model=openai&system=${encodeURIComponent(system)}`;

  let text = null;
  let lastErr = null;
  for (let attempt = 1; attempt <= 3 && text === null; attempt++) {
    try {
      const r = await fetch(aiUrl, { signal: AbortSignal.timeout(30000) });
      if (r.status === 429) {
        // kena rate limit — tunggu lalu coba lagi
        lastErr = new Error('rate limit (429)');
        console.warn(`AI percobaan ${attempt}: rate limit, menunggu…`);
        await new Promise((ok) => setTimeout(ok, 4000 * attempt));
        continue;
      }
      if (!r.ok) throw new Error(`status ${r.status}`);
      text = await r.text();
    } catch (err) {
      lastErr = err;
      console.warn(`AI percobaan ${attempt} gagal:`, err.message);
    }
  }
  if (text === null) {
    const kenaLimit = /429/.test(lastErr?.message || '');
    return res.status(kenaLimit ? 429 : 502).json({
      error: kenaLimit
        ? 'Layanan AI sedang sibuk (rate limit) — tunggu sebentar lalu coba lagi'
        : `Layanan AI tidak terjangkau (${lastErr?.message || 'tidak diketahui'})`,
    });
  }

  let kalimat = null;
  const match = text.match(/\[[\s\S]*\]/);
  if (match) {
    try {
      const parsed = JSON.parse(match[0]);
      if (Array.isArray(parsed)) {
        kalimat = parsed
          .filter((k) => k && typeof k.makassar === 'string')
          .map((k) => ({ makassar: k.makassar, indonesia: k.indonesia || '' }));
      }
    } catch (_) {}
  }
  if (!kalimat || kalimat.length === 0) {
    kalimat = [{ makassar: text.trim(), indonesia: '' }];
  }
  // simpan ke MongoDB agar permintaan berikutnya instan (tanpa AI)
  await col.updateOne({ kata_makassar: doc.kata_makassar }, { $set: { kalimat } });
  res.json({ kata: doc.kata_makassar, arti: doc.arti_indonesia, kalimat, cache: false });
});

module.exports = router;
