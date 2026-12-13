import React, { useEffect, useState } from "react";
import { X } from "lucide-react";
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
      {/* Navbar Minimalis (tanpa ikon dekoratif, tanpa pill soup, tanpa logo instansi pemerintah) */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-zinc-200/90">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-12 flex items-center justify-between gap-4">
          {/* Kiri: Wordmark & Cakupan Ringkas */}
          <div className="flex items-center gap-2.5 min-w-0">
            <h1 className="text-[14px] font-bold tracking-tight text-zinc-950 whitespace-nowrap">
              GeoCluster-ID
            </h1>
            <span
              className="h-3.5 w-px bg-zinc-200 hidden sm:inline-block shrink-0"
              aria-hidden="true"
            />
            <span className="text-xs text-zinc-500 truncate hidden sm:inline">
              Multi-Bahaya Geologi · Kabupaten Bogor
            </span>
          </div>

          {/* Kanan: Metadata Tipografis Bersih */}
          <div className="flex items-center gap-3 text-[11px] text-zinc-500 shrink-0">
            <span className="hidden md:inline">
              Sumber:{" "}
              <strong className="font-medium text-zinc-800">{sourceLabel}</strong>
            </span>

            <span
              className="hidden lg:inline-block h-3 w-px bg-zinc-200"
              aria-hidden="true"
            />

            <span className="hidden lg:inline tabular-nums">
              {lastUpdatedText}
            </span>

            {hasCacheInfo && (
              <>
                <span
                  className="hidden sm:inline-block h-3 w-px bg-zinc-200"
                  aria-hidden="true"
                />
                <span
                  className="inline-flex items-center gap-1.5 text-zinc-600 tabular-nums"
                  title={`Cache Valkey (${meta.cache_hit ? "HIT" : "MISS"}${
                    meta.cache_ttl_seconds
                      ? `, TTL ${meta.cache_ttl_seconds} dtk`
                      : ""
                  })`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      meta.cache_hit ? "bg-emerald-600" : "bg-zinc-400"
                    }`}
                    aria-hidden="true"
                  />
                  <span>{meta.cache_hit ? "Cache" : "Live"}</span>
                </span>
              </>
            )}

            <span
              className="h-3 w-px bg-zinc-200"
              aria-hidden="true"
            />

            <button
              type="button"
              onClick={() => setShowDisclaimerModal(true)}
              className="font-medium text-zinc-700 hover:text-zinc-950 underline-offset-4 hover:underline transition-colors cursor-pointer"
            >
              Disclaimer
            </button>
          </div>
        </div>
      </header>

      {/* Pop-up Disclaimer Kepatuhan (muncul otomatis 1x saat pertama buka) */}
      {showDisclaimerModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="disclaimer-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/50 backdrop-blur-[2px] p-4"
          onClick={handleCloseDisclaimer}
        >
          <div
            className="w-full max-w-md rounded-xl border border-zinc-200 bg-white shadow-xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-zinc-100 flex items-center justify-between gap-3">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-zinc-400">
                  Kepatuhan Sumber Data
                </p>
                <h2
                  id="disclaimer-modal-title"
                  className="text-sm font-bold text-zinc-950 mt-0.5"
                >
                  Disclaimer GeoCluster-ID
                </h2>
              </div>
              <button
                type="button"
                onClick={handleCloseDisclaimer}
                aria-label="Tutup disclaimer"
                className="p-1 rounded-md text-zinc-400 hover:text-zinc-900 hover:bg-zinc-100 transition-colors cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="px-5 py-4 space-y-3 text-xs text-zinc-600 leading-relaxed">
              <p className="border-l-2 border-amber-500 pl-3 text-zinc-800">
                <strong className="font-semibold text-zinc-950">
                  Bukan kanal peringatan resmi PVMBG.
                </strong>{" "}
                Status, tingkat aktivitas gunung api, tanggapan gerakan tanah,
                dan kajian gempa bumi resmi selalu mengacu pada{" "}
                <strong className="font-semibold text-zinc-950">
                  MAGMA Indonesia, PVMBG
                </strong>{" "}
                (<span className="font-mono text-[11px]">magma.esdm.go.id</span>).
              </p>

              <p>
                Klasterisasi Machine Learning, pemetaan grid, dan simulasi
                keterpaparan Kabupaten Bogor (penduduk, bangunan, sekolah, RS,
                dan kantor pemda) disediakan untuk edukasi dan dukungan
                perencanaan kesiapsiagaan bencana.
              </p>

              <p className="text-[11px] text-zinc-500 pt-1 border-t border-zinc-100">
                Sumber: <strong className="text-zinc-700">{sourceLabel}</strong> ·
                Pembaruan: <span className="tabular-nums">{lastUpdatedText}</span>
              </p>
            </div>

            <div className="px-5 py-3 border-t border-zinc-100 bg-zinc-50/70 flex items-center justify-end">
              <button
                type="button"
                onClick={handleCloseDisclaimer}
                className="px-4 py-1.5 rounded-md text-xs font-semibold bg-zinc-950 hover:bg-zinc-800 text-white transition-colors cursor-pointer"
              >
                Mengerti &amp; Lanjutkan
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
