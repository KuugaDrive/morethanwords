const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || "http://localhost:8000"
).replace(/\/+$/, "");

/**
 * Mengambil hasil klasterisasi gempa bumi dari backend lokal GeoCluster-ID.
 * Frontend tidak pernah mengakses MAGMA API secara langsung maupun menyimpan kredensial.
 *
 * @param {object} options
 * @param {number} [options.nClusters=3] Jumlah klaster (2 atau 3)
 * @param {string} [options.search] Kata kunci wilayah/kabupaten (kosong = seluruh Indonesia)
 * @param {string} [options.startDate] Tanggal awal opsional format YYYY-MM-DD (WIB)
 * @param {string} [options.endDate] Tanggal akhir opsional format YYYY-MM-DD (WIB)
 * @param {AbortSignal} [options.signal] Optional AbortSignal untuk pembatalan request
 */
export async function fetchClusters({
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

  const url = `${API_BASE_URL}/api/v1/clusters?${params.toString()}`;

  const response = await fetch(url, {
    method: "GET",
    headers: {
      Accept: "application/json",
    },
    signal,
  });

  if (!response.ok) {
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
    throw new Error(`Gagal memuat data klaster gempa dari backend (${detail}).`);
  }

  return response.json();
}
