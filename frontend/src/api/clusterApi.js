const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || "http://localhost:8000"
).replace(/\/+$/, "");

/**
 * Mengambil hasil klasterisasi gunung api dari backend lokal GeoCluster-ID.
 * Frontend tidak pernah mengakses MAGMA API secara langsung maupun menyimpan kredensial.
 *
 * @param {number} nClusters Jumlah klaster (2 atau 3)
 * @param {AbortSignal} [signal] Optional AbortSignal untuk pembatalan request
 */
export async function fetchClusters(nClusters = 3, signal) {
  const safeClusters = Number(nClusters) === 2 ? 2 : 3;
  const url = `${API_BASE_URL}/api/v1/clusters?n_clusters=${safeClusters}`;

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
    throw new Error(`Gagal memuat data klaster dari backend (${detail}).`);
  }

  return response.json();
}
