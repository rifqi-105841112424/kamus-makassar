const { MongoClient } = require('mongodb');
const fs = require('fs');
const path = require('path');

const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017';
const client = new MongoClient(MONGO_URI);

let col;
let colGambar;

async function connect() {
  await client.connect();
  col = client.db('kamus').collection('makassar');
  colGambar = client.db('kamus').collection('gambar_ai');
  await colGambar.createIndex({ kata: 1 }, { unique: true });
  await seed();
  return col;
}

/** Isi database dari CSV jika masih kosong. */
async function seed() {
  const count = await col.countDocuments();
  if (count > 0) return;

  const csvPath = path.join(__dirname, '..', 'kamus_makassar.csv');
  if (!fs.existsSync(csvPath)) {
    console.warn('kamus_makassar.csv tidak ditemukan, lewati seeding');
    return;
  }
  const lines = fs.readFileSync(csvPath, 'utf-8').split(/\r?\n/).filter(Boolean);
  const docs = new Map();
  for (const line of lines.slice(1)) {
    const idx = line.indexOf(',');
    if (idx === -1) continue;
    const kata = line.slice(0, idx).trim();
    const arti = line.slice(idx + 1).trim();
    if (!kata || !arti) continue;
    if (docs.has(kata)) {
      const d = docs.get(kata);
      if (!d.arti_indonesia.includes(arti)) d.arti_indonesia += ' / ' + arti;
    } else {
      docs.set(kata, { kata_makassar: kata, arti_indonesia: arti, gambar: null });
    }
  }
  if (docs.size > 0) {
    await col.insertMany([...docs.values()]);
    await col.createIndex({ kata_makassar: 1 }, { unique: true });
    console.log(`Seed selesai: ${docs.size} kata dimasukkan`);
  }
}

function collection() {
  if (!col) throw new Error('Database belum terhubung');
  return col;
}

function gambarCollection() {
  if (!colGambar) throw new Error('Database belum terhubung');
  return colGambar;
}

module.exports = { connect, collection, gambarCollection };
