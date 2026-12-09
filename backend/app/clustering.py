from typing import Any

import numpy as np
import pandas as pd
from sklearn.cluster import KMeans
from sklearn.metrics import silhouette_score
from sklearn.preprocessing import StandardScaler

FEATURE_COLUMNS = ["event_count_30d", "max_column_height_m"]

PREPAREDNESS_PROFILES: dict[int, dict[str, Any]] = {
    0: {
        "profile_code": "PROFIL-A",
        "profile_label": "Literasi Dasar & Pemantauan Rutin",
        "color": "#16a34a",
        "summary": (
            "Klaster dengan intensitas aktivitas relatif rendah dalam 30 hari terakhir. "
            "Fokus pada penguatan literasi kebencanaan dasar dan pemantauan rutin "
            "melalui kanal informasi resmi PVMBG."
        ),
        "education_focus": [
            "Pengenalan karakteristik bahaya gunung api lokal dan peta Kawasan Rawan Bencana (KRB).",
            "Literasi cara membaca tingkat aktivitas resmi MAGMA Indonesia (Level I hingga Level IV).",
            "Pencegahan penyebaran informasi tidak terverifikasi di lingkungan masyarakat.",
        ],
        "community_checklist": [
            "Simpan tautan resmi MAGMA Indonesia (magma.esdm.go.id) dan kontak BPBD setempat.",
            "Kenali lokasi jalur evakuasi dan titik kumpul terdekat di desa/kelurahan.",
            "Siapkan daftar nomor darurat keluarga dan salinan dokumen penting di tempat aman.",
        ],
    },
    1: {
        "profile_code": "PROFIL-B",
        "profile_label": "Kesiapsiagaan Aktif & Mitigasi Dampak Lokal",
        "color": "#d97706",
        "summary": (
            "Klaster dengan intensitas aktivitas menengah berdasarkan frekuensi kejadian 30 hari "
            "dan tinggi kolom letusan. Fokus pada kesiapsiagaan aktif, mitigasi dampak abu vulkanik, "
            "serta kepatuhan terhadap radius rekomendasi resmi PVMBG."
        ),
        "education_focus": [
            "Mitigasi dampak hujan abu vulkanik terhadap kesehatan pernapasan, mata, dan sumber air bersih.",
            "Pemahaman batas radius rekomendasi resmi PVMBG dan potensi bahaya sekunder seperti lahar hujan.",
            "Penguatan koordinasi informasi antara relawan desa, sekolah, dan BPBD setempat.",
        ],
        "community_checklist": [
            "Siapkan masker N95/medis, kacamata pelindung, dan penutup cadangan air bersih.",
            "Susun Tas Siaga Bencana (air minum, obat pribadi, senter, powerbank, dokumen penting).",
            "Pantau pembaruan laporan aktivitas resmi MAGMA Indonesia secara berkala.",
            "Patuhi rekomendasi radius larangan aktivitas dari PVMBG dan pemerintah daerah.",
        ],
    },
    2: {
        "profile_code": "PROFIL-C",
        "profile_label": "Prioritas Simulasi Evakuasi & Respons Cepat",
        "color": "#dc2626",
        "summary": (
            "Klaster dengan intensitas aktivitas relatif paling tinggi dalam dataset pemantauan. "
            "Fokus pada prioritas simulasi evakuasi mandiri, kesiapan logistik darurat, dan "
            "kepatuhan penuh terhadap arahan resmi PVMBG serta BNPB/BPBD."
        ),
        "education_focus": [
            "Simulasi rute evakuasi cepat, pendampingan kelompok rentan, dan pengenalan titik kumpul aman.",
            "Prosedur tanggap darurat terhadap potensi awan panas, lontaran material pijar, dan hujan abu lebat.",
            "Disiplin mengikuti komando dan pembaruan status resmi dari PVMBG, BPBD, dan aparat daerah.",
        ],
        "community_checklist": [
            "Pastikan Tas Siaga Bencana dan sarana evakuasi keluarga selalu dalam kondisi siap pakai.",
            "Lakukan pengecekan rute evakuasi utama dan alternatif bebas hambatan bersama RT/RW.",
            "Prioritaskan rencana evakuasi bagi lansia, anak-anak, ibu hamil, dan penyandang disabilitas.",
            "Ikuti secara ketat setiap rekomendasi dan status aktivitas resmi dari MAGMA Indonesia / PVMBG.",
        ],
    },
}


def _build_profile_payload(cluster_id: int) -> dict[str, Any]:
    template = PREPAREDNESS_PROFILES.get(cluster_id, PREPAREDNESS_PROFILES[2])
    return {
        "profile_code": template["profile_code"],
        "profile_label": template["profile_label"],
        "color": template["color"],
        "summary": template["summary"],
        "education_focus": list(template["education_focus"]),
        "community_checklist": list(template["community_checklist"]),
    }


