const express = require('express');
const { minioClient, BUCKET } = require('../minio');

const router = express.Router();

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
