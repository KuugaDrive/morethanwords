from datetime import date, datetime, timedelta
from typing import Any

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware

from app.clustering import run_earthquake_clustering
from app.config import settings
from app.magma_client import WIB, magma_client

app = FastAPI(
    title="GeoCluster-ID API",
    description=(
        "Backend proxy MAGMA Open API v2 dan mesin analisis klaster kesiapsiagaan "
        "bencana gempa bumi dan tsunami."
    ),
    version="0.2.0",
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
) -> tuple[str, str]:
    """Menentukan rentang tanggal default (60 hari terakhir dalam WIB) & validasi ketat."""
    today_wib = datetime.now(WIB).date()
    resolved_end = end_date or today_wib
    resolved_start = start_date or (resolved_end - timedelta(days=60))

    if resolved_start > resolved_end:
        raise HTTPException(
            status_code=422,
            detail="Parameter start_date tidak boleh lebih besar dari end_date.",
        )

    if (resolved_end - resolved_start).days > 366:
        raise HTTPException(
            status_code=422,
            detail="Rentang tanggal pencarian maksimal adalah 366 hari.",
        )

    return resolved_start.isoformat(), resolved_end.isoformat()


def build_attribution(
    fetched_at: str,
    cache_hit: bool,
    ttl_seconds: int,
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
    }
    if start_date and end_date:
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
    }


@app.get("/api/v1/disasters/sample")
async def get_disaster_sample(
    start_date: date | None = Query(
        default=None,
        description="Tanggal mulai (YYYY-MM-DD, WIB). Default: 60 hari terakhir.",
    ),
    end_date: date | None = Query(
        default=None,
        description="Tanggal akhir (YYYY-MM-DD, WIB). Default: hari ini (WIB).",
    ),
):
    """Endpoint uji coba tarikan data gempa bumi + cache Valkey + atribusi wajib MAGMA."""
    resolved_start, resolved_end = _resolve_date_range(start_date, end_date)
    try:
        result = await magma_client.fetch_earthquakes(
            start_date=resolved_start,
            end_date=resolved_end,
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
    start_date: date | None = Query(
        default=None,
        description="Tanggal mulai periode gempa (YYYY-MM-DD, WIB). Default: 60 hari sebelum end_date.",
    ),
    end_date: date | None = Query(
        default=None,
        description="Tanggal akhir periode gempa (YYYY-MM-DD, WIB). Default: hari ini (WIB).",
    ),
):
    """Menjalankan unsupervised clustering K-Means untuk profil kesiapsiagaan gempa bumi & tsunami."""
    resolved_start, resolved_end = _resolve_date_range(start_date, end_date)
    try:
        result = await magma_client.fetch_earthquakes(
            start_date=resolved_start,
            end_date=resolved_end,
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
            start_date=resolved_start,
            end_date=resolved_end,
            source_meta=result.get("source_meta"),
        ),
        "model": clustering_result["model"],
        "cluster_summary": clustering_result["cluster_summary"],
        "cluster_profiles": clustering_result["cluster_profiles"],
        "records": clustering_result["records"],
    }
