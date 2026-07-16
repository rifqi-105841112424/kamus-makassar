"""API Kamus Bahasa Makassar - Indonesia (FastAPI + MongoDB).

Jalankan:
    python -m uvicorn api_kamus:app --reload

Dokumentasi interaktif: http://127.0.0.1:8000/docs
"""
from fastapi import FastAPI, HTTPException, Query
from pymongo import MongoClient

app = FastAPI(
    title="API Kamus Bahasa Makassar",
    description="Kamus bahasa Makassar (basa Mangkasara') - Indonesia, 655 entri.",
    version="1.0.0",
)

client = MongoClient("mongodb://localhost:27017", serverSelectionTimeoutMS=5000)
col = client["kamus"]["makassar"]

FIELDS = {"_id": 0}


@app.get("/")
def info():
    return {
        "nama": "API Kamus Bahasa Makassar - Indonesia",
        "jumlah_kata": col.count_documents({}),
        "endpoint": {
            "GET /kata": "daftar kata (paginasi: ?limit=&skip=)",
            "GET /kata/{kata}": "cari satu kata Makassar persis",
            "GET /cari?q=": "cari di kata Makassar maupun arti Indonesia",
            "GET /terjemah/indonesia?q=": "cari kata Makassar dari arti Indonesia",
            "GET /acak": "satu kata acak",
        },
    }


@app.get("/kata")
def daftar_kata(limit: int = Query(20, ge=1, le=100), skip: int = Query(0, ge=0)):
    total = col.count_documents({})
    data = list(col.find({}, FIELDS).sort("kata_makassar", 1).skip(skip).limit(limit))
    return {"total": total, "skip": skip, "limit": limit, "data": data}


@app.get("/kata/{kata}")
def satu_kata(kata: str):
    doc = col.find_one({"kata_makassar": kata}, FIELDS)
    if not doc:
        # coba tanpa memedulikan besar-kecil huruf
        doc = col.find_one(
            {"kata_makassar": {"$regex": f"^{kata}$", "$options": "i"}}, FIELDS
        )
    if not doc:
        raise HTTPException(status_code=404, detail=f"Kata '{kata}' tidak ditemukan")
    return doc


@app.get("/cari")
def cari(q: str = Query(..., min_length=1), limit: int = Query(20, ge=1, le=100)):
    data = list(
        col.find(
            {
                "$or": [
                    {"kata_makassar": {"$regex": q, "$options": "i"}},
                    {"arti_indonesia": {"$regex": q, "$options": "i"}},
                ]
            },
            FIELDS,
        ).limit(limit)
    )
    return {"query": q, "jumlah": len(data), "data": data}


@app.get("/terjemah/indonesia")
def terjemah_dari_indonesia(q: str = Query(..., min_length=1), limit: int = Query(20, ge=1, le=100)):
    data = list(
        col.find({"arti_indonesia": {"$regex": q, "$options": "i"}}, FIELDS).limit(limit)
    )
    if not data:
        raise HTTPException(status_code=404, detail=f"Tidak ada kata Makassar untuk '{q}'")
    return {"query": q, "jumlah": len(data), "data": data}


@app.get("/acak")
def kata_acak():
    docs = list(col.aggregate([{"$sample": {"size": 1}}, {"$project": FIELDS}]))
    return docs[0]
