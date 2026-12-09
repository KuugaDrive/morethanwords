const CHECKLIST_STORAGE_PREFIX = "geocluster_checklist_v1:";

/**
 * Format timestamp ISO menjadi string WIB yang mudah dibaca masyarakat.
 */
export function formatWibTimestamp(isoString) {
  if (!isoString) return "Belum tersedia";
  try {
    const date = new Date(isoString);
    if (Number.isNaN(date.getTime())) return isoString;
    const formatted = new Intl.DateTimeFormat("id-ID", {
      day: "numeric",
      month: "long",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
      timeZone: "Asia/Jakarta",
    }).format(date);
    return `${formatted} WIB`;
  } catch {
    return isoString;
  }
}

/**
 * Interpretasi singkat Silhouette Score agar mudah dipahami awam.
 */
export function describeSilhouetteScore(score) {
  if (score === null || score === undefined || Number.isNaN(Number(score))) {
    return "Belum dapat dihitung";
  }
  const value = Number(score);
  if (value >= 0.7) return "Separasi klaster sangat jelas";
  if (value >= 0.5) return "Separasi klaster baik";
  if (value >= 0.25) return "Separasi klaster cukup";
  return "Klaster saling berdekatan";
}

/**
 * Label ramah pembaca untuk nama fitur numerik ML.
 */
export function formatFeatureLabel(featureKey) {
  const labels = {
    event_count_30d: "Jumlah Kejadian 30 Hari (event_count_30d)",
    max_column_height_m: "Tinggi Kolom Maksimum meter (max_column_height_m)",
  };
  return labels[featureKey] || featureKey;
}

/**
 * Membaca status centang checklist warga dari localStorage untuk satu lokasi.
 * Menggunakan teks checklist sebagai key agar tetap konsisten saat klaster berubah.
 */
export function loadLocationChecklist(locationId) {
  if (!locationId || typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(
      `${CHECKLIST_STORAGE_PREFIX}${locationId}`
    );
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

/**
 * Menyimpan status centang checklist warga ke localStorage per lokasi.
 */
export function saveLocationChecklist(locationId, checklistState) {
  if (!locationId || typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      `${CHECKLIST_STORAGE_PREFIX}${locationId}`,
      JSON.stringify(checklistState)
    );
  } catch {
    // Abaikan jika localStorage penuh atau dibatasi mode privat browser
  }
}
