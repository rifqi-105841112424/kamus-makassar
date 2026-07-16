const express = require('express');
const cors = require('cors');
const swaggerJsdoc = require('swagger-jsdoc');
const swaggerUi = require('swagger-ui-express');
const path = require('path');

const { connect } = require('./db');
const { ensureBucket } = require('./minio');
const { pregenerate } = require('./gambarAi');
const kamusRoutes = require('./routes/kamus');
const gambarRoutes = require('./routes/gambar');

const app = express();
const PORT = process.env.PORT || 4000;

app.use(cors());
app.use(express.json());

const swaggerSpec = swaggerJsdoc({
  definition: {
    openapi: '3.0.3',
    info: {
      title: 'API Kamus Bahasa Makassar',
      version: '1.0.0',
      description:
        "RESTful API kamus bahasa Makassar (basa Mangkasara') – Indonesia. " +
        'Data tersimpan di MongoDB, gambar ilustrasi kata tersimpan di MinIO.',
    },
    tags: [
      { name: 'Kamus', description: 'CRUD dan pencarian kata' },
      { name: 'Gambar', description: 'Akses gambar dari MinIO' },
    ],
  },
  apis: [path.join(__dirname, 'routes', '*.js')],
});

app.use('/docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));
app.get('/docs.json', (_req, res) => res.json(swaggerSpec));

app.use('/api/kata', kamusRoutes);
app.use('/api/gambar', gambarRoutes);

app.get('/', (_req, res) =>
  res.json({ nama: 'API Kamus Bahasa Makassar', dokumentasi: '/docs' })
);

// error handler
app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: err.message || 'Terjadi kesalahan server' });
});

async function main() {
  await connect();
  try {
    await ensureBucket();
  } catch (err) {
    console.warn('MinIO tidak terjangkau — fitur gambar dinonaktifkan:', err.message);
  }
  app.listen(PORT, () => {
    console.log(`API berjalan di http://localhost:${PORT}`);
    console.log(`Swagger UI: http://localhost:${PORT}/docs`);
  });
  // pre-generate gambar AI untuk semua kata di latar belakang
  pregenerate().catch((err) => console.warn('Pre-generate berhenti:', err.message));
}

main().catch((err) => {
  console.error('Gagal memulai server:', err);
  process.exit(1);
});
