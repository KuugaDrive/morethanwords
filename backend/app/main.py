from datetime import date
from typing import Any

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware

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
        "records": clustering_result["records"],
    }
