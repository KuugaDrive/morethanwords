import React from "react";
import { Activity, AlertTriangle, Clock, Database, Zap } from "lucide-react";
import { formatWibTimestamp } from "../utils/formatters";

export default function HeaderCompliance({ meta }) {
  const sourceLabel = meta?.source || "MAGMA Indonesia, PVMBG";
  const lastUpdatedText = formatWibTimestamp(meta?.last_updated);
  const hasCacheInfo = typeof meta?.cache_hit === "boolean";

  return (
    <div className="sticky top-0 z-30 shadow-sm">
      {/* Header Utama (tanpa logo PVMBG, Badan Geologi, atau Kementerian ESDM) */}
      <header className="bg-slate-900 text-white border-b border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start sm:items-center gap-3">
            <div
              className="h-9 w-9 rounded-lg bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center text-emerald-300 shrink-0 mt-0.5 sm:mt-0"
              aria-hidden="true"
            >
              <Activity className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-sm sm:text-base font-bold tracking-tight text-white leading-snug">
                GeoCluster-ID — Sistem Analisis Klaster &amp; Kesiapsiagaan Bencana Geologi
              </h1>
              <p className="text-xs text-slate-300 mt-0.5">
                Pemetaan klaster kejadian gempa bumi &amp; tsunami untuk edukasi kesiapsiagaan masyarakat
              </p>
            </div>
          </div>

          {/* Metadata Sumber, Waktu WIB & Status Cache Transparan */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 rounded-md bg-slate-800 border border-slate-700 px-2.5 py-1 text-slate-100">
              <Database className="h-3.5 w-3.5 text-sky-400 shrink-0" />
              <span>
                Sumber: <strong className="font-semibold">{sourceLabel}</strong>
              </span>
            </span>

            <span className="inline-flex items-center gap-1.5 rounded-md bg-slate-800 border border-slate-700 px-2.5 py-1 text-slate-100">
              <Clock className="h-3.5 w-3.5 text-amber-300 shrink-0" />
              <span>Pembaruan: {lastUpdatedText}</span>
            </span>

            {hasCacheInfo && (
              <span
                className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-medium ${
                  meta.cache_hit
                    ? "bg-emerald-950/70 border-emerald-500/40 text-emerald-200"
                    : "bg-sky-950/70 border-sky-500/40 text-sky-200"
                }`}
                title="Transparansi penggunaan cache Valkey backend"
              >
                <Zap className="h-3.5 w-3.5 shrink-0" />
                <span>
                  {meta.cache_hit ? "Dari Cache (HIT)" : "Data Baru (MISS)"}
                  {meta.cache_ttl_seconds ? ` · TTL ${meta.cache_ttl_seconds} dtk` : ""}
                </span>
              </span>
            )}
          </div>
        </div>
      </header>

      {/* Banner Disclaimer Kepatuhan (Selalu Terlihat) */}
      <div
        role="note"
        aria-label="Disclaimer kepatuhan sumber resmi"
        className="bg-amber-50 border-b border-amber-300 text-amber-950"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2 flex items-start gap-2 text-xs sm:text-[13px] leading-snug">
          <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
          <p>
            <strong className="font-bold">Perhatian:</strong> Bukan kanal peringatan
            resmi PVMBG. Status dan tingkat aktivitas resmi selalu mengacu pada{" "}
            <strong className="font-semibold">MAGMA Indonesia, PVMBG</strong>.
          </p>
        </div>
      </div>
    </div>
  );
}
