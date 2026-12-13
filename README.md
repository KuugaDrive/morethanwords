# GeoCluster-ID

Dashboard pemetaan multi-bahaya geologi dan analisis kesiapsiagaan wilayah berbasis **MAGMA Indonesia Open API v2 (PVMBG)**, dengan studi kasus mendalam pada **Kabupaten Bogor** (41 kecamatan, ~5,5 juta jiwa, dipetakan ke 812 sel grid ~2x2 km).

Demo live: https://geocluster-budiluhur.online

---

## Latar Belakang

Kabupaten Bogor berada di antara dua gunung api aktif (Gunung Salak dan Gunung Gede) sekaligus memiliki kontur berbukit yang sangat rawan gerakan tanah. Di sisi lain, saat mengecek data MAGMA API v2 untuk kata kunci `"Bogor"`, kajian gempa bumi yang tercatat hanya 1 kejadian (tahun 2017), sementara laporan gerakan tanah, zonasi kerentanan, dan aktivitas gunung api di sekitarnya jauh lebih sering relevan bagi warga maupun pemerintah daerah.

Karena itu, GeoCluster-ID dibangun sebagai sistem **multi-bencana** yang menggabungkan:

1. **Data bahaya resmi PVMBG (MAGMA Open API v2)**: Geohazard Location Awareness, layer peta WMS Jawa Barat (`stakeholder_pvmbg:Jabar_Zonasi`), laporan tanggapan gerakan tanah, laporan aktivitas gunung api (VAR), dan kajian gempa bumi nasional.
2. **Data keterpaparan spasial Kabupaten Bogor**: populasi, jumlah bangunan, sekolah, rumah sakit, dan kantor pemda yang dipraproses menjadi 812 sel grid ringan agar cepat dirender di browser.
3. **Analitik Machine Learning**: pengelompokan profil risiko menggunakan K-Means, Agglomerative Clustering, dan Gaussian Mixture (dievaluasi dengan *Silhouette Score* dan *Davies-Bouldin Index*), deteksi anomali (*Isolation Forest*), serta pencarian kejadian serupa (*Nearest Neighbors*).

---

## Fitur Utama

- **Peta Interaktif Multi-Bahaya (Leaflet + OpenStreetMap + WMS PVMBG)**
  - 4 mode layer pada 812 grid Kab. Bogor: Klaster Multi-Bahaya, Gerakan Tanah, KRB Gunung Api (Salak & Gede), dan KRB Gempabumi.
  - Overlay opsional: raster WMS resmi PVMBG Jawa Barat, batas kabupaten, marker RS, kantor pemda, serta puncak G. Salak & G. Gede.
  - Klik titik mana saja di peta (atau gunakan tombol *Cek Lokasi Saya* via GPS) untuk membaca zonasi bahaya geologi secara langsung dari Geospatial API PVMBG.
- **Simulasi Dampak Multi-Bencana**
  - Menghitung estimasi penduduk, bangunan, sekolah, rumah sakit, dan kantor pemerintahan dalam radius tertentu (km) untuk skenario longsor, erupsi G. Salak / G. Gede, dan gempa bumi, disertai checklist kesiapsiagaan yang menyesuaikan jenis bahayanya.
- **Analisis 41 Kecamatan Kab. Bogor & Ekspor CSV**
  - Peringkat kesiapsiagaan kecamatan berdasarkan gabungan bahaya PVMBG dan keterpaparan penduduk/fasilitas, lengkap dengan filter cepat per ancaman dan unduh CSV.
- **Katalog Multi-Bencana & Evaluasi Model ML**
  - Tab **Gerakan Tanah**: daftar laporan tanggapan PVMBG (dengan fallback koordinat centroid kecamatan jika GPS lapangan kosong di API) + 68 zona rawan tinggi Kab. Bogor.
  - Tab **Gunung Api**: laporan VAR resmi PVMBG (termasuk foto visual G. Salak & G. Gede) + 21 zona KRB Kab. Bogor.
  - Tab **Gempa Bumi**: filter kajian gempa MAGMA, perbandingan 3 algoritma klastering (*K-Means*, *Agglomerative*, *GMM*), penanda anomali, dan pemisahan tegas antara **Bagian A (Data Resmi MAGMA)** dan **Bagian B (Analitik GeoCluster-ID)**.

---

## Arsitektur Sistem

