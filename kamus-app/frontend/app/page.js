'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
const LIMIT = 24;

/* ===== Gambar otomatis per kata ===== */
const hashKata = (s) => {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h;
};

// SVG huruf sebagai fallback (selalu tampil walau offline)
const letterSvg = (kata) => {
  const h = hashKata(kata.kata_makassar);
  const hue = h % 360;
  const letter = kata.kata_makassar[0].toUpperCase();
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300'>
    <defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'>
      <stop offset='0' stop-color='hsl(${hue},60%,38%)'/>
      <stop offset='1' stop-color='hsl(${(hue + 40) % 360},55%,22%)'/>
    </linearGradient></defs>
    <rect width='400' height='300' fill='url(#g)'/>
    <text x='200' y='168' font-family='Georgia,serif' font-size='120' fill='rgba(255,255,255,.9)' text-anchor='middle'>${letter}</text>
  </svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
};

// Kata kunci pencarian gambar dari arti Indonesia
const keywordOf = (kata) =>
  kata.arti_indonesia
    .split(/[\/,;(]/)[0]
    .trim()
    .split(/\s+/)[0]
    .replace(/[^a-zA-Z]/g, '')
    .toLowerCase() || 'indonesia';

// Foto otomatis berdasarkan arti Indonesia (deterministik per kata)
const autoImg = (kata, w = 400, h = 300) =>
  `https://loremflickr.com/${w}/${h}/${encodeURIComponent(keywordOf(kata))}?lock=${
    hashKata(kata.kata_makassar) % 1000
  }`;

// Thumbnail Wikipedia Indonesia sesuai arti kata (relevan), di-cache per kata kunci
const wikiCache = new Map();
function wikiThumb(keyword) {
  if (wikiCache.has(keyword)) return wikiCache.get(keyword);

  // 1) halaman dengan judul persis, 2) hasil pencarian teratas
  const byTitle = fetch(
    `https://id.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(keyword)}`
  )
    .then((r) => (r.ok ? r.json() : null))
    .then((j) => j?.thumbnail?.source || null)
    .catch(() => null);

  const bySearch = () =>
    fetch(
      'https://id.wikipedia.org/w/api.php?action=query&generator=search' +
        `&gsrsearch=${encodeURIComponent(keyword)}&gsrlimit=1&gsrnamespace=0` +
        '&prop=pageimages&piprop=thumbnail&pithumbsize=480&format=json&origin=*'
    )
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        const pages = j?.query?.pages;
        return pages ? Object.values(pages)[0]?.thumbnail?.source || null : null;
      })
      .catch(() => null);

  const p = byTitle.then((url) => url || bySearch());
  wikiCache.set(keyword, p);
  return p;
}

// Gambar kata: MinIO → Wikipedia (relevan) → LoremFlickr → SVG huruf
function KataImg({ kata, w = 400, h = 300, className }) {
  const [src, setSrc] = useState(() =>
    kata.gambar ? `${API}/api/gambar/${kata.gambar}` : letterSvg(kata)
  );

  useEffect(() => {
    if (kata.gambar) {
      setSrc(`${API}/api/gambar/${kata.gambar}`);
      return;
    }
    let alive = true;
    setSrc(letterSvg(kata));
    wikiThumb(keywordOf(kata)).then((url) => {
      if (alive && url) setSrc(url);
      else if (alive) setSrc(autoImg(kata, w, h));
    });
    return () => {
      alive = false;
    };
  }, [kata.kata_makassar, kata.gambar]);

  return (
    <img
      className={className}
      src={src}
      alt={`${kata.kata_makassar} — ${kata.arti_indonesia}`}
      loading="lazy"
      onError={() =>
        setSrc((cur) =>
          cur.includes('loremflickr') || cur.startsWith('data:')
            ? letterSvg(kata)
            : autoImg(kata, w, h)
        )
      }
    />
  );
}

