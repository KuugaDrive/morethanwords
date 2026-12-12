from datetime import date
from typing import Any

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware

from app.bogor_analysis import (
    attach_bogor_exposure_to_records,
    compute_earthquake_exposure,
    get_bogor_dataset,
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
