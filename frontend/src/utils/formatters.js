const CHECKLIST_STORAGE_PREFIX = "geocluster_checklist_v1:";

/**
 * Menghasilkan rentang tanggal default (60 hari terakhir hingga hari ini dalam WIB)
 * dalam format YYYY-MM-DD untuk <input type="date">.
 */
export function getDefaultDateRangeWib(daysBack = 60) {
  const now = new Date();
  const wibFormatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });

  const endDateStr = wibFormatter.format(now);
  const startDateObj = new Date(now.getTime() - daysBack * 24 * 60 * 60 * 1000);
  const startDateStr = wibFormatter.format(startDateObj);

  return {
    startDate: startDateStr,
    endDate: endDateStr,
  };
}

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
 * Format waktu kejadian gempa resmi MAGMA (`YYYY-MM-DD HH:MM:SS` + `time_zone`).
 */
export function formatEventDatetime(localDatetime, timeZone = "WIB") {
  if (!localDatetime) return "Tidak tersedia";
  const tz = timeZone || "WIB";
  const match = String(localDatetime)
    .trim()
    .match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}:\d{2}(?::\d{2})?)/);
  if (!match) return `${localDatetime} ${tz}`;

  const [, year, month, day, timePart] = match;
  const monthNames = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "Mei",
    "Jun",
    "Jul",
    "Agu",
    "Sep",
    "Okt",
    "Nov",
    "Des",
  ];
  const monthIdx = Number(month) - 1;
  const monthLabel = monthNames[monthIdx] || month;
  return `${Number(day)} ${monthLabel} ${year}, ${timePart} ${tz}`;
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
    magnitude: "Magnitudo Gempa dalam SR (magnitude)",
    kedalaman: "Kedalaman Hiposenter dalam km (kedalaman)",
  };
  return labels[featureKey] || featureKey;
}

/**
 * Memastikan URL eksternal hanya menggunakan protokol aman http/https.
 */
export function isSafeExternalUrl(url) {
  if (!url || typeof url !== "string") return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

/**
 * Membaca status centang checklist warga dari localStorage untuk satu lokasi/kejadian.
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
 * Menyimpan status centang checklist warga ke localStorage per lokasi/kejadian.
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
