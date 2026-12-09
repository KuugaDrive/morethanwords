from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware

from app.clustering import run_volcano_clustering
from app.config import settings
from app.magma_client import magma_client

app = FastAPI(
    title="GeoCluster-ID API",
    description="Backend proxy MAGMA API dan mesin analisis klaster kesiapsiagaan bencana geologi.",
    version="0.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=False,
    allow_methods=["GET"],
    allow_headers=["*"],
)


def build_attribution(fetched_at: str, cache_hit: bool, ttl_seconds: int) -> dict:
    return {
        "source": "MAGMA Indonesia, PVMBG",
        "last_updated": fetched_at,
        "cache_hit": cache_hit,
        "cache_ttl_seconds": ttl_seconds,
        "disclaimer": (
            "Aplikasi GeoCluster-ID bukan merupakan kanal peringatan resmi PVMBG. "
            "Status dan tingkat aktivitas resmi tetap mengacu pada MAGMA Indonesia."
        ),
    }


@app.get("/health")
async def health_check():
    """Memastikan server backend dan cache Valkey berjalan normal."""
    valkey_ok = await magma_client.ping_cache()
    return {
        "status": "ok" if valkey_ok else "degraded",
        "valkey_connected": valkey_ok,
        "mode": "mock" if settings.use_mock_data else "live_magma",
    }


@app.get("/api/v1/disasters/sample")
async def get_disaster_sample():
    """Endpoint uji coba tarikan data + cache + atribusi wajib MAGMA."""
    try:
        result = await magma_client.fetch_data(
            endpoint="/v1/volcanoes",  # TODO (10 Des): Sesuaikan dengan endpoint resmi
            cache_key="volcanoes_summary",
        )
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Gagal mengambil data: {exc}") from exc

    return {
        "meta": build_attribution(
            fetched_at=result["fetched_at"],
            cache_hit=result["cache_hit"],
            ttl_seconds=result["cache_ttl_seconds"],
        ),
        "records": result["data"],
    }


@app.get("/api/v1/clusters")
async def get_volcano_clusters(
    n_clusters: int = Query(
        default=3,
        ge=2,
        le=3,
        description="Jumlah klaster kesiapsiagaan yang diinginkan (antara 2 sampai 3).",
    ),
):
    """Menjalankan unsupervised clustering KMeans untuk profil kesiapsiagaan gunung api."""
    try:
        result = await magma_client.fetch_data(
            endpoint="/v1/volcanoes",  # TODO (10 Des): Sesuaikan dengan endpoint resmi
            cache_key="volcanoes_summary",
        )
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Gagal mengambil data: {exc}") from exc

    raw_data = result["data"]
    if isinstance(raw_data, dict) and isinstance(raw_data.get("data"), list):
        records = raw_data["data"]
    elif isinstance(raw_data, list):
        records = raw_data
    else:
        raise HTTPException(
            status_code=502,
            detail="Format data sumber tidak sesuai untuk diproses clustering.",
        )

    clustering_result = run_volcano_clustering(records=records, n_clusters=n_clusters)

    return {
        "meta": build_attribution(
            fetched_at=result["fetched_at"],
            cache_hit=result["cache_hit"],
            ttl_seconds=result["cache_ttl_seconds"],
        ),
        "model": clustering_result["model"],
        "cluster_profiles": clustering_result["cluster_profiles"],
        "records": clustering_result["records"],
    }
