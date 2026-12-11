from typing import Any

import numpy as np
import pandas as pd
from sklearn.cluster import KMeans
from sklearn.metrics import silhouette_score
from sklearn.preprocessing import StandardScaler

FEATURE_COLUMNS = ["magnitude", "kedalaman"]

PREPAREDNESS_PROFILES: dict[int, dict[str, Any]] = {
    0: {
        "profile_code": "PROFIL-A",
        "profile_label": "Literasi Dasar Gempa & Pemantauan Rutin",
        "color": "#16a34a",
        "summary": (
            "Klaster kejadian gempa dengan intensitas permukaan relatif rendah "
            "(magnitudo kecil dan/atau hiposenter dalam). Fokus pada literasi dasar "
            "teknik penyelamatan diri dan pemantauan rutin melalui kanal resmi."
        ),
        "education_focus": [
            "Edukasi teknik penyelamatan diri saat gempa: Merunduk, Berlindung, dan Berpegangan (Drop-Cover-Hold On).",
            "Pemahaman perbedaan magnitudo, kedalaman hiposenter, dan skala intensitas MMI pada laporan resmi MAGMA/BMKG.",
            "Pemetaan titik aman di dalam rumah, ruang kelas, serta jalur keluar yang bebas hambatan.",
        ],
        "community_checklist": [
            "Latih seluruh anggota keluarga melakukan teknik Drop-Cover-Hold On di bawah meja kokoh.",
            "Simpan tautan resmi MAGMA Indonesia (magma.esdm.go.id), BMKG, dan kontak darurat BPBD setempat.",
            "Tentukan titik kumpul keluarga di area terbuka yang jauh dari bangunan dan tiang listrik.",
        ],
    },
    1: {
        "profile_code": "PROFIL-B",
        "profile_label": "Kesiapsiagaan Aktif & Pemeriksaan Struktur Bangunan",
        "color": "#d97706",
        "summary": (
            "Klaster kejadian gempa dengan intensitas menengah yang guncangannya berpotensi "
            "dirasakan cukup nyata di permukaan. Fokus pada pemeriksaan struktur bangunan, "
            "pengamanan perabot rumah, kesiapan Tas Siaga Bencana, dan kewaspadaan gempa susulan."
        ),
        "education_focus": [
            "Pemeriksaan kondisi struktur bangunan (kolom, balok, dinding) serta penambatan lemari dan benda berat agar tidak roboh.",
            "Prosedur aman pascagempa: memeriksa kebocoran gas/listrik dan mewaspadai gempa susulan (aftershock).",
            "Penguatan edukasi sekolah dan relawan desa terkait evakuasi tertib tanpa panik.",
        ],
        "community_checklist": [
            "Amankan lemari tinggi, televisi, dan rak berat ke dinding agar tidak menimpa penghuni saat guncangan.",
            "Siapkan Tas Siaga Bencana berisi air minum, obat pribadi, senter, peluit, powerbank, dan salinan dokumen penting.",
            "Periksa dinding dan atap bangunan setelah guncangan mereda; hindari ruangan yang mengalami retak struktural.",
            "Pantau pembaruan kajian resmi MAGMA Indonesia / PVMBG dan hindari menyebarkan rumor.",
        ],
    },
    2: {
        "profile_code": "PROFIL-C",
        "profile_label": "Prioritas Simulasi Evakuasi Gempa Dangkal & Kewaspadaan Tsunami",
        "color": "#dc2626",
        "summary": (
            "Klaster kejadian gempa bermagnitudo tinggi dan/atau berhiposenter dangkal dengan "
            "potensi guncangan permukaan paling kuat dalam dataset. Fokus pada prioritas simulasi "
            "evakuasi cepat, mitigasi bahaya ikutan, serta kewaspadaan evakuasi tsunami di wilayah pesisir."
        ),
        "education_focus": [
            "Simulasi rutin Drop-Cover-Hold On dilanjutkan evakuasi cepat ke titik kumpul aman dan pendampingan kelompok rentan.",
            "Edukasi kewaspadaan tsunami pesisir (prinsip 20-20-20): jika guncangan kuat >20 detik di pesisir, segera evakuasi menuju dataran tinggi/TES.",
            "Kesiapsiagaan menghadapi bahaya ikutan gempa dangkal seperti longsoran lereng, retakan tanah, dan gempa susulan.",
        ],
        "community_checklist": [
            "Pastikan Tas Siaga Bencana mudah dijangkau di dekat pintu keluar rumah beserta alas kaki kokoh dan peluit darurat.",
            "Kenali dan uji rute evakuasi tercepat menuju ruang terbuka aman atau dataran tinggi/Tempat Evakuasi Sementara (untuk warga pesisir).",
            "Tetapkan pembagian peran keluarga untuk membantu lansia, anak-anak, ibu hamil, dan penyandang disabilitas saat evakuasi.",
            "Patuhi secara ketat rekomendasi resmi PVMBG, peringatan dini BMKG, dan arahan evakuasi BPBD setempat.",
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
    """Ekstrak fitur numerik (`magnitude`, `kedalaman`) dan tangani null/non-numerik secara aman."""
    raw_rows = [
        {col: record.get(col) for col in FEATURE_COLUMNS}
        for record in records
    ]
    df = pd.DataFrame(raw_rows, columns=FEATURE_COLUMNS)

    missing_count = 0
    for col in FEATURE_COLUMNS:
        series = pd.to_numeric(df[col], errors="coerce").replace(
            [np.inf, -np.inf], np.nan
        )
        missing_count += int(series.isna().sum())
        median_val = series.median()
        fill_val = float(median_val) if pd.notna(median_val) else 0.0
        df[col] = series.fillna(fill_val)

    return df.to_numpy(dtype=float), missing_count


def run_earthquake_clustering(
    records: list[dict[str, Any]],
    n_clusters: int = 3,
) -> dict[str, Any]:
    """
    Menjalankan unsupervised clustering (StandardScaler + KMeans) pada data gempa bumi
    menggunakan fitur `magnitude` dan `kedalaman`.

    Pengurutan klaster menggunakan skor bahaya geofisika:
        hazard_score = scaled_magnitude - 0.6 * scaled_kedalaman
    sehingga:
        0 = intensitas permukaan rendah (PROFIL-A)
        1 = intensitas permukaan menengah (PROFIL-B)
        2 = intensitas permukaan tinggi / dangkal (PROFIL-C)

    Catatan ketat:
    - Seluruh field resmi MAGMA (berpotensi_tsunami, intensitas, rekomendasi, dll.)
      TIDAK pernah diubah atau ditimpa.
    - Hasil klasterisasi diletakkan terpisah pada objek `preparedness_analysis`.
    """
    total_records = len(records)
    if total_records == 0:
        return {
            "model": {
                "algorithm": "KMeans",
                "scaler": "StandardScaler",
                "features": list(FEATURE_COLUMNS),
                "features_used": list(FEATURE_COLUMNS),
                "hazard_ranking_formula": "scaled_magnitude - 0.6 * scaled_kedalaman",
                "requested_clusters": n_clusters,
                "effective_clusters": 0,
                "total_records": 0,
                "imputed_missing_values": 0,
                "silhouette_score": None,
            },
            "cluster_summary": [],
            "cluster_profiles": [],
            "records": [],
        }

    features_matrix, missing_count = _prepare_feature_matrix(records)
    scaler = StandardScaler()
    scaled_features = scaler.fit_transform(features_matrix)

    # Skor bahaya geofisika: magnitudo tinggi + kedalaman dangkal
    hazard_scores = scaled_features[:, 0] - 0.6 * scaled_features[:, 1]

    unique_points = len(np.unique(scaled_features, axis=0))
    effective_k = max(1, min(n_clusters, total_records, unique_points))

    if effective_k == 1:
        raw_labels = np.zeros(total_records, dtype=int)
    else:
        kmeans = KMeans(n_clusters=effective_k, random_state=42, n_init=10)
        raw_labels = kmeans.fit_predict(scaled_features)

    # Urutkan ID klaster dari skor bahaya geofisika rata-rata terendah (0) ke tertinggi (1, 2)
    cluster_rank_keys: list[tuple[float, float, float, int]] = []
    for raw_id in sorted(set(int(lbl) for lbl in raw_labels)):
        mask = raw_labels == raw_id
        mean_hazard = float(np.mean(hazard_scores[mask]))
        mean_mag = float(np.mean(features_matrix[mask, 0]))
        mean_depth = float(np.mean(features_matrix[mask, 1]))
        cluster_rank_keys.append((mean_hazard, mean_mag, -mean_depth, raw_id))

    cluster_rank_keys.sort(key=lambda item: (item[0], item[1], item[2]))
    label_map = {
        raw_id: sorted_cluster_id
        for sorted_cluster_id, (_, _, _, raw_id) in enumerate(cluster_rank_keys)
    }
    sorted_labels = np.array([label_map[int(lbl)] for lbl in raw_labels], dtype=int)

    # Hitung Silhouette Score jika syarat matematis terpenuhi
    unique_label_count = len(set(int(lbl) for lbl in sorted_labels))
    sil_score: float | None = None
    if 2 <= unique_label_count < total_records:
        sil_score = round(float(silhouette_score(scaled_features, sorted_labels)), 4)

    # Susun output per record tanpa menyentuh field resmi MAGMA sedikit pun
    enriched_records: list[dict[str, Any]] = []
    for idx, original_record in enumerate(records):
        cluster_id = int(sorted_labels[idx])
        profile_payload = _build_profile_payload(cluster_id)
        record_hazard = round(float(hazard_scores[idx]), 4)

        record_copy = dict(original_record)
        record_copy["preparedness_analysis"] = {
            "cluster_id": cluster_id,
            "hazard_score": record_hazard,
            **profile_payload,
        }
        enriched_records.append(record_copy)

    # Susun ringkasan tiap klaster berurutan 0 -> 1 -> 2
    cluster_summary: list[dict[str, Any]] = []
    for cluster_id in range(unique_label_count):
        mask = sorted_labels == cluster_id
        profile_payload = _build_profile_payload(cluster_id)
        count = int(np.sum(mask))
        cluster_summary.append(
            {
                "cluster_id": cluster_id,
                "count": count,
                "event_count": count,
                "avg_magnitude": round(float(np.mean(features_matrix[mask, 0])), 2),
                "avg_depth_km": round(float(np.mean(features_matrix[mask, 1])), 1),
                "avg_hazard_score": round(float(np.mean(hazard_scores[mask])), 4),
                **profile_payload,
            }
        )

    return {
        "model": {
            "algorithm": "KMeans",
            "scaler": "StandardScaler",
            "features": list(FEATURE_COLUMNS),
            "features_used": list(FEATURE_COLUMNS),
            "hazard_ranking_formula": "scaled_magnitude - 0.6 * scaled_kedalaman",
            "requested_clusters": n_clusters,
            "effective_clusters": unique_label_count,
            "total_records": total_records,
            "imputed_missing_values": missing_count,
            "silhouette_score": sil_score,
        },
        "cluster_summary": cluster_summary,
        "cluster_profiles": cluster_summary,
        "records": enriched_records,
    }


# Alias untuk menjaga kompatibilitas impor bila diperlukan
run_volcano_clustering = run_earthquake_clustering
