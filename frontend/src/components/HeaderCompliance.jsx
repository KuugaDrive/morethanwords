import React, { useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Clock,
  Database,
  Info,
  X,
  Zap,
} from "lucide-react";
import { formatWibTimestamp } from "../utils/formatters";

const DISCLAIMER_STORAGE_KEY = "geocluster_disclaimer_seen_v1";

export default function HeaderCompliance({ meta }) {
  const sourceLabel = meta?.source || "MAGMA Indonesia, PVMBG";
  const lastUpdatedText = formatWibTimestamp(meta?.last_updated);
  const hasCacheInfo = typeof meta?.cache_hit === "boolean";

  const [showDisclaimerModal, setShowDisclaimerModal] = useState(false);

  // Tampilkan pop-up disclaimer otomatis saat pertama kali membuka website (1x per sesi)
  useEffect(() => {
    try {
      const seen = window.sessionStorage.getItem(DISCLAIMER_STORAGE_KEY);
      if (!seen) {
        setShowDisclaimerModal(true);
      }
    } catch {
      setShowDisclaimerModal(true);
    }
  }, []);

  const handleCloseDisclaimer = () => {
    try {
      window.sessionStorage.setItem(DISCLAIMER_STORAGE_KEY, "1");
    } catch {
      // Abaikan jika sessionStorage tidak tersedia
    }
    setShowDisclaimerModal(false);
  };

  useEffect(() => {
    if (!showDisclaimerModal) return undefined;
    const onKeyDown = (e) => {
      if (e.key === "Escape") handleCloseDisclaimer();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [showDisclaimerModal]);

  return (
    <>
      <div className="sticky top-0 z-30 shadow-[0_1px_3px_rgba(9,9,11,0.08)]">
        {/* Header Utama Civic-Tech Ringkas (tanpa logo instansi pemerintah) */}
        <header className="bg-zinc-950 text-white border-b border-zinc-800">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2.5 flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className="h-8 w-8 rounded-md bg-zinc-900 border border-zinc-700 flex items-center justify-center text-emerald-400 shrink-0"
                aria-hidden="true"
              >
                <Activity className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <h1 className="text-sm font-bold tracking-tight text-white leading-tight">
                    GeoCluster-ID
                  </h1>
                  <span className="text-[11px] font-medium text-zinc-400 hidden sm:inline">
                    Analisis Multi-Bencana Geologi &amp; Kesiapsiagaan
                  </span>
                </div>
                <p className="text-[11px] text-zinc-400 truncate leading-tight mt-0.5">
                  Zonasi resmi PVMBG (Gerakan Tanah, Gunung Api, Gempabumi) × Keterpaparan Kabupaten Bogor
                </p>
              </div>
            </div>

            {/* Metadata Sumber, Stempel Waktu WIB, Status Cache & Tombol Info Disclaimer */}
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] shrink-0">
              <span className="inline-flex items-center gap-1.5 rounded bg-zinc-900 border border-zinc-800 px-2 py-1 text-zinc-200">
                <Database className="h-3 w-3 text-sky-400 shrink-0" />
                <span className="text-zinc-400">Sumber:</span>
                <strong className="font-semibold text-white">{sourceLabel}</strong>
              </span>

              <span className="inline-flex items-center gap-1.5 rounded bg-zinc-900 border border-zinc-800 px-2 py-1 text-zinc-200 tabular-nums">
                <Clock className="h-3 w-3 text-amber-400 shrink-0" />
                <span>{lastUpdatedText}</span>
              </span>

              {hasCacheInfo && (
                <span
                  className={`inline-flex items-center gap-1 rounded border px-2 py-1 font-medium tabular-nums ${
                    meta.cache_hit
                      ? "bg-emerald-950/80 border-emerald-700/60 text-emerald-300"
                      : "bg-zinc-900 border-zinc-700 text-zinc-200"
                  }`}
                  title="Transparansi penggunaan cache Valkey backend"
                >
                  <Zap className="h-3 w-3 shrink-0" />
                  <span>
                    {meta.cache_hit ? "Cache HIT" : "Live MISS"}
                    {meta.cache_ttl_seconds ? ` · ${meta.cache_ttl_seconds}s` : ""}
                  </span>
                </span>
              )}

              <button
                type="button"
                onClick={() => setShowDisclaimerModal(true)}
                title="Buka informasi disclaimer & sumber data"
                className="inline-flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 px-2 py-1 text-zinc-300 hover:text-white transition-colors cursor-pointer"
              >
                <Info className="h-3 w-3 text-amber-400 shrink-0" />
                <span>Disclaimer</span>
              </button>
            </div>
          </div>
        </header>
      </div>

      {/* Pop-up Disclaimer Kepatuhan (muncul otomatis saat pertama kali membuka website) */}
      {showDisclaimerModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="disclaimer-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/65 backdrop-blur-sm p-4"
          onClick={handleCloseDisclaimer}
        >
          <div
            className="w-full max-w-md rounded-xl border border-zinc-200 bg-white shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-zinc-200 flex items-start justify-between gap-3 bg-zinc-50">
              <div className="flex items-center gap-2.5">
                <div className="h-9 w-9 rounded-lg bg-amber-100 border border-amber-300 flex items-center justify-center text-amber-700 shrink-0">
                  <AlertTriangle className="h-5 w-5" />
                </div>
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-[0.08em] text-zinc-500">
                    Pemberitahuan &amp; Kepatuhan Data
                  </div>
                  <h2
                    id="disclaimer-modal-title"
                    className="text-sm font-bold text-zinc-950"
                  >
                    Disclaimer GeoCluster-ID
                  </h2>
                </div>
              </div>
              <button
                type="button"
                onClick={handleCloseDisclaimer}
                aria-label="Tutup disclaimer"
                className="p-1 rounded-md text-zinc-400 hover:text-zinc-900 hover:bg-zinc-200/70 transition-colors cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5 space-y-3 text-xs text-zinc-700 leading-relaxed">
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-950">
                <strong className="font-bold">Perhatian:</strong> Aplikasi ini{" "}
                <strong>bukan kanal peringatan resmi PVMBG</strong>. Status,
                tingkat aktivitas gunung api, tanggapan gerakan tanah, dan
                kajian gempa bumi resmi selalu mengacu pada{" "}
                <strong className="font-semibold">
                  MAGMA Indonesia, PVMBG
                </strong>{" "}
                (<span className="font-mono text-[11px]">magma.esdm.go.id</span>).
              </div>

              <p>
                Hasil klasterisasi Machine Learning, pemetaan zona grid, dan
                simulasi radius keterpaparan Kabupaten Bogor (penduduk, bangunan,
                sekolah, RS, dan kantor pemda) disediakan semata-mata untuk{" "}
                <strong className="text-zinc-900">
                  edukasi dan dukungan perencanaan kesiapsiagaan bencana
                </strong>
                .
              </p>

              <p className="text-[11px] text-zinc-500">
                Sumber data geologi: <strong className="text-zinc-700">MAGMA Indonesia, PVMBG</strong>{" "}
                · Data keterpaparan Kab. Bogor: BIG/Ina-Geoportal, Grid Populasi,
                Google Open Buildings, serta OSM &amp; Disdik Jabar.
              </p>
            </div>

            <div className="px-5 py-3 border-t border-zinc-200 bg-zinc-50 flex items-center justify-end">
              <button
                type="button"
                onClick={handleCloseDisclaimer}
                className="px-4 py-2 rounded-md text-xs font-semibold bg-zinc-950 hover:bg-zinc-800 text-white transition-colors cursor-pointer"
              >
                Saya Mengerti &amp; Lanjutkan
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
