import json
import math
from functools import lru_cache
from pathlib import Path
from typing import Any

import numpy as np
from sklearn.cluster import KMeans
from sklearn.metrics import davies_bouldin_score, silhouette_score
from sklearn.preprocessing import StandardScaler

DATA_DIR = Path(__file__).resolve().parent / "data_bogor"
EARTH_RADIUS_KM = 6371.0088

BOGOR_ZONE_PROFILES: dict[int, dict[str, Any]] = {
    0: {
        "zone_code": "ZONA-1",
        "zone_label": "Kesiapsiagaan Dasar (Kepadatan Rendah / Akses Terjaga)",
        "color": "#16a34a",
        "fill_color": "#22c55e",
        "summary": (
            "Zona dengan kepadatan penduduk dan bangunan relatif rendah di Kabupaten Bogor. "
            "Fokus pada literasi kebencanaan warga desa, pemantauan potensi gerakan tanah, "
            "dan kanal resmi PVMBG/MAGMA serta BPBD."
        ),
        "recommended_actions": [
            "Sosialisasi teknik Drop-Cover-Hold On di tingkat RT/RW dan sekolah setempat.",
            "Pantau zona kerentanan gerakan tanah/longsor terutama saat curah hujan tinggi.",
            "Pastikan jalur komunikasi darurat ke posko desa dan BPBD Kabupaten Bogor aktif.",
        ],
    },
    1: {
        "zone_code": "ZONA-2",
        "zone_label": "Zona Bahaya Geologi PVMBG & Akses RS Terbatas",
        "color": "#d97706",
        "fill_color": "#f59e0b",
        "summary": (
            "Zona dengan kerentanan gerakan tanah menengah–tinggi, kawasan rawan Gunung Salak/Gede, "
            "atau jarak lebih jauh ke RS rujukan. Fokus pada mitigasi longsor/erupsi, penguatan "
            "puskesmas setempat, dan rute evakuasi desa."
        ),
        "recommended_actions": [
            "Kenali zona gerakan tanah PVMBG dan KRB Gunung Salak/Gede di sekitar permukiman.",
            "Siapkan titik kumpul aman jauh dari tebing curam, alur sungai/lahar, dan bangunan rentan.",
            "Sediakan Tas Siaga Bencana dan P3K mandiri mengingat jarak ke RS rujukan lebih jauh.",
        ],
    },
    2: {
        "zone_code": "ZONA-3",
        "zone_label": "Prioritas Tinggi (Kepadatan & Multi-Bahaya PVMBG Tinggi)",
        "color": "#dc2626",
        "fill_color": "#ef4444",
        "summary": (
            "Zona dengan konsentrasi penduduk, bangunan, dan sekolah paling padat di Kabupaten Bogor "
            "yang tumpang-tindih dengan KRB Gempabumi/Gerakan Tanah PVMBG. Memerlukan prioritas "
            "simulasi evakuasi berkala dan rencana kontinjensi fasilitas publik."
        ),
        "recommended_actions": [
            "Prioritaskan simulasi evakuasi gempa & longsor rutin di sekolah, perkantoran, dan permukiman padat.",
            "Tetapkan ruang terbuka aman sebagai Tempat Evakuasi Sementara (TES) yang bebas reruntuhan.",
            "Koordinasikan rencana kontinjensi cepat antara BPBD Kab. Bogor, RS rujukan, dan relawan kecamatan.",
        ],
    },
}


def _haversine_km_vec(
    lat1: float, lon1: float, lats2: np.ndarray, lons2: np.ndarray
) -> np.ndarray:
    lat1_r = math.radians(lat1)
    lon1_r = math.radians(lon1)
    lats2_r = np.radians(lats2)
    lons2_r = np.radians(lons2)
    dlat = lats2_r - lat1_r
    dlon = lons2_r - lon1_r
    a = np.sin(dlat / 2.0) ** 2 + math.cos(lat1_r) * np.cos(lats2_r) * np.sin(dlon / 2.0) ** 2
    return 2.0 * EARTH_RADIUS_KM * np.arcsin(np.minimum(1.0, np.sqrt(a)))


