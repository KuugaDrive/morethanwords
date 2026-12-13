from datetime import date
from typing import Any

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware

from app.bogor_analysis import (
    attach_bogor_exposure_to_records,
    compute_earthquake_exposure,
    get_bogor_dataset,
    lookup_nearest_bogor_cell,
    resolve_bogor_district_centroid,
    run_bogor_zone_clustering,
)
from app.clustering import run_earthquake_clustering
from app.config import settings
from app.magma_client import magma_client

app = FastAPI(
    title="GeoCluster-ID API",
    description=(
        "Backend proxy MAGMA Open API v2 dan mesin analisis klaster kesiapsiagaan "
        "bencana gempa bumi."
    ),
    version="0.3.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=False,
    allow_methods=["GET"],
    allow_headers=["*"],
)


def _resolve_date_range(
    start_date: date | None,
    end_date: date | None,
) -> tuple[str | None, str | None]:
    """
    Memvalidasi rentang tanggal opsional (YYYY-MM-DD, WIB).
    Jika keduanya kosong, mengembalikan (None, None) agar menarik seluruh periode tersedia.
    """
    if start_date and end_date and start_date > end_date:
        raise HTTPException(
            status_code=422,
            detail="Parameter start_date tidak boleh lebih besar dari end_date.",
        )

    return (
        start_date.isoformat() if start_date else None,
        end_date.isoformat() if end_date else None,
    )


def build_attribution(
    fetched_at: str,
    cache_hit: bool,
    ttl_seconds: int,
    search: str | None = None,
    start_date: str | None = None,
    end_date: str | None = None,
    source_meta: dict[str, Any] | None = None,
) -> dict[str, Any]:
    payload: dict[str, Any] = {
        "source": "MAGMA Indonesia, PVMBG",
        "last_updated": fetched_at,
        "cache_hit": cache_hit,
        "cache_ttl_seconds": ttl_seconds,
        "disclaimer": (
            "Bukan kanal peringatan resmi PVMBG. "
            "Status dan tingkat aktivitas resmi selalu mengacu pada MAGMA Indonesia, PVMBG."
        ),
        "filter": {
            "search": search or None,
            "start_date": start_date,
            "end_date": end_date,
            "time_zone": "WIB",
        },
    }
    if start_date or end_date:
        payload["date_range"] = {
            "start_date": start_date,
            "end_date": end_date,
            "time_zone": "WIB",
        }
    if source_meta:
        payload["source_meta"] = source_meta
    return payload


@app.get("/health")
async def health_check():
    """Memastikan server backend dan cache Valkey berjalan normal."""
    valkey_ok = await magma_client.ping_cache()
    return {
        "status": "ok" if valkey_ok else "degraded",
        "valkey_connected": valkey_ok,
        "mode": "mock" if settings.use_mock_data else "live_magma_v2",
        "default_search": settings.default_earthquake_search or None,
    }


@app.get("/api/v1/disasters/sample")
async def get_disaster_sample(
    search: str | None = Query(
        default=settings.default_earthquake_search,
        max_length=100,
        description=(
            "Filter wilayah/kabupaten (case-insensitive partial match). "
            "Default: 'Bogor'. Kirim string kosong untuk seluruh Indonesia."
        ),
    ),
    start_date: date | None = Query(
        default=None,
        description="Tanggal mulai opsional (YYYY-MM-DD, WIB). Kosong = semua waktu.",
    ),
    end_date: date | None = Query(
        default=None,
        description="Tanggal akhir opsional (YYYY-MM-DD, WIB). Kosong = semua waktu.",
    ),
):
    """Endpoint uji coba tarikan data gempa bumi + cache Valkey + atribusi wajib MAGMA."""
    resolved_start, resolved_end = _resolve_date_range(start_date, end_date)
    normalized_search = (search or "").strip() or None
    try:
        result = await magma_client.fetch_earthquakes(
            start_date=resolved_start,
            end_date=resolved_end,
            search=normalized_search,
        )
    except RuntimeError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=502,
            detail="Gagal mengambil data gempa bumi dari layanan sumber.",
        ) from exc

    return {
        "meta": build_attribution(
            fetched_at=result["fetched_at"],
            cache_hit=result["cache_hit"],
            ttl_seconds=result["cache_ttl_seconds"],
            search=normalized_search,
            start_date=resolved_start,
            end_date=resolved_end,
            source_meta=result.get("source_meta"),
        ),
        "records": result["data"],
    }


