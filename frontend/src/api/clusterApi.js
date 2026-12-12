const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || "http://localhost:8000"
).replace(/\/+$/, "");

async function parseErrorDetail(response) {
  let detail = `HTTP ${response.status}`;
  try {
    const errBody = await response.json();
    if (errBody?.detail) {
      detail =
        typeof errBody.detail === "string"
          ? errBody.detail
          : JSON.stringify(errBody.detail);
    }
  } catch {
    // Abaikan jika body error bukan JSON
  }
  return detail;
}

/**
 * Mengambil hasil klasterisasi gempa bumi dari backend lokal GeoCluster-ID.
 * Frontend tidak pernah mengakses MAGMA API secara langsung maupun menyimpan kredensial.
 */
export async function fetchClusters({
  nClusters = 3,
  search,
  startDate,
  endDate,
  impactRadiusKm,
  signal,
} = {}) {
  const safeClusters = Number(nClusters) === 2 ? 2 : 3;
  const params = new URLSearchParams({
    n_clusters: String(safeClusters),
  });

  if (search !== undefined && search !== null) {
    params.set("search", search.trim());
  }
  if (startDate) params.set("start_date", startDate);
  if (endDate) params.set("end_date", endDate);
  if (impactRadiusKm) params.set("impact_radius_km", String(impactRadiusKm));

  const url = `${API_BASE_URL}/api/v1/clusters?${params.toString()}`;

  const response = await fetch(url, {
    method: "GET",
    headers: { Accept: "application/json" },
    signal,
  });

  if (!response.ok) {
    const detail = await parseErrorDetail(response);
    throw new Error(`Gagal memuat data klaster gempa dari backend (${detail}).`);
  }

  return response.json();
}

/**
 * Mengambil analisis deep-dive Kabupaten Bogor (klasterisasi 812 zona grid
 * berbasis data-maben + bobot paparan seismik MAGMA, batas wilayah, dan fasilitas).
 */
export async function fetchBogorDeepDive({
  nClusters = 3,
  search,
  startDate,
  endDate,
  signal,
} = {}) {
  const safeClusters = Number(nClusters) === 2 ? 2 : 3;
  const params = new URLSearchParams({
    n_clusters: String(safeClusters),
  });

  if (search !== undefined && search !== null) {
    params.set("search", search.trim());
  }
  if (startDate) params.set("start_date", startDate);
  if (endDate) params.set("end_date", endDate);

  const url = `${API_BASE_URL}/api/v1/bogor/deep-dive?${params.toString()}`;

  const response = await fetch(url, {
    method: "GET",
    headers: { Accept: "application/json" },
    signal,
  });

  if (!response.ok) {
    const detail = await parseErrorDetail(response);
    throw new Error(`Gagal memuat data deep-dive Kabupaten Bogor (${detail}).`);
  }

  return response.json();
}

/**
 * Menghitung ulang estimasi keterpaparan Kab. Bogor untuk koordinat episenter & radius tertentu.
 */
export async function fetchBogorExposure({
  lat,
  lon,
  magnitude,
  depthKm,
  radiusKm = 25,
  signal,
} = {}) {
  const params = new URLSearchParams({
    lat: String(lat),
    lon: String(lon),
    radius_km: String(radiusKm),
  });
  if (magnitude !== undefined && magnitude !== null) {
    params.set("magnitude", String(magnitude));
  }
  if (depthKm !== undefined && depthKm !== null) {
    params.set("depth_km", String(depthKm));
  }

  const url = `${API_BASE_URL}/api/v1/bogor/exposure?${params.toString()}`;

  const response = await fetch(url, {
    method: "GET",
    headers: { Accept: "application/json" },
    signal,
  });

  if (!response.ok) {
    const detail = await parseErrorDetail(response);
    throw new Error(`Gagal menghitung keterpaparan Kab. Bogor (${detail}).`);
  }

  return response.json();
}