def _haversine_km_scalar(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    lat1_r, lon1_r = math.radians(lat1), math.radians(lon1)
    lat2_r, lon2_r = math.radians(lat2), math.radians(lon2)
    dlat = lat2_r - lat1_r
    dlon = lon2_r - lon1_r
    a = (
        math.sin(dlat / 2.0) ** 2
        + math.cos(lat1_r) * math.cos(lat2_r) * math.sin(dlon / 2.0) ** 2
    )
    return 2.0 * EARTH_RADIUS_KM * math.asin(min(1.0, math.sqrt(a)))


def _default_radius_for_magnitude(magnitude: float | None) -> float:
    if magnitude is None:
        return 25.0
    if magnitude < 4.5:
        return 15.0
    if magnitude < 5.5:
        return 25.0
    return 40.0


class BogorDataset:
    """Memuat dan mengindeks data keterpaparan Kabupaten Bogor (hasil praproses data-maben)."""

    def __init__(self) -> None:
        self.available = (DATA_DIR / "bogor_grid.json").exists()
        if not self.available:
            self.summary: dict[str, Any] = {}
            self.boundary: dict[str, Any] = {}
            self.cells: list[dict[str, Any]] = []
            self.hospitals: list[dict[str, Any]] = []
            self.governments: list[dict[str, Any]] = []
            self.schools: list[dict[str, Any]] = []
            self.facility_counts: dict[str, int] = {}
            return

        with (DATA_DIR / "bogor_summary.json").open("r", encoding="utf-8") as f:
            self.summary = json.load(f)
        with (DATA_DIR / "bogor_boundary.geojson").open("r", encoding="utf-8") as f:
            self.boundary = json.load(f)
        with (DATA_DIR / "bogor_grid.json").open("r", encoding="utf-8") as f:
            grid_raw = json.load(f)
            self.cells = grid_raw.get("cells", [])
        with (DATA_DIR / "bogor_facilities.json").open("r", encoding="utf-8") as f:
            fac_raw = json.load(f)
            self.facility_counts = fac_raw.get("counts", {})
            self.hospitals = fac_raw.get("hospitals", [])
            self.governments = fac_raw.get("governments", [])
            self.schools = fac_raw.get("schools", [])

        # Vektor NumPy untuk perhitungan spasial sub-milidetik
        self.cell_lats = np.array([c["lat"] for c in self.cells], dtype=float)
        self.cell_lons = np.array([c["lon"] for c in self.cells], dtype=float)
        self.cell_pops = np.array([c["population"] for c in self.cells], dtype=float)
        self.cell_blds = np.array([c["building_count"] for c in self.cells], dtype=float)
        self.cell_areas = np.array([c["building_area_m2"] for c in self.cells], dtype=float)
        self.cell_schools = np.array([c["schools"] for c in self.cells], dtype=int)
        self.cell_hospitals = np.array([c["hospitals"] for c in self.cells], dtype=int)
        self.cell_govs = np.array([c["gov_offices"] for c in self.cells], dtype=int)
        self.cell_fac_total = np.array([c["facilities_total"] for c in self.cells], dtype=int)
        self.cell_hosp_km = np.array(
            [
                float(c["nearest_hospital_km"])
                if c.get("nearest_hospital_km") is not None
                else 15.0
                for c in self.cells
            ],
            dtype=float,
        )

        # Vektor zonasi multi-bahaya resmi PVMBG (Geospatial API: Gerakan Tanah, KRB Gempa, KRB Gunung Api)
        self.cell_gm_level = np.array(
            [int(c.get("pvmbg_gm_level") or 0) for c in self.cells], dtype=float
        )
        self.cell_eq_level = np.array(
            [int(c.get("pvmbg_eq_level") or 0) for c in self.cells], dtype=float
        )
        self.cell_volc_krb = np.array(
            [int(c.get("pvmbg_volcano_krb") or 0) for c in self.cells], dtype=float
        )
        self.has_pvmbg_zonation = bool(
            np.any(self.cell_gm_level > 0) or np.any(self.cell_eq_level > 0)
        )
        # Indeks gabungan Multi-Bahaya Geologi PVMBG (0..1): 45% Gerakan Tanah + 30% KRB Gempa + 25% KRB Gunung Api
        self.cell_pvmbg_hazard = (
            0.45 * (self.cell_gm_level / 4.0)
            + 0.30 * (self.cell_eq_level / 3.0)
            + 0.25 * (self.cell_volc_krb / 3.0)
        )

        self.total_population = float(self.summary.get("totals", {}).get("population", 0))
        self.total_buildings = int(self.summary.get("totals", {}).get("buildings", 0))

        # Precompute centroid per kecamatan Kab. Bogor untuk fallback geocoding laporan PVMBG
        dist_coords: dict[str, list[tuple[float, float]]] = {}
        for c in self.cells:
            dname = str(c.get("district") or "").strip()
            if dname:
                dist_coords.setdefault(dname, []).append((float(c["lat"]), float(c["lon"])))
        self.district_centroids: dict[str, dict[str, Any]] = {}
        for dname, pts in dist_coords.items():
            avg_lat = sum(p[0] for p in pts) / len(pts)
            avg_lon = sum(p[1] for p in pts) / len(pts)
            self.district_centroids[dname.lower()] = {
                "district": dname,
                "lat": round(avg_lat, 5),
                "lon": round(avg_lon, 5),
            }


@lru_cache(maxsize=1)
def get_bogor_dataset() -> BogorDataset:
    return BogorDataset()


def compute_earthquake_exposure(
    lat: float | None,
    lon: float | None,
    magnitude: float | None = None,
    depth_km: float | None = None,
    radius_km: float | None = None,
) -> dict[str, Any]:
    """
    Menghitung estimasi keterpaparan penduduk, bangunan, dan fasilitas publik di Kabupaten Bogor
    berdasarkan jarak Haversine dari episenter gempa MAGMA.
    """
    ds = get_bogor_dataset()
    if not ds.available or lat is None or lon is None:
        return {"available": False, "in_bogor_coverage": False}

    try:
        eq_lat = float(lat)
        eq_lon = float(lon)
    except (TypeError, ValueError):
        return {"available": False, "in_bogor_coverage": False}

    mag_val = None
    if magnitude is not None:
        try:
            mag_val = float(magnitude)
        except (TypeError, ValueError):
            mag_val = None

    effective_radius = (
        float(radius_km) if radius_km is not None else _default_radius_for_magnitude(mag_val)
    )
    effective_radius = max(5.0, min(100.0, effective_radius))

    dists = _haversine_km_vec(eq_lat, eq_lon, ds.cell_lats, ds.cell_lons)
    min_dist_km = float(np.min(dists))
    center = ds.summary.get("center", [-6.54, 106.85])
    center_dist_km = _haversine_km_scalar(eq_lat, eq_lon, center[0], center[1])

    mask = dists <= effective_radius
    affected_indices = np.where(mask)[0]
    in_coverage = len(affected_indices) > 0

    if not in_coverage:
        return {
            "available": True,
            "in_bogor_coverage": False,
            "analysis_radius_km": round(effective_radius, 1),
            "min_distance_to_bogor_km": round(min_dist_km, 1),
            "distance_to_bogor_center_km": round(center_dist_km, 1),
            "note": (
                f"Episenter berada {round(min_dist_km, 1)} km dari batas grid Kabupaten Bogor "
                f"(di luar radius analisis {round(effective_radius, 0):.0f} km)."
            ),
        }

    exposed_pop = int(np.sum(ds.cell_pops[affected_indices]))
    exposed_blds = int(np.sum(ds.cell_blds[affected_indices]))
    exposed_area = round(float(np.sum(ds.cell_areas[affected_indices])), 1)
    exposed_schools = int(np.sum(ds.cell_schools[affected_indices]))
    exposed_hospitals = int(np.sum(ds.cell_hospitals[affected_indices]))
    exposed_govs = int(np.sum(ds.cell_govs[affected_indices]))
    exposed_fac_total = int(np.sum(ds.cell_fac_total[affected_indices]))

    pop_share = (
        round((exposed_pop / ds.total_population) * 100.0, 2)
        if ds.total_population > 0
        else 0.0
    )
    bld_share = (
        round((exposed_blds / ds.total_buildings) * 100.0, 2)
        if ds.total_buildings > 0
        else 0.0
    )

    # Ringkasan kecamatan terdampak dalam radius
    district_agg: dict[str, dict[str, Any]] = {}
    for idx in affected_indices:
        cell = ds.cells[int(idx)]
        dname = cell["district"]
        entry = district_agg.get(dname)
        if not entry:
            entry = {
                "district": dname,
                "population": 0,
                "buildings": 0,
                "schools": 0,
                "hospitals": 0,
                "min_distance_km": float(dists[idx]),
            }
            district_agg[dname] = entry
        entry["population"] += int(cell["population"])
        entry["buildings"] += int(cell["building_count"])
        entry["schools"] += int(cell["schools"])
        entry["hospitals"] += int(cell["hospitals"])
        if float(dists[idx]) < entry["min_distance_km"]:
            entry["min_distance_km"] = float(dists[idx])

    affected_districts = sorted(
        district_agg.values(),
        key=lambda item: (item["population"], item["buildings"]),
        reverse=True,
    )[:6]
    for item in affected_districts:
        item["min_distance_km"] = round(item["min_distance_km"], 1)

    # 5 Rumah Sakit terdekat di Kab. Bogor dari episenter
    hosp_with_dist = []
    for h in ds.hospitals:
        d = _haversine_km_scalar(eq_lat, eq_lon, h["lat"], h["lon"])
        hosp_with_dist.append(
            {
                "name": h["name"],
                "district": h.get("district") or "Kab. Bogor",
                "lat": h["lat"],
                "lon": h["lon"],
                "distance_km": round(d, 2),
                "within_radius": d <= effective_radius,
            }
        )
    hosp_with_dist.sort(key=lambda item: item["distance_km"])

    # 3 Kantor Pemerintahan terdekat untuk koordinasi BPBD/Pemda
    gov_with_dist = []
    for g in ds.governments:
        d = _haversine_km_scalar(eq_lat, eq_lon, g["lat"], g["lon"])
        gov_with_dist.append(
            {
                "name": g["name"],
                "district": g.get("district") or "Kab. Bogor",
                "lat": g["lat"],
                "lon": g["lon"],
                "distance_km": round(d, 2),
                "within_radius": d <= effective_radius,
            }
        )
    gov_with_dist.sort(key=lambda item: item["distance_km"])

    return {
        "available": True,
        "in_bogor_coverage": True,
        "analysis_radius_km": round(effective_radius, 1),
        "min_distance_to_bogor_km": round(min_dist_km, 1),
        "distance_to_bogor_center_km": round(center_dist_km, 1),
        "exposed_grid_cells": int(len(affected_indices)),
        "exposed_population": exposed_pop,
        "population_share_pct": pop_share,
        "exposed_buildings": exposed_blds,
        "buildings_share_pct": bld_share,
        "exposed_building_area_m2": exposed_area,
        "exposed_facilities": {
            "total": exposed_fac_total,
            "hospitals": exposed_hospitals,
            "schools": exposed_schools,
            "governments": exposed_govs,
        },
        "affected_districts": affected_districts,
        "nearest_hospitals": hosp_with_dist[:5],
        "nearest_governments": gov_with_dist[:3],
    }


def attach_bogor_exposure_to_records(
    records: list[dict[str, Any]],
    radius_km: float | None = None,
) -> list[dict[str, Any]]:
    """
    Menambahkan objek terpisah `bogor_exposure` pada tiap record gempa
    tanpa menyentuh/mengubah field resmi MAGMA sedikit pun.
    """
    ds = get_bogor_dataset()
    if not ds.available:
        return records

    enriched: list[dict[str, Any]] = []
    for rec in records:
        copy_rec = dict(rec)
        copy_rec["bogor_exposure"] = compute_earthquake_exposure(
            lat=rec.get("latitude"),
            lon=rec.get("longitude"),
            magnitude=rec.get("magnitude"),
            depth_km=rec.get("kedalaman"),
            radius_km=radius_km,
        )
        enriched.append(copy_rec)
    return enriched


def _compute_seismic_exposure_index(
    ds: BogorDataset,
    earthquake_records: list[dict[str, Any]],
) -> tuple[np.ndarray, int]:
    """
    Menghitung indeks paparan seismik per sel grid berdasarkan kedekatan terhadap
    episenter kejadian gempa MAGMA (dibobot magnitudo dan kedalaman dangkal).
    """
    n_cells = len(ds.cells)
    scores = np.zeros(n_cells, dtype=float)
    valid_eq_count = 0

    for eq in earthquake_records:
        try:
            eq_lat = float(eq.get("latitude"))
            eq_lon = float(eq.get("longitude"))
        except (TypeError, ValueError):
            continue

        try:
            mag = float(eq.get("magnitude"))
        except (TypeError, ValueError):
            mag = 4.0

        try:
            depth = max(1.0, float(eq.get("kedalaman")))
        except (TypeError, ValueError):
            depth = 30.0

        dists = _haversine_km_vec(eq_lat, eq_lon, ds.cell_lats, ds.cell_lons)
        # Hanya gempa dalam pengaruh regional (<= 300 km dari sel terdekat) agar skor bermakna
        if float(np.min(dists)) > 300.0:
            continue

        mag_weight = 10.0 ** (0.45 * max(0.0, mag - 3.0))
        depth_factor = 1.0 / (1.0 + depth / 50.0)
        contribution = (mag_weight * depth_factor) / (dists + 8.0)
        scores += contribution
        valid_eq_count += 1

    return scores, valid_eq_count


def _build_zone_profile(cluster_id: int, total_clusters: int) -> dict[str, Any]:
    if total_clusters == 2 and cluster_id == 1:
        template = BOGOR_ZONE_PROFILES[2]
        return {
            "zone_code": "ZONA-2",
            "zone_label": "Prioritas Tinggi (Kepadatan & Kerentanan Tinggi)",
            "color": template["color"],
            "fill_color": template["fill_color"],
            "summary": template["summary"],
            "recommended_actions": list(template["recommended_actions"]),
        }
    template = BOGOR_ZONE_PROFILES.get(cluster_id, BOGOR_ZONE_PROFILES[2])
    return {
        "zone_code": template["zone_code"],
        "zone_label": template["zone_label"],
        "color": template["color"],
        "fill_color": template["fill_color"],
        "summary": template["summary"],
        "recommended_actions": list(template["recommended_actions"]),
    }


def run_bogor_zone_clustering(
    earthquake_records: list[dict[str, Any]],
    n_clusters: int = 3,
) -> dict[str, Any]:
    """
    Menjalankan K-Means clustering pada 812 zona grid (~2 km x 2 km) Kabupaten Bogor
    menggabungkan data keterpaparan (data-maben) + zonasi multi-bahaya resmi PVMBG
    (Gerakan Tanah, KRB Gunung Api Salak/Gede, KRB Gempabumi) + paparan seismik MAGMA.
    """
    ds = get_bogor_dataset()
    if not ds.available or len(ds.cells) == 0:
        return {
            "available": False,
            "error": "Dataset Kabupaten Bogor belum tersedia di server.",
        }

    k = max(2, min(3, int(n_clusters)))
    seismic_scores, used_eq_count = _compute_seismic_exposure_index(ds, earthquake_records)

    # Transformasi akar kuadrat menjaga pemisahan antara desa, permukiman menengah, dan pusat padat
    sqrt_pop = np.sqrt(ds.cell_pops)
    sqrt_bld = np.sqrt(ds.cell_blds)
    hosp_km = ds.cell_hosp_km

    include_seismic = used_eq_count > 0 and float(np.std(seismic_scores)) > 1e-9
    include_pvmbg = ds.has_pvmbg_zonation and float(np.std(ds.cell_pvmbg_hazard)) > 1e-9

    if include_pvmbg:
        pvmbg_hazard = ds.cell_pvmbg_hazard
        X = np.column_stack([sqrt_pop, sqrt_bld, hosp_km, pvmbg_hazard])
        feature_names = [
            "sqrt_population",
            "sqrt_building_count",
            "nearest_hospital_km",
            "pvmbg_multihazard_index",
        ]
        feature_labels = [
            "Kepadatan Penduduk (√jiwa)",
            "Kepadatan Bangunan (√unit)",
            "Jarak ke RS Terdekat (km)",
            "Zonasi Multi-Bahaya PVMBG (Longsor + KRB Gempa + G. Api)",
        ]
    elif include_seismic:
        log_seismic = np.log1p(seismic_scores * 10.0)
        X = np.column_stack([sqrt_pop, sqrt_bld, hosp_km, log_seismic])
        feature_names = [
            "sqrt_population",
            "sqrt_building_count",
            "nearest_hospital_km",
            "magma_seismic_proximity",
        ]
        feature_labels = [
            "Kepadatan Penduduk (√jiwa)",
            "Kepadatan Bangunan (√unit)",
            "Jarak ke RS Terdekat (km)",
            "Indeks Paparan Seismik MAGMA",
        ]
    else:
        X = np.column_stack([sqrt_pop, sqrt_bld, hosp_km])
        feature_names = [
            "sqrt_population",
            "sqrt_building_count",
            "nearest_hospital_km",
        ]
        feature_labels = [
            "Kepadatan Penduduk (√jiwa)",
            "Kepadatan Bangunan (√unit)",
            "Jarak ke RS Terdekat (km)",
        ]

    scaler = StandardScaler()
    X_scaled = scaler.fit_transform(X)

    # Skor prioritas kesiapsiagaan gabungan (Exposure data-maben × Multi-Hazard PVMBG)
    if include_pvmbg:
        priority_scores = (
            0.35 * X_scaled[:, 0]
            + 0.30 * X_scaled[:, 1]
            + 0.10 * X_scaled[:, 2]
            + 0.25 * X_scaled[:, 3]
        )
        priority_formula = (
            "0.35*z(√pop) + 0.30*z(√bld) + 0.10*z(jarak_RS) + 0.25*z(multi_bahaya_PVMBG)"
        )
    elif include_seismic:
        priority_scores = (
            0.40 * X_scaled[:, 0]
            + 0.35 * X_scaled[:, 1]
            + 0.10 * X_scaled[:, 2]
            + 0.15 * X_scaled[:, 3]
        )
        priority_formula = (
            "0.40*z(√pop) + 0.35*z(√bld) + 0.10*z(jarak_RS) + 0.15*z(seismik_MAGMA)"
        )
    else:
        priority_scores = (
            0.48 * X_scaled[:, 0] + 0.42 * X_scaled[:, 1] + 0.10 * X_scaled[:, 2]
        )
        priority_formula = "0.48*z(√pop) + 0.42*z(√bld) + 0.10*z(jarak_RS)"

    kmeans = KMeans(n_clusters=k, random_state=42, n_init=10)
    raw_labels = kmeans.fit_predict(X_scaled)

    # Urutkan label klaster dari prioritas terendah (0) ke tertinggi (k-1)
    rank_keys: list[tuple[float, float, int]] = []
    for raw_id in range(k):
        mask = raw_labels == raw_id
        rank_keys.append(
            (
                float(np.mean(priority_scores[mask])),
                float(np.mean(ds.cell_pops[mask])),
                raw_id,
            )
        )
    rank_keys.sort(key=lambda item: (item[0], item[1]))
    label_map = {raw_id: new_id for new_id, (_, _, raw_id) in enumerate(rank_keys)}
    sorted_labels = np.array([label_map[int(lbl)] for lbl in raw_labels], dtype=int)

    sil_score = round(float(silhouette_score(X_scaled, sorted_labels)), 4)
    dbi_score = round(float(davies_bouldin_score(X_scaled, sorted_labels)), 4)

    # Susun ringkasan per klaster zona
    zone_clusters: list[dict[str, Any]] = []
    for cid in range(k):
        mask = sorted_labels == cid
        profile = _build_zone_profile(cid, k)
        zone_clusters.append(
            {
                "cluster_id": cid,
                "cell_count": int(np.sum(mask)),
                "total_population": int(np.sum(ds.cell_pops[mask])),
                "total_buildings": int(np.sum(ds.cell_blds[mask])),
                "total_schools": int(np.sum(ds.cell_schools[mask])),
                "total_hospitals": int(np.sum(ds.cell_hospitals[mask])),
                "avg_population_per_cell": round(float(np.mean(ds.cell_pops[mask])), 1),
                "avg_buildings_per_cell": round(float(np.mean(ds.cell_blds[mask])), 1),
                "avg_nearest_hospital_km": round(float(np.mean(ds.cell_hosp_km[mask])), 2),
                "avg_priority_score": round(float(np.mean(priority_scores[mask])), 3),
                "avg_pvmbg_hazard_index": round(float(np.mean(ds.cell_pvmbg_hazard[mask])), 3),
                "high_gm_cells": int(np.sum(ds.cell_gm_level[mask] >= 4)),
                "volcano_krb_cells": int(np.sum(ds.cell_volc_krb[mask] > 0)),
                "high_eq_krb_cells": int(np.sum(ds.cell_eq_level[mask] >= 3)),
                **profile,
            }
        )

    # Susun output 812 zona + agregasi per Kecamatan
    zones_out: list[dict[str, Any]] = []
    district_map: dict[str, dict[str, Any]] = {}

    for idx, cell in enumerate(ds.cells):
        cid = int(sorted_labels[idx])
        profile = _build_zone_profile(cid, k)
        p_score = round(float(priority_scores[idx]), 3)
        s_score = round(float(seismic_scores[idx]), 4)
        mh_score = round(float(ds.cell_pvmbg_hazard[idx]), 3)

        gm_level = int(cell.get("pvmbg_gm_level") or 0)
        volc_krb = int(cell.get("pvmbg_volcano_krb") or 0)
        eq_level = int(cell.get("pvmbg_eq_level") or 0)

        zones_out.append(
            {
                "id": cell["id"],
                "lat": cell["lat"],
                "lon": cell["lon"],
                "bounds": cell["bounds"],
                "district": cell["district"],
                "population": cell["population"],
                "building_count": cell["building_count"],
                "building_area_m2": cell["building_area_m2"],
                "schools": cell["schools"],
                "hospitals": cell["hospitals"],
                "gov_offices": cell["gov_offices"],
                "nearest_hospital_km": cell["nearest_hospital_km"],
                "nearest_hospital_name": cell["nearest_hospital_name"],
                "pvmbg_gm_label": cell.get("pvmbg_gm_label"),
                "pvmbg_gm_level": gm_level,
                "pvmbg_volcano_name": cell.get("pvmbg_volcano_name"),
                "pvmbg_volcano_krb": volc_krb,
                "pvmbg_eq_class": cell.get("pvmbg_eq_class"),
                "pvmbg_eq_level": eq_level,
                "pvmbg_multihazard_index": mh_score,
                "seismic_exposure_index": s_score,
                "priority_score": p_score,
                "cluster_id": cid,
                "zone_code": profile["zone_code"],
                "color": profile["color"],
                "fill_color": profile["fill_color"],
            }
        )

        dname = cell["district"]
        d_entry = district_map.get(dname)
        if not d_entry:
            d_entry = {
                "district": dname,
                "cell_count": 0,
                "population": 0,
                "buildings": 0,
                "schools": 0,
                "hospitals": 0,
                "gov_offices": 0,
                "priority_sum": 0.0,
                "hosp_km_sum": 0.0,
                "high_priority_cells": 0,
                "high_priority_population": 0,
                "high_gm_cells": 0,
                "med_gm_cells": 0,
                "volcano_krb_cells": 0,
                "volcano_names": set(),
                "high_eq_krb_cells": 0,
            }
            district_map[dname] = d_entry

        d_entry["cell_count"] += 1
        d_entry["population"] += int(cell["population"])
        d_entry["buildings"] += int(cell["building_count"])
        d_entry["schools"] += int(cell["schools"])
        d_entry["hospitals"] += int(cell["hospitals"])
        d_entry["gov_offices"] += int(cell["gov_offices"])
        d_entry["priority_sum"] += p_score
        d_entry["hosp_km_sum"] += float(cell["nearest_hospital_km"] or 0.0)
        if cid == k - 1:
            d_entry["high_priority_cells"] += 1
            d_entry["high_priority_population"] += int(cell["population"])
        if gm_level >= 4:
            d_entry["high_gm_cells"] += 1
        elif gm_level == 3:
            d_entry["med_gm_cells"] += 1
        if volc_krb > 0:
            d_entry["volcano_krb_cells"] += 1
            if cell.get("pvmbg_volcano_name"):
                d_entry["volcano_names"].add(cell["pvmbg_volcano_name"])
        if eq_level >= 3:
            d_entry["high_eq_krb_cells"] += 1

    district_summary = []
    for d in district_map.values():
        cnt = max(1, d["cell_count"])
        avg_prio = round(d["priority_sum"] / cnt, 3)
        avg_hkm = round(d["hosp_km_sum"] / cnt, 2)

        hazard_tags: list[str] = []
        if d["volcano_krb_cells"] > 0:
            vnames = "/".join(sorted(d["volcano_names"])) or "G. Api"
            hazard_tags.append(f"KRB {vnames}")
        if d["high_gm_cells"] > 0:
            hazard_tags.append(f"Longsor Tinggi ({d['high_gm_cells']})")
        elif d["med_gm_cells"] > 0:
            hazard_tags.append("Longsor Menengah")
        if d["high_eq_krb_cells"] > 0:
            hazard_tags.append(f"KRB Gempa Tinggi ({d['high_eq_krb_cells']})")
        if not hazard_tags:
            hazard_tags.append("KRB Gempa Menengah")

        district_summary.append(
            {
                "district": d["district"],
                "cell_count": d["cell_count"],
                "population": d["population"],
                "buildings": d["buildings"],
                "schools": d["schools"],
                "hospitals": d["hospitals"],
                "gov_offices": d["gov_offices"],
                "avg_nearest_hospital_km": avg_hkm,
                "avg_priority_score": avg_prio,
                "high_priority_cells": d["high_priority_cells"],
                "high_priority_population": d["high_priority_population"],
                "high_gm_cells": d["high_gm_cells"],
                "volcano_krb_cells": d["volcano_krb_cells"],
                "high_eq_krb_cells": d["high_eq_krb_cells"],
                "pvmbg_hazard_tags": hazard_tags,
            }
        )

    district_summary.sort(
        key=lambda item: (item["high_priority_population"], item["population"]),
        reverse=True,
    )

    return {
        "available": True,
        "summary": ds.summary,
        "pvmbg_geohazard": ds.summary.get("pvmbg_geohazard"),
        "wms_config": {
            "url": "https://vsi.esdm.go.id/data/api/public/geohazard/map-layer/wms",
            "layer": "stakeholder_pvmbg:Jabar_Zonasi",
            "version": "1.1.1",
            "format": "image/png",
            "transparent": True,
            "tiled": True,
        },
        "boundary": ds.boundary,
        "facilities": {
            "counts": ds.facility_counts,
            "hospitals": ds.hospitals,
            "governments": ds.governments,
        },
        "model": {
            "algorithm": "KMeans",
            "scaler": "StandardScaler",
            "unit_of_analysis": "Grid Spasial ~2 km × 2 km Kabupaten Bogor",
            "total_zones": len(ds.cells),
            "requested_clusters": k,
            "effective_clusters": k,
            "features": feature_names,
            "feature_labels": feature_labels,
            "priority_formula": priority_formula,
            "silhouette_score": sil_score,
            "davies_bouldin_index": dbi_score,
            "magma_earthquakes_integrated": used_eq_count,
            "seismic_feature_active": include_seismic,
            "pvmbg_multihazard_active": include_pvmbg,
        },
        "zone_clusters": zone_clusters,
        "district_summary": district_summary,
        "zones": zones_out,
    }


def lookup_nearest_bogor_cell(lat: float, lon: float) -> dict[str, Any] | None:
    """Mencari sel grid keterpaparan Kabupaten Bogor terdekat (dalam radius <= 3 km)."""
    ds = get_bogor_dataset()
    if not ds.available or len(ds.cells) == 0:
        return None
    dists = _haversine_km_vec(lat, lon, ds.cell_lats, ds.cell_lons)
    nearest_idx = int(np.argmin(dists))
    min_dist = float(dists[nearest_idx])
    if min_dist > 3.0:
        return None
    cell = ds.cells[nearest_idx]
    return {
        "grid_id": cell["id"],
        "distance_km": round(min_dist, 2),
        "district": cell["district"],
        "population": cell["population"],
        "building_count": cell["building_count"],
        "schools": cell["schools"],
        "hospitals": cell["hospitals"],
        "nearest_hospital_km": cell["nearest_hospital_km"],
        "nearest_hospital_name": cell["nearest_hospital_name"],
    }


def resolve_bogor_district_centroid(
    kecamatan: str | None = None,
    judul: str | None = None,
) -> dict[str, Any] | None:
    """
    Mencocokkan nama kecamatan Kab. Bogor (dari field kecamatan atau judul laporan PVMBG)
    ke centroid grid kecamatan sebagai fallback koordinat tanpa mengubah data resmi MAGMA.
    """
    ds = get_bogor_dataset()
    if not ds.available or not getattr(ds, "district_centroids", None):
        return None

    kec_clean = (kecamatan or "").strip().lower()
    if kec_clean and kec_clean in ds.district_centroids:
        hit = ds.district_centroids[kec_clean]
        return {**hit, "source": "centroid_kecamatan"}

    haystack = f"{kecamatan or ''} {judul or ''}".lower()
    # Pastikan judul/teks memang menyebut Bogor agar tidak salah cocok kecamatan luar Bogor
    if "bogor" not in haystack and not kec_clean:
        return None

    # Urutkan nama kecamatan terpanjang dulu (mis. 'babakan madang' sebelum 'madang')
    for key in sorted(ds.district_centroids.keys(), key=len, reverse=True):
        if key in haystack:
            hit = ds.district_centroids[key]
            return {**hit, "source": "centroid_kecamatan"}

    return None
