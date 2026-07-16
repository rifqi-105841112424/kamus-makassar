const { Binary } = require('mongodb');
const { collection, gambarCollection } = require('./db');

/* Generator gambar AI (Pollinations) dengan:
   - antrean global: 1 generate ke Pollinations pada satu waktu
   - retry saat rate limit
   - cache permanen di MongoDB (koleksi gambar_ai)
   - pre-generate semua kata di latar belakang */

const hashKata = (s) => {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h;
};

function buildUrl(doc, w = 480, h = 360) {
  const arti = doc.arti_indonesia.split(/[\/;(]/)[0].trim() || doc.arti_indonesia;
  const prompt =
    `ilustrasi digital yang jelas dan indah tentang "${arti}", ` +
    'suasana budaya Indonesia, warna hangat, tanpa teks dan tanpa tulisan';
  return (
    `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}` +
    `?width=${w}&height=${h}&seed=${hashKata(doc.kata_makassar) % 100000}&nologo=true`
  );
}

// Antrean global agar permintaan ke Pollinations tidak paralel (hindari 429)
let queue = Promise.resolve();
function enqueue(task) {
  const run = queue.then(task, task);
  queue = run.catch(() => {});
  return run;
}

const inFlight = new Map();

async function fetchImage(url) {
  let lastErr;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(60000) });
      if (r.status === 429) {
        lastErr = new Error('rate limit (429)');
        await new Promise((ok) => setTimeout(ok, 15000 * attempt));
        continue;
      }
      if (!r.ok) throw new Error(`status ${r.status}`);
      const contentType = r.headers.get('content-type') || 'image/jpeg';
      const data = Buffer.from(await r.arrayBuffer());
      if (data.length < 1000) throw new Error('respon bukan gambar');
      return { contentType, data };
    } catch (err) {
      lastErr = err;
      await new Promise((ok) => setTimeout(ok, 2000 * attempt));
    }
  }
  throw lastErr;
}

/** Ambil gambar AI untuk sebuah kata: dari cache Mongo, atau generate lalu simpan. */
async function getAiImage(doc) {
  const g = gambarCollection();
  const cached = await g.findOne({ kata: doc.kata_makassar });
  if (cached) {
    return { contentType: cached.contentType, data: cached.data.buffer };
  }
  if (inFlight.has(doc.kata_makassar)) return inFlight.get(doc.kata_makassar);

  const p = enqueue(async () => {
    // cek lagi, mungkin sudah dibuat saat mengantre
    const again = await g.findOne({ kata: doc.kata_makassar });
    if (again) return { contentType: again.contentType, data: again.data.buffer };

    const img = await fetchImage(buildUrl(doc));
    await g.updateOne(
      { kata: doc.kata_makassar },
      {
        $set: {
          contentType: img.contentType,
          data: new Binary(img.data),
          dibuat: new Date(),
        },
      },
      { upsert: true }
    );
    console.log(`Gambar AI tersimpan: ${doc.kata_makassar} (${img.data.length} byte)`);
    return img;
  }).finally(() => inFlight.delete(doc.kata_makassar));

  inFlight.set(doc.kata_makassar, p);
  return p;
}

/** Pre-generate gambar untuk semua kata yang belum punya, pelan-pelan di latar belakang. */
async function pregenerate() {
  const g = gambarCollection();
  const sudah = new Set((await g.find({}, { projection: { kata: 1 } }).toArray()).map((d) => d.kata));
  const semua = await collection().find({}, { projection: { _id: 0 } }).sort({ kata_makassar: 1 }).toArray();
  const antre = semua.filter((d) => !sudah.has(d.kata_makassar));
  if (antre.length === 0) {
    console.log('Pre-generate: semua kata sudah punya gambar AI');
    return;
  }
  console.log(`Pre-generate gambar AI: ${antre.length} kata tersisa…`);
  for (const doc of antre) {
    try {
      await getAiImage(doc);
    } catch (err) {
      console.warn(`Pre-generate gagal untuk '${doc.kata_makassar}':`, err.message);
    }
    // jeda antar generate agar aman dari rate limit
    await new Promise((ok) => setTimeout(ok, 12000));
  }
  console.log('Pre-generate gambar AI selesai');
}

module.exports = { getAiImage, pregenerate };