export default function Home() {
  const [q, setQ] = useState('');
  const [data, setData] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [acak, setAcak] = useState(null);
  const [detail, setDetail] = useState(null);
  const [showTambah, setShowTambah] = useState(false);
  const [toast, setToast] = useState(null);
  const debounce = useRef(null);

  const notify = (msg, ok = true) => {
    setToast({ msg, ok });
    setTimeout(() => setToast(null), 2600);
  };

  const fetchData = useCallback(async (query, pageNum) => {
    setLoading(true);
    try {
      const res = await fetch(
        `${API}/api/kata?q=${encodeURIComponent(query)}&limit=${LIMIT}&skip=${pageNum * LIMIT}`
      );
      const json = await res.json();
      setData(json.data);
      setTotal(json.total);
    } catch {
      notify('Gagal terhubung ke API', false);
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchAcak = useCallback(async () => {
    try {
      const res = await fetch(`${API}/api/kata/acak`);
      setAcak(await res.json());
    } catch {}
  }, []);

  useEffect(() => {
    fetchData('', 0);
    fetchAcak();
  }, [fetchData, fetchAcak]);

  const onSearch = (value) => {
    setQ(value);
    setPage(0);
    clearTimeout(debounce.current);
    debounce.current = setTimeout(() => fetchData(value, 0), 350);
  };

  const gotoPage = (p) => {
    setPage(p);
    fetchData(q, p);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const totalPages = Math.ceil(total / LIMIT);

  return (
    <main>
      {/* ===== Hero ===== */}
      <header className="hero">
        <nav className="nav">
          <div className="brand">
            <span className="brand-mark">ᨀ</span>
            <span>
              Kamus <b>Makassar</b>
            </span>
          </div>
          <button className="btn btn-gold" onClick={() => setShowTambah(true)}>
            + Tambah Kata
          </button>
        </nav>

        <div className="hero-body">
          <p className="hero-kicker">Basa Mangkasara' • ᨅᨔ ᨆᨀᨔᨑ</p>
          <h1>
            Jelajahi Kekayaan
            <br />
            <em>Bahasa Makassar</em>
          </h1>
          <p className="hero-sub">
            {total > 0 ? `${total} kosakata` : 'Ratusan kosakata'} Makassar–Indonesia, lengkap
            dengan ilustrasi gambar. Sipakatau, sipakainga', sipakala'biri'.
          </p>

          <div className="search-wrap">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <input
              value={q}
              onChange={(e) => onSearch(e.target.value)}
              placeholder="Cari kata Makassar atau arti Indonesia… (mis. balla', rumah)"
              autoFocus
            />
            {q && (
              <button className="clear" onClick={() => onSearch('')}>
                ✕
              </button>
            )}
          </div>
        </div>
        <div className="hero-wave" />
      </header>

      {/* ===== Kata Hari Ini ===== */}
      {acak && (
        <section className="daily">
          <div className="daily-card" onClick={() => setDetail(acak)}>
            <div>
              <p className="daily-label">✦ Kata Acak</p>
              <h2>{acak.kata_makassar}</h2>
              <p className="daily-arti">{acak.arti_indonesia}</p>
            </div>
            <button
              className="btn btn-outline"
              onClick={(e) => {
                e.stopPropagation();
                fetchAcak();
              }}
            >
              ⟳ Acak Lagi
            </button>
          </div>
        </section>
      )}

      {/* ===== Daftar Kata ===== */}
      <section className="content">
        <div className="content-head">
          <h3>{q ? `Hasil pencarian "${q}"` : 'Semua Kosakata'}</h3>
          <span className="count-badge">{total} kata</span>
        </div>

        {loading ? (
          <div className="grid">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="card skeleton" />
            ))}
          </div>
        ) : data.length === 0 ? (
          <div className="empty">
            <span>ᨊ</span>
            <p>Tidak ada kata yang cocok dengan "{q}"</p>
          </div>
        ) : (
          <div className="grid">
            {data.map((k) => (
              <article key={k.kata_makassar} className="card" onClick={() => setDetail(k)}>
                <KataImg kata={k} w={400} h={300} />
                <div className="card-body">
                  <h4>{k.kata_makassar}</h4>
                  <p>{k.arti_indonesia}</p>
                </div>
              </article>
            ))}
          </div>
        )}

        {totalPages > 1 && (
          <div className="pagination">
            <button disabled={page === 0} onClick={() => gotoPage(page - 1)}>
              ← Sebelumnya
            </button>
            <span>
              Hal. {page + 1} / {totalPages}
            </span>
            <button disabled={page >= totalPages - 1} onClick={() => gotoPage(page + 1)}>
              Berikutnya →
            </button>
          </div>
        )}
      </section>

      <footer className="footer">
        <p>
          Kamus Bahasa Makassar © 2026 — <em>Siri' na pacce</em>, abbulo sibatang.
        </p>
      </footer>

      {/* ===== Modal Detail ===== */}
      {detail && (
        <DetailModal
          kata={detail}
          onClose={() => setDetail(null)}
          onChanged={() => {
            fetchData(q, page);
            setDetail(null);
          }}
          notify={notify}
        />
      )}

      {/* ===== Modal Tambah ===== */}
      {showTambah && (
        <TambahModal
          onClose={() => setShowTambah(false)}
          onSaved={() => {
            setShowTambah(false);
            fetchData(q, page);
            notify('Kata berhasil ditambahkan');
          }}
          notify={notify}
        />
      )}

      {toast && <div className={`toast ${toast.ok ? '' : 'toast-err'}`}>{toast.msg}</div>}
    </main>
  );
}

function DetailModal({ kata, onClose, onChanged, notify }) {
  const [uploading, setUploading] = useState(false);
  const [kalimat, setKalimat] = useState(null);
  const [aiLoading, setAiLoading] = useState(false);
  const fileRef = useRef(null);

  const buatKalimat = async () => {
    setAiLoading(true);
    setKalimat(null);
    try {
      const res = await fetch(
        `${API}/api/kata/${encodeURIComponent(kata.kata_makassar)}/kalimat?jumlah=3`
      );
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        notify(json?.error || 'Layanan AI tidak terjangkau, coba lagi', false);
        return;
      }
      setKalimat(json.kalimat);
    } catch {
      notify('Layanan AI tidak terjangkau, coba lagi', false);
    } finally {
      setAiLoading(false);
    }
  };

  const uploadGambar = async (file) => {
    if (!file) return;
    setUploading(true);
    const form = new FormData();
    form.append('gambar', file);
    try {
      const res = await fetch(`${API}/api/kata/${encodeURIComponent(kata.kata_makassar)}/gambar`, {
        method: 'POST',
        body: form,
      });
      if (!res.ok) throw new Error();
      notify('Gambar tersimpan di MinIO');
      onChanged();
    } catch {
      notify('Gagal mengunggah gambar', false);
    } finally {
      setUploading(false);
    }
  };

  const hapus = async () => {
    if (!confirm(`Hapus kata "${kata.kata_makassar}"?`)) return;
    const res = await fetch(`${API}/api/kata/${encodeURIComponent(kata.kata_makassar)}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      notify('Kata dihapus');
      onChanged();
    } else notify('Gagal menghapus', false);
  };

  return (
    <div className="overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <button className="modal-close" onClick={onClose}>
          ✕
        </button>
        <KataImg kata={kata} w={800} h={500} className="modal-img" />
        <div className="modal-body">
          <h2>{kata.kata_makassar}</h2>
          <p className="modal-arti">{kata.arti_indonesia}</p>

          <div className="ai-section">
            <button className="btn btn-gold" disabled={aiLoading} onClick={buatKalimat}>
              {aiLoading ? 'Membuat kalimat…' : '✨ Buat Contoh Kalimat (AI)'}
            </button>
            {aiLoading && <p className="ai-hint">AI sedang menyusun kalimat…</p>}
            {kalimat && (
              <ol className="ai-kalimat">
                {kalimat.map((k, i) => (
                  <li key={i}>
                    <p className="ai-mks">{k.makassar}</p>
                    {k.indonesia && <p className="ai-ind">{k.indonesia}</p>}
                  </li>
                ))}
              </ol>
            )}
          </div>

          <div className="modal-actions">
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => uploadGambar(e.target.files[0])}
            />
            <button className="btn btn-maroon" disabled={uploading} onClick={() => fileRef.current.click()}>
              {uploading ? 'Mengunggah…' : kata.gambar ? 'Ganti Gambar' : 'Unggah Gambar'}
            </button>
            <button className="btn btn-danger" onClick={hapus}>
              Hapus Kata
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function TambahModal({ onClose, onSaved, notify }) {
  const [kata, setKata] = useState('');
  const [arti, setArti] = useState('');
  const [saving, setSaving] = useState(false);

  const simpan = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch(`${API}/api/kata`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kata_makassar: kata, arti_indonesia: arti }),
      });
      if (res.status === 409) {
        notify('Kata sudah ada di kamus', false);
      } else if (!res.ok) {
        throw new Error();
      } else {
        onSaved();
      }
    } catch {
      notify('Gagal menyimpan', false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="overlay" onClick={onClose}>
      <form className="modal modal-form" onClick={(e) => e.stopPropagation()} onSubmit={simpan}>
        <button type="button" className="modal-close" onClick={onClose}>
          ✕
        </button>
        <h2>Tambah Kata Baru</h2>
        <label>
          Kata Makassar
          <input value={kata} onChange={(e) => setKata(e.target.value)} placeholder="mis. karaeng" required />
        </label>
        <label>
          Arti Indonesia
          <input value={arti} onChange={(e) => setArti(e.target.value)} placeholder="mis. raja / tuan" required />
        </label>
        <button className="btn btn-maroon" disabled={saving}>
          {saving ? 'Menyimpan…' : 'Simpan Kata'}
        </button>
      </form>
    </div>
  );
}