```
Browser (React + Vite + Tailwind + Leaflet)
   |
   |  HTTP /api/* (Nginx reverse proxy di container frontend)
   v
FastAPI Backend (backend/app)
   |-- Scikit-Learn (KMeans, Agglomerative, GMM, IsolationForest, NearestNeighbors)
   |-- Data Grid Bogor praproses (backend/app/data_bogor/*.json & .geojson)
   |-- Valkey 8 AOF (cache Bearer Token + cache respons API, TTL 300 dtk)
   v
MAGMA Indonesia Open API v2 (https://vsi.esdm.go.id/data)
```

### Endpoint MAGMA Open API v2 yang Digunakan

| Domain | Endpoint MAGMA v2 | Autentikasi |
| :--- | :--- | :--- |
| Autentikasi | `POST /api/login/stakeholder` | `app_id` & `secret_key` (disimpan di Valkey AOF) |
| Geohazard Location | `GET /api/public/geohazard/my-location` | Publik |
| Layer Peta WMS | `GET /api/public/geohazard/map-layer/wms` | Publik (`stakeholder_pvmbg:Jabar_Zonasi`) |
| Gerakan Tanah | `GET /api/v2/ground-movement/filter` & `/{id}` | Bearer Token |
| Gunung Api (VAR) | `GET /api/v2/volcano/var` | Bearer Token |
| Gempa Bumi | `GET /api/v2/earthquake-tsunami/filter` | Bearer Token |

### Endpoint Backend Lokal (`backend/app/main.py`)

- `GET /health` — cek status backend, Valkey, dan mode data.
- `GET /api/v1/clusters` — klasterisasi kajian gempa MAGMA (mendukung `algorithm`, `n_clusters`, `search`, `start_date`, `end_date`).
- `GET /api/v1/bogor/deep-dive` — analisis 812 grid dan 41 kecamatan Kab. Bogor.
- `GET /api/v1/bogor/exposure` — kalkulasi keterpaparan dalam radius `lat`, `lon`, `radius_km`.
- `GET /api/v1/geohazard/location` — proxy + cache untuk Geohazard Location Awareness PVMBG.
- `GET /api/v1/ground-movement` & `GET /api/v1/ground-movement/{report_id}` — daftar dan detail laporan gerakan tanah.
- `GET /api/v1/volcanoes/var` — laporan aktivitas gunung api (default lingkup Bogor/Jabar/Selat Sunda).

---

## Cara Menjalankan Secara Lokal

Prasyarat: Docker dan Docker Compose sudah terpasang.

1. Salin berkas contoh environment:
   ```bash
   cp env.example .env
   ```
2. Atur konfigurasi di `.env`:
   - Untuk **mode live MAGMA API v2**, ubah `USE_MOCK_DATA=false` lalu isi `MAGMA_APP_ID` dan `MAGMA_SECRET_KEY`.
   - Untuk **uji coba lokal tanpa kredensial**, biarkan `USE_MOCK_DATA=true`.
3. Jalankan seluruh layanan (Valkey, FastAPI backend, dan frontend Nginx):
   ```bash
   docker compose up -d --build
   ```
4. Buka di browser:
   - Aplikasi web: `http://localhost:5173`
   - Dokumentasi API (Swagger): `http://localhost:8000/docs`

### Praproses Data Bogor (Opsional)

Hasil praproses ringan sudah tersedia di `backend/app/data_bogor/`, sehingga repo ini langsung bisa dijalankan tanpa mengunduh file mentah (`data-maben/` > 100 MB). Jika ingin membangun ulang dari data mentah:

```bash
node scripts/preprocess_bogor.mjs
python3 scripts/enrich_bogor_pvmbg.py
```

---

## Struktur Direktori

```
.
├── backend/
│   ├── app/
│   │   ├── main.py             # Entrypoint FastAPI & routing API
│   │   ├── magma_client.py     # Klien MAGMA API v2 + Valkey cache & token reuse
│   │   ├── clustering.py       # KMeans, Agglomerative, GMM, IsolationForest, NN
│   │   ├── bogor_analysis.py   # Analisis 812 grid, radius exposure & centroid kecamatan
│   │   ├── config.py           # Pembacaan variabel environment
│   │   └── data_bogor/         # Data grid, fasilitas, dan batas Kab. Bogor
│   ├── Dockerfile
│   └── requirements.txt
├── frontend/
│   ├── public/favicon.svg
│   ├── src/
│   │   ├── api/clusterApi.js
│   │   ├── components/         # Peta, inspektor, simulator, katalog & tabel
│   │   ├── utils/formatters.js
│   │   └── App.jsx
│   ├── Dockerfile              # Multi-stage build (Vite -> Nginx)
│   ├── nginx.conf              # Static hosting + proxy /api & /health ke backend
│   └── vite.config.js
├── scripts/
│   ├── preprocess_bogor.mjs    # Agregasi shapefile/GeoJSON maben ke 812 sel grid
│   └── enrich_bogor_pvmbg.py   # Pengayaan zonasi bahaya tiap grid via API PVMBG
├── docker-compose.yml
└── env.example
```

