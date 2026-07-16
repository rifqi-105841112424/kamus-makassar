const express = require('express');
const { minioClient, BUCKET } = require('../minio');
const { collection } = require('../db');
const { getAiImage } = require('../gambarAi');

const router = express.Router();

/**
 * @openapi
 * /api/gambar/ai/{kata}:
 *   get:
 *     summary: Gambar ilustrasi kata hasil generate AI (di-cache di MongoDB)
 *     tags: [Gambar]
 *     parameters:
 *       - in: path
 *         name: kata
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: File gambar
 *         content:
 *           image/*: {}
 *       404: { description: Kata tidak ditemukan }
 *       503: { description: Generator AI sedang sibuk }
 */
router.get('/ai/:kata', async (req, res) => {
  const doc = await collection().findOne({ kata_makassar: req.params.kata });
  if (!doc) return res.status(404).json({ error: 'Kata tidak ditemukan' });
  try {
    const img = await getAiImage(doc);
    res.set('Content-Type', img.contentType);
    res.set('Cache-Control', 'public, max-age=604800, immutable');
    res.send(Buffer.from(img.data));
  } catch (err) {
    res.status(503).json({ error: `Generator gambar AI sibuk (${err.message})` });
  }
});

/**
 * @openapi
 * /api/gambar/{nama}:
 *   get:
 *     summary: Ambil file gambar dari MinIO
 *     tags: [Gambar]
 *     parameters:
 *       - in: path
 *         name: nama
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: File gambar
 *         content:
 *           image/*: {}
 *       404: { description: Tidak ditemukan }
 */
router.get('/:nama', async (req, res) => {
  try {
    const stat = await minioClient.statObject(BUCKET, req.params.nama);
    res.set('Content-Type', stat.metaData['content-type'] || 'image/jpeg');
    res.set('Cache-Control', 'public, max-age=86400');
    const stream = await minioClient.getObject(BUCKET, req.params.nama);
    stream.pipe(res);
  } catch (err) {
    res.status(404).json({ error: 'Gambar tidak ditemukan' });
  }
});

module.exports = router;