@app.get("/api/v1/clusters")
async def get_earthquake_clusters(
    n_clusters: int = Query(
        default=3,
        ge=2,
        le=3,
        description="Jumlah klaster kesiapsiagaan yang diinginkan (antara 2 sampai 3).",
    ),
    search: str | None = Query(
        default=settings.default_earthquake_search,
        max_length=100,
        description=(
            "Filter wilayah/kabupaten (case-insensitive partial match). "
            "Default: 'Bogor'. Kirim string kosong untuk seluruh Indonesia."
        ),
    ),
    start_date: date | None = Query(
        default=None,
        description="Tanggal mulai periode gempa opsional (YYYY-MM-DD, WIB). Kosong = semua waktu.",
    ),
    end_date: date | None = Query(
        default=None,
        description="Tanggal akhir periode gempa opsional (YYYY-MM-DD, WIB). Kosong = semua waktu.",
    ),
    impact_radius_km: float | None = Query(
        default=None,
        ge=5.0,
        le=100.0,
        description="Radius analisis keterpaparan Kab. Bogor (km). Kosong = adaptif sesuai magnitudo.",
    ),
    algorithm: str = Query(
        default="kmeans",
        pattern="^(kmeans|gmm|agglomerative)$",
        description="Algoritma klasterisasi ML: kmeans, gmm, atau agglomerative.",
    ),
):
    """Menjalankan unsupervised clustering K-Means untuk profil kesiapsiagaan gempa bumi."""
    resolved_start, resolved_end = _resolve_date_range(start_date, end_date)
    normalized_search = (search or "").strip() or None
    try:
        result = await magma_client.fetch_earthquakes(
            start_date=resolved_start,
            end_date=resolved_end,
            search=normalized_search,
        )
    except RuntimeError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=502,
            detail="Gagal mengambil data gempa bumi dari layanan sumber.",
        ) from exc

    records = result.get("data")
    if not isinstance(records, list):
        raise HTTPException(
            status_code=502,
            detail="Format data sumber tidak sesuai untuk diproses clustering.",
        )

    clustering_result = run_earthquake_clustering(
        records=records,
        n_clusters=n_clusters,
        algorithm=algorithm,
    )

    records_with_exposure = attach_bogor_exposure_to_records(
        records=clustering_result["records"],
        radius_km=impact_radius_km,
    )

    return {
        "meta": build_attribution(
            fetched_at=result["fetched_at"],
            cache_hit=result["cache_hit"],
            ttl_seconds=result["cache_ttl_seconds"],
            search=normalized_search,
            start_date=resolved_start,
            end_date=resolved_end,
            source_meta=result.get("source_meta"),
        ),
        "model": clustering_result["model"],
        "cluster_summary": clustering_result["cluster_summary"],
        "cluster_profiles": clustering_result["cluster_profiles"],
        "records": records_with_exposure,
    }


@app.get("/api/v1/bogor/deep-dive")
async def get_bogor_deep_dive(
    n_clusters: int = Query(
        default=3,
        ge=2,
        le=3,
        description="Jumlah klaster zona kesiapsiagaan Kab. Bogor (2 atau 3).",
    ),
    search: str | None = Query(
        default=settings.default_earthquake_search,
        max_length=100,
        description="Filter wilayah gempa MAGMA untuk pembobotan paparan seismik.",
    ),
    start_date: date | None = Query(
        default=None,
        description="Tanggal mulai periode gempa opsional (YYYY-MM-DD, WIB).",
    ),
    end_date: date | None = Query(
        default=None,
        description="Tanggal akhir periode gempa opsional (YYYY-MM-DD, WIB).",
    ),
):
    """
    Studi kasus deep-dive Kabupaten Bogor:
    Menggabungkan data keterpaparan spasial (penduduk, bangunan, RS, sekolah) dari data-maben
    dengan data kejadian gempa MAGMA untuk klasterisasi 812 zona kesiapsiagaan.
    """
    ds = get_bogor_dataset()
    if not ds.available:
        raise HTTPException(
            status_code=503,
            detail="Dataset spasial Kabupaten Bogor belum tersedia di server.",
        )

    resolved_start, resolved_end = _resolve_date_range(start_date, end_date)
    normalized_search = (search or "").strip() or None

    # Tarik data gempa MAGMA dari cache Valkey (atau live jika cache kosong)
    earthquake_records: list[dict[str, Any]] = []
    meta_payload: dict[str, Any]
    try:
        result = await magma_client.fetch_earthquakes(
            start_date=resolved_start,
            end_date=resolved_end,
            search=normalized_search,
        )
        earthquake_records = result.get("data") or []
        meta_payload = build_attribution(
            fetched_at=result["fetched_at"],
            cache_hit=result["cache_hit"],
            ttl_seconds=result["cache_ttl_seconds"],
            search=normalized_search,
            start_date=resolved_start,
            end_date=resolved_end,
            source_meta=result.get("source_meta"),
        )
    except Exception:
        # Jika MAGMA sementara gagal, tetap sajikan analisis keterpaparan Kab. Bogor tanpa bobot seismik
        meta_payload = {
            "source": "MAGMA Indonesia, PVMBG + Dataset Spasial Kab. Bogor (data-maben)",
            "disclaimer": (
                "Bukan kanal peringatan resmi PVMBG. "
                "Klasterisasi zona digunakan untuk edukasi & perencanaan kesiapsiagaan."
            ),
        }

    meta_payload["exposure_sources"] = ds.summary.get("sources", [])

    analysis = run_bogor_zone_clustering(
        earthquake_records=earthquake_records,
        n_clusters=n_clusters,
    )
    return {
        "meta": meta_payload,
        **analysis,
    }


