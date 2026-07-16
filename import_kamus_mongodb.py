"""Impor kamus_makassar.csv ke MongoDB lokal.

Database : kamus
Koleksi  : makassar
Jalankan : python import_kamus_mongodb.py
"""
import csv
from pathlib import Path

from pymongo import MongoClient, ASCENDING

CSV_PATH = Path(__file__).parent / "kamus_makassar.csv"
MONGO_URI = "mongodb://localhost:27017"


def main() -> None:
    with open(CSV_PATH, newline="", encoding="utf-8") as f:
        rows = list(csv.DictReader(f))

    # Gabungkan entri duplikat (kata sama, arti berbeda)
    merged: dict[str, dict] = {}
    for row in rows:
        kata = row["kata_makassar"]
        if kata in merged:
            if row["arti_indonesia"] not in merged[kata]["arti_indonesia"]:
                merged[kata]["arti_indonesia"] += " / " + row["arti_indonesia"]
        else:
            merged[kata] = row
    docs = list(merged.values())

    client = MongoClient(MONGO_URI, serverSelectionTimeoutMS=5000)
    col = client["kamus"]["makassar"]

    col.drop()  # mulai bersih agar tidak duplikat saat dijalankan ulang
    col.insert_many(docs)
    col.create_index([("kata_makassar", ASCENDING)], unique=True)
    col.create_index([("arti_indonesia", "text"), ("kata_makassar", "text")])

    print(f"Berhasil impor {col.count_documents({})} dokumen ke kamus.makassar")
    print("Contoh dokumen:", col.find_one({}, {"_id": 0}))


if __name__ == "__main__":
    main()