---

## Kepatuhan Data & Disclaimer

- **Bukan kanal peringatan resmi PVMBG.** Seluruh status resmi aktivitas gunung api, gerakan tanah, dan kajian gempa tetap mengacu pada **MAGMA Indonesia, PVMBG** (`https://magma.esdm.go.id`).
- Data resmi MAGMA ditampilkan tanpa memodifikasi isi aslinya dan dipisahkan dari hasil klasterisasi/simulasi analitik GeoCluster-ID.
- Seluruh permintaan ke MAGMA API melewati backend dengan cache Valkey (TTL default 300 detik, token Bearer disimpan persisten via AOF, tanpa *auto-polling*) untuk menghormati batas *rate limit* PVMBG (1 login/jam, 60 req/menit, 5.000 req/hari).
- Aplikasi ini tidak menggunakan logo resmi PVMBG, Badan Geologi, maupun Kementerian ESDM.

---

## Daftar Komponen Open Source & Dataset

### 1. Docker Base Image

| Komponen | Versi Terpasang | Sumber / URL | Lisensi |
| :--- | :--- | :--- | :--- |
| Python (`python:3.12-slim`) | `3.12-slim` | https://hub.docker.com/_/python | PSF-2.0 (base OS Debian: GPL/MIT/BSD) |
| Node.js (`node:22-alpine`) | `22-alpine` | https://hub.docker.com/_/node | MIT (base OS Alpine: MIT/GPL) |
| Nginx (`nginx:1.27-alpine`) | `1.27-alpine` | https://hub.docker.com/_/nginx | BSD-2-Clause |
| Valkey (`valkey/valkey:8-alpine`) | `8-alpine` | https://hub.docker.com/r/valkey/valkey | BSD-3-Clause |

### 2. Library Backend (Python)

| Komponen | Versi Terpasang | Sumber / URL | Lisensi |
| :--- | :--- | :--- | :--- |
| FastAPI | `0.168.0` | https://github.com/fastapi/fastapi | MIT |
| Uvicorn | `0.56.0` | https://github.com/encode/uvicorn | BSD-3-Clause |
| HTTPX | `0.29.0` | https://github.com/encode/httpx | BSD-3-Clause |
| redis-py (klien Valkey) | `8.2.0` | https://github.com/redis/redis-py | MIT |
| Pydantic | `2.14.4` | https://github.com/pydantic/pydantic | MIT |
| Pydantic Settings | `2.16.4` | https://github.com/pydantic/pydantic-settings | MIT |
| scikit-learn | `1.10.0` | https://github.com/scikit-learn/scikit-learn | BSD-3-Clause |
| pandas | `3.1.2` | https://github.com/pandas-dev/pandas | BSD-3-Clause |
| NumPy | `2.5.5` | https://github.com/numpy/numpy | BSD-3-Clause |
| python-dotenv | `1.2.4` | https://github.com/theskumar/python-dotenv | BSD-3-Clause |

### 3. Library Frontend (JavaScript / React)

| Komponen | Versi Terpasang | Sumber / URL | Lisensi |
| :--- | :--- | :--- | :--- |
| React | `18.3.1` | https://github.com/facebook/react | MIT |
| React DOM | `18.3.1` | https://github.com/facebook/react | MIT |
| Leaflet | `1.9.4` | https://github.com/Leaflet/Leaflet | BSD-2-Clause |
| React Leaflet | `4.2.1` | https://github.com/PaulLeCam/react-leaflet | Hippocratic-2.1 |
| Lucide React | `0.475.0` | https://github.com/lucide-icons/lucide | ISC |
| Vite | `6.4.6` | https://github.com/vitejs/vite | MIT |
| @vitejs/plugin-react | `4.7.0` | https://github.com/vitejs/vite-plugin-react | MIT |
| Tailwind CSS | `3.4.19` | https://github.com/tailwindlabs/tailwindcss | MIT |
| PostCSS | `8.5.35` | https://github.com/postcss/postcss | MIT |
| Autoprefixer | `10.7.1` | https://github.com/postcss/autoprefixer | MIT |

### 4. Peta Dasar & Dataset Eksternal

