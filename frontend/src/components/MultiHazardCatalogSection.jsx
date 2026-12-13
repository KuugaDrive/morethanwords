import React, { useMemo, useState } from "react";
import {
  Activity,
  ChevronRight,
  ExternalLink,
  Flame,
  Mountain,
  Search,
  ShieldCheck,
} from "lucide-react";
import { isSafeExternalUrl } from "../utils/formatters";

function formatNumber(val) {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return "-";
  return new Intl.NumberFormat("id-ID").format(Math.round(Number(val)));
}

function getVolcanoStatusBadge(level) {
  const lv = Number(level || 1);
  if (lv >= 4) return "bg-red-700 text-white border-red-700";
  if (lv === 3) return "bg-orange-100 text-orange-900 border-orange-300";
  if (lv === 2) return "bg-amber-100 text-amber-900 border-amber-300";
  return "bg-emerald-100 text-emerald-900 border-emerald-300";
}

export default function MultiHazardCatalogSection({
  bogorZones = [],
  groundMovements = [],
  selectedGroundMovementId = null,
  onSelectGroundMovement,
  volcanoVars = [],
  onSelectVolcanoVar,
  earthquakeCount = 0,
  onSelectLandslideZone,
  onSelectVolcanoZone,
  earthquakeContentNode,
}) {
  const [activeTab, setActiveTab] = useState("landslide");
  const [zoneQuery, setZoneQuery] = useState("");

  const highLandslideZones = useMemo(() => {
    const q = zoneQuery.trim().toLowerCase();
    return bogorZones
      .filter((z) => Number(z.pvmbg_gm_level || 0) >= 4)
      .filter((z) =>
        q
          ? String(z.district || "").toLowerCase().includes(q) ||
            String(z.pvmbg_gm_label || "").toLowerCase().includes(q)
          : true
      )
      .sort((a, b) => (b.population || 0) - (a.population || 0));
  }, [bogorZones, zoneQuery]);

  const volcanoKrbZones = useMemo(() => {
    const q = zoneQuery.trim().toLowerCase();
    return bogorZones
      .filter((z) => Number(z.pvmbg_volcano_krb || 0) > 0)
      .filter((z) =>
        q
          ? String(z.district || "").toLowerCase().includes(q) ||
            String(z.pvmbg_volcano_name || "").toLowerCase().includes(q)
          : true
      )
      .sort(
        (a, b) =>
          (b.pvmbg_volcano_krb || 0) - (a.pvmbg_volcano_krb || 0) ||
          (b.population || 0) - (a.population || 0)
      );
  }, [bogorZones, zoneQuery]);

  const totalHighLandslide = useMemo(
    () => bogorZones.filter((z) => Number(z.pvmbg_gm_level || 0) >= 4).length,
    [bogorZones]
  );
  const totalVolcanoKrb = useMemo(
    () => bogorZones.filter((z) => Number(z.pvmbg_volcano_krb || 0) > 0).length,
    [bogorZones]
  );

  return (
    <section
      aria-label="Katalog Analisis Geologi & Zona Rawan Multi-Bencana PVMBG"
      className="space-y-4 pt-4 border-t border-zinc-200"
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-zinc-500">
            Analisis Geologi Resmi PVMBG &amp; Zona Rawan · MAGMA Open API v2
          </span>
          <h2 className="text-base font-bold tracking-tight text-zinc-950 mt-0.5">
            Katalog Laporan Resmi PVMBG &amp; Zona Terpapar per Jenis Bencana
          </h2>
        </div>

        {/* 3 Tab Bencana Setara */}
        <div className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-zinc-200/80 p-1 border border-zinc-300/60 text-xs font-semibold">
          <button
            type="button"
            onClick={() => {
              setActiveTab("landslide");
              setZoneQuery("");
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md transition-all cursor-pointer tabular-nums ${
              activeTab === "landslide"
                ? "bg-white text-zinc-950 shadow-sm"
                : "text-zinc-600 hover:text-zinc-950"
            }`}
          >
            <Mountain className="h-3.5 w-3.5 text-amber-700" />
            <span>
              Gerakan Tanah ({groundMovements.length} laporan · {totalHighLandslide} zona)
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab("volcano");
              setZoneQuery("");
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md transition-all cursor-pointer tabular-nums ${
              activeTab === "volcano"
                ? "bg-white text-zinc-950 shadow-sm"
                : "text-zinc-600 hover:text-zinc-950"
            }`}
          >
            <Flame className="h-3.5 w-3.5 text-red-600" />
            <span>
              Gunung Api ({volcanoVars.length} VAR · {totalVolcanoKrb} KRB)
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("earthquake")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md transition-all cursor-pointer tabular-nums ${
              activeTab === "earthquake"
                ? "bg-white text-zinc-950 shadow-sm"
                : "text-zinc-600 hover:text-zinc-950"
            }`}
          >
            <Activity className="h-3.5 w-3.5 text-zinc-700" />
            <span>Gempa Bumi ({earthquakeCount} kajian)</span>
          </button>
        </div>
      </div>

      {/* TAB 1: GERAKAN TANAH (Laporan Analisis Geologi PVMBG + 68 Zona Tinggi) */}
      {activeTab === "landslide" && (
        <div className="space-y-4">
          {/* 1A: Daftar Laporan Penyelidikan & Tanggapan Gerakan Tanah Resmi PVMBG */}
          <div className="rounded-xl border border-zinc-200/90 bg-white shadow-[0_1px_2px_rgba(9,9,11,0.05)] overflow-hidden">
            <div className="px-4 py-3 border-b border-zinc-200 flex flex-wrap items-center justify-between gap-2 bg-zinc-50/70">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-zinc-800 shrink-0" />
                <div>
                  <h3 className="text-sm font-bold text-zinc-950">
                    Laporan Penyelidikan &amp; Tanggapan Geologi Gerakan Tanah Resmi PVMBG (Bogor &amp; Sekitar)
                  </h3>
                  <p className="text-[11px] text-zinc-500">
                    Sumber live: `/api/v2/ground-movement/filter` · Klik baris untuk membaca analisis geologi lengkap &amp; simulasi keterpaparan.
                  </p>
                </div>
              </div>
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-white border border-zinc-200 text-zinc-700 tabular-nums">
                {groundMovements.length} laporan resmi
              </span>
            </div>

            <div className="overflow-auto max-h-[300px] civic-scroll">
              <table className="w-full text-left text-xs border-collapse tabular-nums">
                <thead className="bg-zinc-50 sticky top-0 z-10 border-b border-zinc-200 text-[11px] uppercase tracking-wider text-zinc-500">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Judul Laporan Geologi PVMBG</th>
                    <th className="px-3.5 py-2.5 font-semibold">Waktu (WIB)</th>
                    <th className="px-3.5 py-2.5 font-semibold">Wilayah</th>
                    <th className="px-3.5 py-2.5 font-semibold text-right">Paparan 10 km</th>
                    <th className="px-3 py-2.5 font-semibold text-right">Baca</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200/70">
                  {groundMovements.map((gm) => {
                    const isSelected = gm.id === selectedGroundMovementId;
                    const pop = gm.bogor_exposure?.exposed_population;
                    return (
                      <tr
                        key={gm.id}
                        onClick={() => onSelectGroundMovement?.(gm)}
                        className={`cursor-pointer transition-colors ${
                          isSelected ? "bg-amber-50/70" : "hover:bg-zinc-50"
                        }`}
                      >
                        <td
                          className={`px-4 py-2.5 ${
                            isSelected ? "border-l-[3px] border-l-amber-700 pl-[13px]" : ""
                          }`}
                        >
                          <div className="font-semibold text-zinc-950 leading-snug">
                            {gm.judul}
                          </div>
                          <div className="text-[11px] text-zinc-500 mt-0.5 line-clamp-1">
                            Pelapor: {gm.pelapor || "Tim PVMBG"}
                          </div>
                        </td>
                        <td className="px-3.5 py-2.5 text-zinc-700 whitespace-nowrap">
                          {gm.local_datetime || "-"}
                        </td>
                        <td className="px-3.5 py-2.5 text-zinc-700">
                          {gm.kecamatan
                            ? `Kec. ${gm.kecamatan}${gm.kabupaten_kota ? `, ${gm.kabupaten_kota}` : ""}`
                            : gm.kabupaten_kota || "Jawa Barat"}
                        </td>
                        <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                          {pop ? (
                            <div className="inline-flex flex-col items-end">
                              <span className="font-semibold text-emerald-800">
                                ±{formatNumber(pop)} jiwa
                              </span>
                              {gm.resolved_location?.source === "centroid_kecamatan" && (
                                <span className="text-[10px] text-zinc-500">
                                  est. centroid Kec. {gm.resolved_location.district}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-zinc-400">Luar Kab. Bogor</span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-right text-zinc-400">
                          <ChevronRight className="h-4 w-4 inline-block" />
                        </td>
                      </tr>
                    );
                  })}
                  {groundMovements.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-4 py-6 text-center text-zinc-500">
                        Belum ada laporan tanggapan gerakan tanah yang termuat.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* 1B: 68 Zona Grid Gerakan Tanah Tinggi & Alur Rombakan PVMBG */}
          <div className="rounded-xl border border-zinc-200/90 bg-white shadow-[0_1px_2px_rgba(9,9,11,0.05)] overflow-hidden">
            <div className="px-4 py-3 border-b border-zinc-200 flex flex-wrap items-center justify-between gap-2 bg-white">
              <div>
                <h3 className="text-sm font-bold text-zinc-950">
                  Zona Kerentanan Gerakan Tanah Tinggi &amp; Alur Rombakan PVMBG (Kab. Bogor)
                </h3>
                <p className="text-[11px] text-zinc-500 mt-0.5">
                  Klik baris mana saja untuk membuka simulasi radius dampak &amp; RS terdekat pada peta di atas.
                </p>
              </div>
              <div className="relative">
                <Search className="h-3.5 w-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={zoneQuery}
                  onChange={(e) => setZoneQuery(e.target.value)}
                  placeholder="Cari kecamatan..."
                  className="pl-8 pr-3 py-1.5 text-xs rounded-md border border-zinc-300 bg-zinc-50 text-zinc-900 focus:bg-white focus:outline-none focus:ring-1 focus:ring-zinc-900 w-48"
                />
              </div>
            </div>

            <div className="overflow-auto max-h-[340px] civic-scroll">
              <table className="w-full text-left text-xs border-collapse tabular-nums">
                <thead className="bg-zinc-50 sticky top-0 z-10 border-b border-zinc-200 text-[11px] uppercase tracking-wider text-zinc-500">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Kecamatan &amp; Grid</th>
                    <th className="px-3.5 py-2.5 font-semibold">Zonasi Resmi PVMBG</th>
                    <th className="px-3.5 py-2.5 font-semibold text-right">Penduduk</th>
                    <th className="px-3.5 py-2.5 font-semibold text-right">Bangunan</th>
                    <th className="px-3.5 py-2.5 font-semibold text-right">Sekolah</th>
                    <th className="px-3.5 py-2.5 font-semibold text-right">RS Terdekat</th>
                    <th className="px-3 py-2.5 font-semibold text-right">Simulasi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200/70">
                  {highLandslideZones.map((z) => {
                    const isDebris = String(z.pvmbg_gm_label || "")
                      .toLowerCase()
                      .includes("rombakan");
                    return (
                      <tr
                        key={z.id}
                        onClick={() => onSelectLandslideZone(z)}
                        className="cursor-pointer hover:bg-amber-50/50 transition-colors"
                      >
                        <td className="px-4 py-2.5">
                          <div className="font-semibold text-zinc-950">
                            Kec. {z.district}
                          </div>
                          <div className="text-[10px] font-mono text-zinc-500">
                            {z.lat.toFixed(4)}, {z.lon.toFixed(4)}
                          </div>
                        </td>
                        <td className="px-3.5 py-2.5">
                          <span
                            className={`inline-block px-2 py-0.5 rounded border text-[11px] font-bold ${
                              isDebris
                                ? "bg-red-100 text-red-900 border-red-300"
                                : "bg-amber-100 text-amber-900 border-amber-300"
                            }`}
                          >
                            {z.pvmbg_gm_label}
                          </span>
                        </td>
                        <td className="px-3.5 py-2.5 text-right font-semibold text-zinc-900">
                          {formatNumber(z.population)} jiwa
                        </td>
                        <td className="px-3.5 py-2.5 text-right text-zinc-700">
                          {formatNumber(z.building_count)}
                        </td>
                        <td className="px-3.5 py-2.5 text-right text-zinc-700">
                          {z.schools}
                        </td>
                        <td className="px-3.5 py-2.5 text-right text-zinc-700">
                          {z.nearest_hospital_km} km
                        </td>
                        <td className="px-3 py-2.5 text-right text-zinc-400">
                          <ChevronRight className="h-4 w-4 inline-block" />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: GUNUNG API (Laporan VAR Resmi PVMBG + 21 Zona KRB Salak & Gede) */}
      {activeTab === "volcano" && (
        <div className="space-y-4">
          {/* 2A: Laporan Aktivitas Gunung Api (VAR) Live PVMBG */}
          <div className="rounded-xl border border-zinc-200/90 bg-white shadow-[0_1px_2px_rgba(9,9,11,0.05)] overflow-hidden">
            <div className="px-4 py-3 border-b border-zinc-200 flex flex-wrap items-center justify-between gap-2 bg-zinc-50/70">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-zinc-800 shrink-0" />
                <div>
                  <h3 className="text-sm font-bold text-zinc-950">
                    Laporan Aktivitas Gunung Api (VAR) Resmi PVMBG — Bogor, Jawa Barat &amp; Selat Sunda
                  </h3>
                  <p className="text-[11px] text-zinc-500">
                    Sumber live: `/api/v2/volcano/var` · Klik G. Salak atau G. Gede untuk membuka laporan VAR &amp; simulasi keterpaparan Kab. Bogor.
                  </p>
                </div>
              </div>
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-white border border-zinc-200 text-zinc-700 tabular-nums">
                {volcanoVars.length} gunung api
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 p-4">
              {volcanoVars.map((v) => {
                const ga = v.gunung_api || {};
                const lt = v.laporan_terakhir || {};
                const isBogor = Boolean(v.is_bogor_border);
                const shareUrl = isSafeExternalUrl(v.share?.url) ? v.share.url : null;
                return (
                  <div
                    key={ga.code}
                    onClick={() => isBogor && onSelectVolcanoVar?.(v)}
                    className={`rounded-lg border p-3 space-y-2 text-xs transition-all ${
                      isBogor
                        ? "border-zinc-300 border-l-4 border-l-red-600 bg-white hover:bg-zinc-50 cursor-pointer"
                        : "border-zinc-200 bg-zinc-50/60"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-zinc-950 text-sm">
                          G. {ga.nama}
                        </span>
                        <span className="text-[10px] font-mono text-zinc-500">
                          ({ga.code})
                        </span>
                        {isBogor && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-red-50 text-red-800 border border-red-200">
                            Perbatasan Kab. Bogor
                          </span>
                        )}
                      </div>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded border ${getVolcanoStatusBadge(
                          ga.status
                        )}`}
                      >
                        {ga.status_label}
                      </span>
                    </div>

                    <div className="text-[11px] text-zinc-500 tabular-nums">
                      Tanggal VAR: <strong className="text-zinc-800">{lt.tanggal || "-"}</strong> ·{" "}
                      Ketinggian: <strong className="text-zinc-800">{ga.elevation} mdpl</strong>
                      {v.bogor_exposure?.exposed_population ? (
                        <>
                          {" · "}
                          <strong className="text-emerald-800">
                            ±{formatNumber(v.bogor_exposure.exposed_population)} jiwa
                          </strong>{" "}
                          di Kab. Bogor ({v.bogor_exposure.analysis_radius_km} km)
                        </>
                      ) : null}
                    </div>

                    {lt.visual_deskripsi && (
                      <p className="text-[11px] text-zinc-700 line-clamp-2 leading-relaxed">
                        <strong>Visual:</strong> {lt.visual_deskripsi}
                      </p>
                    )}

                    {lt.rekomendasi_text && (
                      <p className="text-[11px] text-zinc-700 bg-zinc-50 border border-zinc-200/80 rounded p-2 line-clamp-3 leading-relaxed">
                        <strong className="text-zinc-900">Rekomendasi PVMBG:</strong>{" "}
                        {lt.rekomendasi_text}
                      </p>
                    )}

                    <div className="flex items-center justify-between gap-2 pt-0.5 text-[11px]">
                      {isBogor ? (
                        <span className="font-semibold text-red-700">
                          Klik kartu untuk simulasi radius Kab. Bogor →
                        </span>
                      ) : (
                        <span className="text-zinc-500">Pemantauan regional</span>
                      )}
                      {shareUrl && (
                        <a
                          href={shareUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center gap-1 font-semibold text-zinc-700 hover:text-zinc-950"
                        >
                          <span>MAGMA</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 2B: 21 Zona Grid KRB Gunung Salak & Gede di Kab. Bogor */}
          <div className="rounded-xl border border-zinc-200/90 bg-white shadow-[0_1px_2px_rgba(9,9,11,0.05)] overflow-hidden">
            <div className="px-4 py-3 border-b border-zinc-200 flex flex-wrap items-center justify-between gap-2 bg-white">
              <div>
                <h3 className="text-sm font-bold text-zinc-950">
                  Zona Kawasan Rawan Bencana (KRB) Gunung Salak &amp; Gunung Gede di Kab. Bogor
                </h3>
                <p className="text-[11px] text-zinc-500 mt-0.5">
                  Klik baris untuk menyorot lereng gunung api terkait &amp; menghitung radius dampak erupsi.
                </p>
              </div>
              <div className="relative">
                <Search className="h-3.5 w-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={zoneQuery}
                  onChange={(e) => setZoneQuery(e.target.value)}
                  placeholder="Cari Salak, Gede, kec..."
                  className="pl-8 pr-3 py-1.5 text-xs rounded-md border border-zinc-300 bg-zinc-50 text-zinc-900 focus:bg-white focus:outline-none focus:ring-1 focus:ring-zinc-900 w-48"
                />
              </div>
            </div>

            <div className="overflow-auto max-h-[340px] civic-scroll">
              <table className="w-full text-left text-xs border-collapse tabular-nums">
                <thead className="bg-zinc-50 sticky top-0 z-10 border-b border-zinc-200 text-[11px] uppercase tracking-wider text-zinc-500">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Gunung Api &amp; Level KRB</th>
                    <th className="px-3.5 py-2.5 font-semibold">Kecamatan &amp; Koordinat</th>
                    <th className="px-3.5 py-2.5 font-semibold">Gerakan Tanah</th>
                    <th className="px-3.5 py-2.5 font-semibold text-right">Penduduk</th>
                    <th className="px-3.5 py-2.5 font-semibold text-right">Bangunan</th>
                    <th className="px-3.5 py-2.5 font-semibold text-right">RS Terdekat</th>
                    <th className="px-3 py-2.5 font-semibold text-right">Simulasi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200/70">
                  {volcanoKrbZones.map((z) => {
                    const krb = Number(z.pvmbg_volcano_krb || 1);
                    const badgeCls =
                      krb >= 3
                        ? "bg-red-900 text-white border-red-900"
                        : krb === 2
                        ? "bg-red-100 text-red-900 border-red-300"
                        : "bg-orange-100 text-orange-900 border-orange-300";
                    return (
                      <tr
                        key={z.id}
                        onClick={() => onSelectVolcanoZone(z)}
                        className="cursor-pointer hover:bg-red-50/40 transition-colors"
                      >
                        <td className="px-4 py-2.5">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] font-bold ${badgeCls}`}
                          >
                            <Flame className="h-3 w-3" />
                            <span>
                              G. {z.pvmbg_volcano_name} · KRB {krb}
                            </span>
                          </span>
                        </td>
                        <td className="px-3.5 py-2.5">
                          <div className="font-semibold text-zinc-950">
                            Kec. {z.district}
                          </div>
                          <div className="text-[10px] font-mono text-zinc-500">
                            {z.lat.toFixed(4)}, {z.lon.toFixed(4)}
                          </div>
                        </td>
                        <td className="px-3.5 py-2.5 text-zinc-700">
                          {z.pvmbg_gm_label || "-"}
                        </td>
                        <td className="px-3.5 py-2.5 text-right font-semibold text-zinc-900">
                          {formatNumber(z.population)} jiwa
                        </td>
                        <td className="px-3.5 py-2.5 text-right text-zinc-700">
                          {formatNumber(z.building_count)}
                        </td>
                        <td className="px-3.5 py-2.5 text-right text-zinc-700">
                          {z.nearest_hospital_km} km
                        </td>
                        <td className="px-3 py-2.5 text-right text-zinc-400">
                          <ChevronRight className="h-4 w-4 inline-block" />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: ARSIP & KLASTERISASI KAJIAN GEMPA BUMI MAGMA */}
      {activeTab === "earthquake" && (
        <div className="space-y-4">{earthquakeContentNode}</div>
      )}
    </section>
  );
}