def _prepare_feature_matrix(records: list[dict[str, Any]]) -> tuple[np.ndarray, int]:
    """Ekstrak fitur numerik dan tangani missing value / non-numerik secara aman."""
    raw_rows = [
        {col: record.get(col) for col in FEATURE_COLUMNS}
        for record in records
    ]
    df = pd.DataFrame(raw_rows, columns=FEATURE_COLUMNS)

    missing_count = 0
    for col in FEATURE_COLUMNS:
        series = pd.to_numeric(df[col], errors="coerce").replace([np.inf, -np.inf], np.nan)
        missing_count += int(series.isna().sum())
        median_val = series.median()
        fill_val = float(median_val) if pd.notna(median_val) else 0.0
        df[col] = series.fillna(fill_val)

    return df.to_numpy(dtype=float), missing_count


def run_volcano_clustering(
    records: list[dict[str, Any]],
    n_clusters: int = 3,
) -> dict[str, Any]:
    """
    Menjalankan unsupervised clustering (StandardScaler + KMeans) pada data gunung api.

    Catatan penting:
    - Field asli seperti `official_status` TIDAK pernah diubah, ditafsirkan ulang, atau ditimpa.
    - Hasil analisis klaster ditempatkan secara terpisah pada objek `preparedness_analysis`.
    """
    total_records = len(records)
    if total_records == 0:
        return {
            "model": {
                "algorithm": "KMeans",
                "scaler": "StandardScaler",
                "features": list(FEATURE_COLUMNS),
                "requested_clusters": n_clusters,
                "effective_clusters": 0,
                "total_records": 0,
                "imputed_missing_values": 0,
                "silhouette_score": None,
            },
            "cluster_profiles": [],
            "records": [],
        }

    features_matrix, missing_count = _prepare_feature_matrix(records)
    scaler = StandardScaler()
    scaled_features = scaler.fit_transform(features_matrix)

    unique_points = len(np.unique(scaled_features, axis=0))
    effective_k = max(1, min(n_clusters, total_records, unique_points))

    if effective_k == 1:
        raw_labels = np.zeros(total_records, dtype=int)
    else:
        kmeans = KMeans(n_clusters=effective_k, random_state=42, n_init=10)
        raw_labels = kmeans.fit_predict(scaled_features)

    # Urutkan klaster dari intensitas rata-rata terendah (0) ke tertinggi (1, 2)
    cluster_rank_keys: list[tuple[float, float, float, int]] = []
    for raw_id in sorted(set(int(lbl) for lbl in raw_labels)):
        mask = raw_labels == raw_id
        mean_scaled_intensity = float(np.mean(scaled_features[mask]))
        mean_events = float(np.mean(features_matrix[mask, 0]))
        mean_height = float(np.mean(features_matrix[mask, 1]))
        cluster_rank_keys.append((mean_scaled_intensity, mean_events, mean_height, raw_id))

    cluster_rank_keys.sort(key=lambda item: (item[0], item[1], item[2]))
    label_map = {
        raw_id: sorted_cluster_id
        for sorted_cluster_id, (_, _, _, raw_id) in enumerate(cluster_rank_keys)
    }
    sorted_labels = np.array([label_map[int(lbl)] for lbl in raw_labels], dtype=int)

    # Hitung Silhouette Score hanya jika syarat matematis terpenuhi
    unique_label_count = len(set(int(lbl) for lbl in sorted_labels))
    sil_score: float | None = None
    if 2 <= unique_label_count < total_records:
        sil_score = round(float(silhouette_score(scaled_features, sorted_labels)), 4)

    # Susun output per record tanpa menyentuh/mengubah field asli (termasuk official_status)
    enriched_records: list[dict[str, Any]] = []
    for idx, original_record in enumerate(records):
        cluster_id = int(sorted_labels[idx])
        profile_payload = _build_profile_payload(cluster_id)
        intensity_score = round(float(np.mean(scaled_features[idx])), 4)

        record_copy = dict(original_record)
        record_copy["preparedness_analysis"] = {
            "cluster_id": cluster_id,
            "intensity_score": intensity_score,
            **profile_payload,
        }
        enriched_records.append(record_copy)

    # Susun ringkasan tiap klaster berurutan 0 -> 1 -> 2
    cluster_profiles: list[dict[str, Any]] = []
    for cluster_id in range(unique_label_count):
        mask = sorted_labels == cluster_id
        profile_payload = _build_profile_payload(cluster_id)
        cluster_profiles.append(
            {
                "cluster_id": cluster_id,
                "volcano_count": int(np.sum(mask)),
                "avg_event_count_30d": round(float(np.mean(features_matrix[mask, 0])), 2),
                "avg_max_column_height_m": round(float(np.mean(features_matrix[mask, 1])), 2),
                **profile_payload,
            }
        )

    return {
        "model": {
            "algorithm": "KMeans",
            "scaler": "StandardScaler",
            "features": list(FEATURE_COLUMNS),
            "requested_clusters": n_clusters,
            "effective_clusters": unique_label_count,
            "total_records": total_records,
            "imputed_missing_values": missing_count,
            "silhouette_score": sil_score,
        },
        "cluster_profiles": cluster_profiles,
        "records": enriched_records,
    }