| Komponen / Dataset | Cakupan | Sumber / URL | Lisensi / Ketentuan |
| :--- | :--- | :--- | :--- |
| MAGMA Indonesia Open API v2 | Gempa bumi, gerakan tanah, VAR gunung api, Location Awareness & WMS Jabar | https://vsi.esdm.go.id/data & https://magma.esdm.go.id | Data publik resmi PVMBG, Badan Geologi KESDM (wajib atribusi & disclaimer) |
| OpenStreetMap Tile Layer | Peta dasar interaktif Indonesia & Kab. Bogor | https://www.openstreetmap.org/copyright | ODbL-1.0 |
| Batas Administrasi & Populasi Kab. Bogor | Batas 41 kecamatan dan sebaran penduduk (`KAB_Bogor`, `Populasi_KAB_Bogor`) | Badan Informasi Geospasial (BIG) & BPS / olahan spasial `data-maben` (praproses di `backend/app/data_bogor/`) | Data publik pemerintah Indonesia |
| Sebaran Bangunan Kab. Bogor | Jejak bangunan teragregasi ke 812 sel grid (`Buildings_KAB_Bogor`) | Google Open Buildings (https://sites.research.google/open-buildings/) | CC BY 4.0 / ODbL-1.0 |
| Fasilitas Publik Kab. Bogor | Titik sekolah, rumah sakit, dan kantor pemda (`Fasilitas_KAB_Bogor`) | OpenStreetMap & Dinas Pendidikan Jawa Barat | ODbL-1.0 & Data Terbuka Pemprov Jabar |

---

## Hasil Audit Kerentanan Dependensi

Audit keamanan dependensi dijalankan pada **13 Desember 2026** terhadap lingkungan produksi backend (image `morethanwords-backend`) dan dependensi frontend (`frontend/package.json`):

| Cakupan | Alat Audit | Perintah | Hasil |
| :--- | :--- | :--- | :--- |
| Backend (Python) | `pip-audit` | `python -m pip_audit --skip-editable` (pada image `morethanwords-backend`) | **0 kerentanan ditemukan** (`No known vulnerabilities found`) |
| Frontend (Node/JS) | `npm audit` | `npm audit` (pada `node:22-alpine` dengan versi terpasang) | **0 kerentanan ditemukan** (`found 0 vulnerabilities`) |

### Praktik Keamanan Tambahan yang Diterapkan

- **Isolasi kredensial**: `MAGMA_APP_ID` dan `MAGMA_SECRET_KEY` hanya dibaca oleh container backend dari `.env` lokal, tidak pernah dikirim ke browser, dan `.env` dikecualikan di `.gitignore` (terverifikasi tidak pernah tercatat di riwayat Git).
- **Container non-root**: proses FastAPI di dalam container backend berjalan menggunakan user non-root (`appuser`).
- **Isolasi jaringan cache**: layanan Valkey tidak diekspos ke port host publik dan hanya dapat diakses melalui jaringan internal Docker (`geocluster_net`).
- **Sanitasi teks laporan**: field HTML rekomendasi/deskripsi dari API eksternal dibersihkan menjadi teks aman di sisi backend sebelum ditampilkan pada komponen UI.

---

## Deklarasi Penggunaan Asisten AI

Dalam pengembangan proyek ini, digunakan asisten AI pemrograman (**Gemini / Antigravity CLI**). Penggunaan asisten AI difokuskan terutama pada **perancangan dan iterasi tampilan antarmuka (frontend UI/UX, styling Tailwind CSS, tata letak responsif, serta perapihan dokumentasi)** agar waktu pengerjaan sisi visual dapat dipangkas secara signifikan.

Dengan begitu, porsi waktu dan perhatian utama pengembang dapat difokuskan pada aspek yang lebih krusial, meliputi:
- perancangan integrasi **MAGMA Open API v2** (autentikasi token persisten, kepatuhan *rate limit*, dan validasi keakuratan data resmi PVMBG),
- arsitektur caching Valkey AOF dan proxy backend,
- pengolahan serta pengayaan data spasial **812 grid dan 41 kecamatan Kabupaten Bogor** terhadap zonasi bahaya PVMBG, serta
- pemodelan, pemilihan fitur, dan evaluasi metode *Machine Learning* (*K-Means*, *Agglomerative*, *Gaussian Mixture*, *Isolation Forest*, dan *Nearest Neighbors*).

Seluruh kode, data, hasil perhitungan, dan konfigurasi yang dihasilkan telah ditinjau, diuji secara langsung, dan diverifikasi terhadap respons API resmi MAGMA Indonesia sebelum diintegrasikan ke repositori.