@app.get("/api/v1/bogor/exposure")
async def get_bogor_earthquake_exposure(
    lat: float = Query(..., ge=-90.0, le=90.0, description="Lintang episenter gempa"),
    lon: float = Query(..., ge=-180.0, le=180.0, description="Bujur episenter gempa"),
    magnitude: float | None = Query(default=None, description="Magnitudo gempa (SR)"),
    depth_km: float | None = Query(default=None, description="Kedalaman gempa (km)"),
    radius_km: float = Query(
        default=25.0,
        ge=5.0,
        le=100.0,
        description="Radius estimasi keterpaparan di Kab. Bogor (km)",
    ),
):
    """Menghitung ulang estimasi penduduk, bangunan, dan fasilitas Kab. Bogor dalam radius tertentu."""
    return compute_earthquake_exposure(
        lat=lat,
        lon=lon,
        magnitude=magnitude,
        depth_km=depth_km,
        radius_km=radius_km,
    )


@app.get("/api/v1/geohazard/location")
async def get_geohazard_location(
    lat: float = Query(..., ge=-11.5, le=6.5, description="Lintang koordinat Indonesia (-11.5 s.d. 6.5)"),
    lng: float = Query(..., ge=94.5, le=141.5, description="Bujur koordinat Indonesia (94.5 s.d. 141.5)"),
):
    """
    Proxy point-in-polygon PVMBG Geospatial API (`/api/public/geohazard/my-location`):
    mengembalikan zonasi resmi Gunung Api (KRB), Gerakan Tanah, Gempabumi (KRB), dan Tsunami
    beserta konteks keterpaparan grid Kabupaten Bogor jika titik berada di wilayah Bogor.
    """
    try:
        result = await magma_client.fetch_geohazard_location(lat=lat, lng=lng)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=502,
            detail="Gagal mengambil zonasi multi-bahaya geologi dari PVMBG.",
        ) from exc

    bogor_cell = lookup_nearest_bogor_cell(lat=lat, lon=lng)
    return {
        **result,
        "bogor_grid_exposure": bogor_cell,
    }


@app.get("/api/v1/ground-movement")
async def get_ground_movement_reports(
    search: str | None = Query(
        default=settings.default_earthquake_search,
        max_length=100,
        description="Filter wilayah/kata kunci laporan gerakan tanah PVMBG (default: 'Bogor', kosong = nasional).",
    ),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
):
    """
    Mengambil daftar Laporan Tanggapan & Penyelidikan Geologi Gerakan Tanah resmi PVMBG
    (`/api/v2/ground-movement/filter`) beserta konteks keterpaparan Kab. Bogor bila tersedia koordinat.
    """
    resolved_start, resolved_end = _resolve_date_range(start_date, end_date)
    normalized_search = (search or "").strip() or None
    try:
        result = await magma_client.fetch_ground_movements(
            search=normalized_search,
            start_date=resolved_start,
            end_date=resolved_end,
        )
    except RuntimeError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=502,
            detail="Gagal mengambil laporan gerakan tanah dari MAGMA API.",
        ) from exc

    enriched_records: list[dict[str, Any]] = []
    for rec in result.get("data") or []:
        item = dict(rec)
        lat = rec.get("latitude")
        lon = rec.get("longitude")
        try:
            lat_f = float(lat) if lat is not None else None
            lon_f = float(lon) if lon is not None else None
        except (TypeError, ValueError):
            lat_f, lon_f = None, None

        if lat_f and lon_f and abs(lat_f) > 0.1 and abs(lon_f) > 0.1:
            item["resolved_location"] = {
                "lat": lat_f,
                "lon": lon_f,
                "district": rec.get("kecamatan"),
                "source": "gps_magma",
            }
            item["bogor_exposure"] = compute_earthquake_exposure(
                lat=lat_f,
                lon=lon_f,
                radius_km=10.0,
            )
        else:
            fallback = resolve_bogor_district_centroid(
                kecamatan=rec.get("kecamatan"),
                judul=rec.get("judul"),
            )
            if fallback:
                item["resolved_location"] = fallback
                item["bogor_exposure"] = compute_earthquake_exposure(
                    lat=fallback["lat"],
                    lon=fallback["lon"],
                    radius_km=10.0,
                )
            else:
                item["resolved_location"] = None
                item["bogor_exposure"] = None
        enriched_records.append(item)

    return {
        "meta": build_attribution(
            fetched_at=result["fetched_at"],
            cache_hit=result["cache_hit"],
            ttl_seconds=result["cache_ttl_seconds"],
            search=normalized_search,
            start_date=resolved_start,
            end_date=resolved_end,
            source_meta=result.get("source_meta"),
        ),
        "records": enriched_records,
    }


@app.get("/api/v1/ground-movement/{report_id}")
async def get_ground_movement_report_detail(report_id: str):
    """Mengambil isi lengkap (narasi geologi & rekomendasi teknis) laporan gerakan tanah resmi PVMBG."""
    try:
        result = await magma_client.fetch_ground_movement_detail(report_id=report_id)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=502,
            detail="Gagal mengambil detail laporan gerakan tanah dari MAGMA API.",
        ) from exc

    return {
        "meta": build_attribution(
            fetched_at=result["fetched_at"],
            cache_hit=result["cache_hit"],
            ttl_seconds=result["cache_ttl_seconds"],
        ),
        "detail": result["data"],
    }


@app.get("/api/v1/volcanoes/var")
async def get_volcano_var_reports(
    scope: str = Query(
        default="bogor_regional",
        description="'bogor_regional' (Salak, Gede & Jabar/Selat Sunda) atau 'all' (seluruh Indonesia).",
    ),
):
    """
    Mengambil Laporan Aktivitas Gunung Api (VAR 24 jam/6 jam) resmi PVMBG (`/api/v2/volcano/var`)
    beserta estimasi keterpaparan Kabupaten Bogor untuk Gunung Salak (SAL) dan Gunung Gede (GED).
    """
    try:
        result = await magma_client.fetch_volcano_var_list()
    except RuntimeError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=502,
            detail="Gagal mengambil laporan aktivitas gunung api (VAR) dari MAGMA API.",
        ) from exc

    all_vars = result.get("data") or []
    priority_order = ["SAL", "GED", "TPR", "PAP", "GUN", "CER", "GAL", "KRA"]

    if scope == "bogor_regional":
        filtered = [
            v for v in all_vars
            if (v.get("gunung_api") or {}).get("code") in priority_order
        ]
        filtered.sort(
            key=lambda v: priority_order.index((v.get("gunung_api") or {}).get("code"))
        )
    else:
        filtered = sorted(
            all_vars,
            key=lambda v: (
                0 if (v.get("gunung_api") or {}).get("code") in ("SAL", "GED") else 1,
                -int((v.get("gunung_api") or {}).get("status") or 1),
                str((v.get("gunung_api") or {}).get("nama") or ""),
            ),
        )

    enriched: list[dict[str, Any]] = []
    for v in filtered:
        item = dict(v)
        ga = v.get("gunung_api") or {}
        code = ga.get("code")
        coords = ga.get("koordinat") or {}
        lat = coords.get("latitude")
        lon = coords.get("longitude")
        item["is_bogor_border"] = code in ("SAL", "GED")
        if code in ("SAL", "GED") and lat is not None and lon is not None:
            item["bogor_exposure"] = compute_earthquake_exposure(
                lat=lat,
                lon=lon,
                radius_km=10.0 if code == "SAL" else 15.0,
            )
        else:
            item["bogor_exposure"] = None
        enriched.append(item)

    return {
        "meta": build_attribution(
            fetched_at=result["fetched_at"],
            cache_hit=result["cache_hit"],
            ttl_seconds=result["cache_ttl_seconds"],
            source_meta={"total_indonesia": len(all_vars), "scope": scope},
        ),
        "records": enriched,
    }
