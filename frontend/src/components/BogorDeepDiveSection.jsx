import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  Building2,
  Cpu,
  Download,
  Filter,
  Flame,
  GraduationCap,
  Hospital,
  Layers,
  MapPin,
  Mountain,
  Search,
  Users,
} from "lucide-react";
import { describeSilhouetteScore } from "../utils/formatters";

function formatNumber(val) {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return "-";
  return new Intl.NumberFormat("id-ID").format(Math.round(Number(val)));
}

export default function BogorDeepDiveSection({
  bogorData,
  loading,
  nClusters,
  onChangeClusters,
  hazardLayerMode,
  onChangeHazardLayerMode,
  activeZoneCluster,
  onSelectZoneCluster,
  selectedDistrict,
  onSelectDistrict,
  onFocusBogorMap,
}) {
  const [districtSearch, setDistrictSearch] = useState("");
  const [districtHazardFilter, setDistrictHazardFilter] = useState("all");
  const [showAllDistricts, setShowAllDistricts] = useState(false);

  const summary = bogorData?.summary;
  const totals = summary?.totals;
  const pvmbgGeo = bogorData?.pvmbg_geohazard || summary?.pvmbg_geohazard;
  const model = bogorData?.model;
  const zoneClusters = bogorData?.zone_clusters ?? [];
  const districtSummary = bogorData?.district_summary ?? [];

  const pvmbgStats = useMemo(() => {
    if (!pvmbgGeo) return null;
    const gmList = pvmbgGeo.ground_movement || [];
    const gmHigh = gmList.filter((i) => i.level_rank >= 4);
    const gmMed = gmList.filter((i) => i.level_rank === 3);
    const volcList = pvmbgGeo.volcano_krb || [];
    const eqList = pvmbgGeo.earthquake_krb || [];
    const eqHigh = eqList.filter((i) => i.level_rank >= 3);
    const eqMed = eqList.filter((i) => i.level_rank === 2);

    return {
      gmHighCells: gmHigh.reduce((a, b) => a + (b.cells || 0), 0),
      gmHighPop: gmHigh.reduce((a, b) => a + (b.population || 0), 0),
      gmMedCells: gmMed.reduce((a, b) => a + (b.cells || 0), 0),
      gmMedPop: gmMed.reduce((a, b) => a + (b.population || 0), 0),
      volcCells: volcList.reduce((a, b) => a + (b.cells || 0), 0),
      volcPop: volcList.reduce((a, b) => a + (b.population || 0), 0),
      volcItems: volcList,
      eqHighCells: eqHigh.reduce((a, b) => a + (b.cells || 0), 0),
      eqHighPop: eqHigh.reduce((a, b) => a + (b.population || 0), 0),
      eqMedCells: eqMed.reduce((a, b) => a + (b.cells || 0), 0),
      eqMedPop: eqMed.reduce((a, b) => a + (b.population || 0), 0),
    };
  }, [pvmbgGeo]);

  const filteredDistricts = useMemo(() => {
    const q = districtSearch.trim().toLowerCase();
    let list = districtSummary;
    if (districtHazardFilter === "landslide") {
      list = list.filter((d) => (d.high_gm_cells || 0) > 0);
    } else if (districtHazardFilter === "volcano") {
      list = list.filter((d) => (d.volcano_krb_cells || 0) > 0);
    } else if (districtHazardFilter === "earthquake") {
      list = list.filter((d) => (d.high_eq_krb_cells || 0) > 0);
    }
    if (q) {
      list = list.filter((d) => d.district.toLowerCase().includes(q));
    }
    return showAllDistricts ? list : list.slice(0, 10);
  }, [districtSummary, districtSearch, districtHazardFilter, showAllDistricts]);

  const districtFilterCounts = useMemo(
    () => ({
      all: districtSummary.length,
      landslide: districtSummary.filter((d) => (d.high_gm_cells || 0) > 0).length,
      volcano: districtSummary.filter((d) => (d.volcano_krb_cells || 0) > 0).length,
      earthquake: districtSummary.filter((d) => (d.high_eq_krb_cells || 0) > 0).length,
    }),
    [districtSummary]
  );

  if (loading && !bogorData) {
    return (
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="animate-pulse space-y-3">
          <div className="h-5 w-72 bg-slate-200 rounded" />
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-20 bg-slate-100 rounded-lg" />
            ))}
          </div>
        </div>
      </section>
    );
  }

  if (!bogorData || !bogorData.available) {
    return null;
  }

  const silScore =
    model?.silhouette_score !== null && model?.silhouette_score !== undefined
      ? Number(model.silhouette_score)
      : null;

  const dbiScore =
    model?.davies_bouldin_index !== null &&
    model?.davies_bouldin_index !== undefined
      ? Number(model.davies_bouldin_index)
      : null;

  const handleExportCsv = () => {
    if (!districtSummary || districtSummary.length === 0) return;
    const headers = [
      "Kecamatan",
      "Zonasi_Bahaya_PVMBG",
      "Penduduk_Jiwa",
      "Bangunan_Unit",
      "Sekolah",
      "Rumah_Sakit",
      "Rata_Jarak_RS_km",
      "Grid_Prioritas_Tinggi",
      "Total_Grid",
      "Grid_Longsor_Tinggi",
      "Grid_KRB_Gunung_Api",
      "Grid_KRB_Gempa_Tinggi",
    ];
    const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = districtSummary.map((d) =>
      [
        d.district,
        (d.pvmbg_hazard_tags || []).join("; "),
        d.population,
        d.buildings,
        d.schools,
        d.hospitals,
        d.avg_nearest_hospital_km,
        d.high_priority_cells,
        d.cell_count,
        d.high_gm_cells || 0,
        d.volcano_krb_cells || 0,
        d.high_eq_krb_cells || 0,
      ]
        .map(esc)
        .join(",")
    );
    const csvContent = "\uFEFF" + [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "geocluster-id-prioritas-kecamatan-bogor.csv";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <section
      aria-label="Studi Kasus Deep-Dive Kabupaten Bogor"
      className="rounded-xl border border-zinc-200/90 bg-white shadow-[0_1px_2px_rgba(9,9,11,0.05)] overflow-hidden"
    >
      {/* Header Minimalis Editorial selaras dengan Navbar */}
      <div className="px-4 sm:px-5 py-4 bg-white border-b border-zinc-200 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-zinc-500">
            <Layers className="h-3.5 w-3.5 text-zinc-600" />
            <span>Analisis Wilayah · Multi-Bahaya PVMBG × Keterpaparan Kab. Bogor</span>
          </div>
          <h2 className="text-base sm:text-lg font-bold tracking-tight text-zinc-950 tabular-nums">
            Klasterisasi Zona Kesiapsiagaan Multi-Bencana Kabupaten Bogor ({formatNumber(model?.total_zones)} Grid ~2 km)
          </h2>
          <p className="text-xs text-zinc-600 max-w-3xl leading-relaxed">
            Menggabungkan <strong className="font-semibold text-zinc-900">Zonasi Multi-Bahaya Resmi PVMBG</strong>{" "}
            (Gerakan Tanah/Longsor, KRB Gunung Salak &amp; Gede, KRB Gempabumi) dengan keterpaparan{" "}
            <strong className="font-semibold text-zinc-900 tabular-nums">{formatNumber(model?.total_zones)} zona spasial</strong>{" "}
            Kabupaten Bogor (penduduk, bangunan, fasilitas publik &amp; jarak RS rujukan).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onChangeClusters && (
            <label className="inline-flex items-center gap-1.5 rounded-md bg-zinc-50 border border-zinc-300 px-2.5 py-1.5 text-xs text-zinc-700 font-medium">
              <span className="text-zinc-500">Klaster:</span>
              <select
                aria-label="Jumlah klaster zona Kabupaten Bogor"
                value={nClusters}
                onChange={(e) => onChangeClusters(Number(e.target.value))}
                className="bg-transparent text-zinc-950 font-semibold focus:outline-none cursor-pointer"
              >
                <option value={2}>2 Zona</option>
                <option value={3}>3 Zona</option>
              </select>
            </label>
          )}
          <button
            type="button"
            onClick={handleExportCsv}
            title="Unduh tabel peringkat 41 kecamatan dalam format CSV"
            className="inline-flex items-center gap-1.5 rounded-md border border-zinc-300 bg-white hover:bg-zinc-50 text-zinc-800 font-semibold text-xs px-3 py-1.5 transition-colors cursor-pointer shrink-0"
          >
            <Download className="h-3.5 w-3.5 text-zinc-600" />
            <span>Unduh CSV</span>
          </button>
          <button
            type="button"
            onClick={onFocusBogorMap}
            className="inline-flex items-center gap-1.5 rounded-md bg-zinc-950 hover:bg-zinc-800 text-white font-semibold text-xs px-3 py-1.5 transition-colors cursor-pointer shrink-0"
          >
            <MapPin className="h-3.5 w-3.5" />
            <span>Fokus Peta</span>
          </button>
        </div>
      </div>

      <div className="p-4 sm:p-5 space-y-5">
        {/* 4 Kartu KPI Ringkas */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 tabular-nums">
          <div className="rounded-lg border border-zinc-200 bg-zinc-50/70 p-3">
            <div className="flex items-center justify-between text-[11px] text-zinc-600 font-medium">
              <span>Populasi Kab. Bogor</span>
              <Users className="h-4 w-4 text-zinc-500" />
            </div>
            <div className="mt-1 text-lg sm:text-xl font-bold tracking-tight text-zinc-950">
              {formatNumber(totals?.population)}
            </div>
            <div className="text-[11px] text-zinc-500">
              jiwa ({formatNumber(totals?.population_subcells)} sel raster 93m)
            </div>
          </div>

          <div className="rounded-lg border border-zinc-200 bg-zinc-50/70 p-3">
            <div className="flex items-center justify-between text-[11px] text-zinc-600 font-medium">
              <span>Tapak Bangunan</span>
              <Building2 className="h-4 w-4 text-zinc-500" />
            </div>
            <div className="mt-1 text-lg sm:text-xl font-bold tracking-tight text-zinc-950">
              {formatNumber(totals?.buildings)}
            </div>
            <div className="text-[11px] text-zinc-500">
              luas ±{((totals?.building_area_m2 || 0) / 1_000_000).toFixed(1)} km² (Open Buildings)
            </div>
          </div>

          <div className="rounded-lg border border-zinc-200 bg-zinc-50/70 p-3">
            <div className="flex items-center justify-between text-[11px] text-zinc-600 font-medium">
              <span>Fasilitas Publik</span>
              <Hospital className="h-4 w-4 text-zinc-500" />
            </div>
            <div className="mt-1 text-lg sm:text-xl font-bold tracking-tight text-zinc-950">
              {formatNumber(totals?.facilities_total)}
            </div>
            <div className="text-[11px] text-zinc-500">
              {formatNumber(totals?.hospitals)} RS · {formatNumber(totals?.schools)} Sekolah ·{" "}
              {formatNumber(totals?.governments)} Pemda
            </div>
          </div>

          <div className="rounded-lg border border-zinc-300 bg-white p-3">
            <div className="flex items-center justify-between text-[11px] text-zinc-600 font-semibold">
              <span>Silhouette Score ML</span>
              <Cpu className="h-4 w-4 text-emerald-700" />
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-lg sm:text-xl font-bold tracking-tight text-zinc-950">
                {silScore !== null ? silScore.toFixed(4) : "—"}
              </span>
              <span className="text-[10px] font-semibold uppercase tracking-wide text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded">
                K-Means
              </span>
            </div>
            <div className="text-[11px] text-zinc-500 mt-0.5">
              {silScore !== null ? describeSilhouetteScore(silScore) : "KMeans"}
              {dbiScore !== null ? ` · DBI ${dbiScore.toFixed(3)}` : ""}
            </div>
          </div>
        </div>

        {/* Ringkasan 3 Layer Multi-Bahaya Geologi Resmi PVMBG (812 Grid Kab. Bogor) */}
        {pvmbgStats && (
          <div className="rounded-xl border border-zinc-200 bg-zinc-50/80 p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-zinc-900">
                Profil Multi-Bahaya Geologi Resmi PVMBG (klik kartu untuk beralih mode peta)
              </div>
              <span className="text-[11px] text-zinc-500 font-medium tabular-nums">
                PVMBG Geospatial API · 812/812 Grid
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs tabular-nums">
              {/* 1. Gerakan Tanah */}
              <button
                type="button"
                onClick={() => {
                  onChangeHazardLayerMode?.("landslide");
                  onFocusBogorMap?.();
                }}
                className={`text-left rounded-lg bg-white border-2 p-3 space-y-1 transition-all ${
                  hazardLayerMode === "landslide"
                    ? "border-amber-600 ring-2 ring-amber-500/25 shadow-sm"
                    : "border-amber-200 hover:border-amber-400"
                }`}
              >
                <div className="flex items-center justify-between font-bold text-amber-950">
                  <span className="inline-flex items-center gap-1.5">
                    <Mountain className="h-4 w-4 text-amber-700" />
                    Gerakan Tanah / Longsor
                  </span>
                  <span className="text-[11px] px-1.5 py-0.5 rounded bg-red-100 text-red-800 font-bold">
                    {pvmbgStats.gmHighCells} grid Tinggi
                  </span>
                </div>
                <div className="text-[11px] text-slate-700">
                  Tinggi &amp; Alur Rombakan:{" "}
                  <strong className="text-red-800">{formatNumber(pvmbgStats.gmHighPop)} jiwa</strong>{" "}
                  ({pvmbgStats.gmHighCells} grid)
                </div>
                <div className="text-[11px] text-slate-600">
                  Menengah:{" "}
                  <strong className="text-slate-900">{formatNumber(pvmbgStats.gmMedPop)} jiwa</strong>{" "}
                  ({pvmbgStats.gmMedCells} grid)
                </div>
                <div className="text-[10px] font-semibold text-amber-800 pt-0.5">
                  {hazardLayerMode === "landslide" ? "● Sedang tampil di peta" : "Klik untuk tampilkan layer Longsor →"}
                </div>
              </button>

              {/* 2. KRB Gunung Api */}
              <button
                type="button"
                onClick={() => {
                  onChangeHazardLayerMode?.("volcano");
                  onFocusBogorMap?.();
                }}
                className={`text-left rounded-lg bg-white border-2 p-3 space-y-1 transition-all ${
                  hazardLayerMode === "volcano"
                    ? "border-rose-600 ring-2 ring-rose-500/25 shadow-sm"
                    : "border-rose-200 hover:border-rose-400"
                }`}
              >
                <div className="flex items-center justify-between font-bold text-rose-950">
                  <span className="inline-flex items-center gap-1.5">
                    <Flame className="h-4 w-4 text-rose-600" />
                    KRB Gunung Api (Salak &amp; Gede)
                  </span>
                  <span className="text-[11px] px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 font-bold">
                    {pvmbgStats.volcCells} grid KRB
                  </span>
                </div>
                <div className="text-[11px] text-slate-700">
                  Total terpapar KRB 1–3:{" "}
                  <strong className="text-rose-800">{formatNumber(pvmbgStats.volcPop)} jiwa</strong>
                </div>
                <div className="flex flex-wrap gap-1 pt-0.5">
                  {pvmbgStats.volcItems.map((v) => (
                    <span
                      key={v.label}
                      className="text-[10px] px-1.5 py-0.5 rounded bg-rose-50 border border-rose-200 text-rose-900 font-semibold"
                    >
                      {v.label}: {v.cells}
                    </span>
                  ))}
                </div>
                <div className="text-[10px] font-semibold text-rose-800 pt-0.5">
                  {hazardLayerMode === "volcano" ? "● Sedang tampil di peta" : "Klik untuk tampilkan KRB Salak & Gede →"}
                </div>
              </button>

              {/* 3. KRB Gempabumi */}
              <button
                type="button"
                onClick={() => {
                  onChangeHazardLayerMode?.("earthquake");
                  onFocusBogorMap?.();
                }}
                className={`text-left rounded-lg bg-white border-2 p-3 space-y-1 transition-all ${
                  hazardLayerMode === "earthquake"
                    ? "border-orange-600 ring-2 ring-orange-500/25 shadow-sm"
                    : "border-orange-200 hover:border-orange-400"
                }`}
              >
                <div className="flex items-center justify-between font-bold text-orange-950">
                  <span className="inline-flex items-center gap-1.5">
                    <AlertTriangle className="h-4 w-4 text-orange-600" />
                    KRB Gempabumi PVMBG
                  </span>
                  <span className="text-[11px] px-1.5 py-0.5 rounded bg-orange-100 text-orange-900 font-bold">
                    {pvmbgStats.eqHighCells} grid Tinggi
                  </span>
                </div>
                <div className="text-[11px] text-slate-700">
                  KRB Tinggi:{" "}
                  <strong className="text-orange-900">{formatNumber(pvmbgStats.eqHighPop)} jiwa</strong>{" "}
                  ({pvmbgStats.eqHighCells} grid)
                </div>
                <div className="text-[11px] text-slate-600">
                  KRB Menengah:{" "}
                  <strong className="text-slate-900">{formatNumber(pvmbgStats.eqMedPop)} jiwa</strong>{" "}
                  ({pvmbgStats.eqMedCells} grid)
                </div>
                <div className="text-[10px] font-semibold text-orange-800 pt-0.5">
                  {hazardLayerMode === "earthquake" ? "● Sedang tampil di peta" : "Klik untuk tampilkan KRB Gempa →"}
                </div>
              </button>
            </div>
          </div>
        )}

        {/* Kartu Filter Klaster Zona (ZONA-1, ZONA-2, ZONA-3) */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
              <Filter className="h-3.5 w-3.5 text-slate-600" />
              <span>Filter Klaster Zona di Peta (klik kartu untuk menyaring grid Kab. Bogor):</span>
            </div>
            {(activeZoneCluster !== null || selectedDistrict) && (
              <button
                type="button"
                onClick={() => {
                  onSelectZoneCluster(null);
                  onSelectDistrict(null);
                }}
                className="text-xs font-semibold text-emerald-700 hover:text-emerald-900 underline"
              >
                Tampilkan Semua Zona ({formatNumber(model?.total_zones)})
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {zoneClusters.map((zc) => {
              const isActive = activeZoneCluster === zc.cluster_id;
              return (
                <button
                  key={zc.cluster_id}
                  type="button"
                  onClick={() => {
                    onChangeHazardLayerMode?.("cluster");
                    onSelectZoneCluster(isActive ? null : zc.cluster_id);
                  }}
                  className={`text-left rounded-xl border-2 p-3.5 transition-all ${
                    isActive
                      ? "bg-slate-50 shadow-md ring-2 ring-offset-1"
                      : "bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50/50"
                  }`}
                  style={
                    isActive
                      ? { borderColor: zc.color, "--tw-ring-color": zc.color }
                      : undefined
                  }
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="inline-flex items-center gap-1.5 text-xs font-extrabold px-2 py-0.5 rounded-full"
                      style={{
                        backgroundColor: `${zc.color}1a`,
                        color: zc.color,
                        border: `1px solid ${zc.color}66`,
                      }}
                    >
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: zc.color }}
                      />
                      {zc.zone_code}
                    </span>
                    <span className="text-xs font-bold text-slate-700">
                      {formatNumber(zc.cell_count)} zona
                    </span>
                  </div>

                  <div className="mt-2 text-xs font-bold text-slate-900 leading-snug">
                    {zc.zone_label}
                  </div>
                  <p className="mt-1 text-[11px] text-slate-600 leading-relaxed line-clamp-2">
                    {zc.summary}
                  </p>

                  <div className="mt-3 pt-2.5 border-t border-slate-100 grid grid-cols-2 gap-x-2 gap-y-1 text-[11px] text-slate-700">
                    <div>
                      Penduduk: <strong className="text-slate-900">{formatNumber(zc.total_population)}</strong>
                    </div>
                    <div>
                      Bangunan: <strong className="text-slate-900">{formatNumber(zc.total_buildings)}</strong>
                    </div>
                    <div>
                      Sekolah: <strong className="text-slate-900">{formatNumber(zc.total_schools)}</strong>
                    </div>
                    <div>
                      Jarak RS: <strong className="text-slate-900">{zc.avg_nearest_hospital_km} km</strong>
                    </div>
                    {(zc.high_gm_cells > 0 || zc.volcano_krb_cells > 0 || zc.high_eq_krb_cells > 0) && (
                      <div className="col-span-2 pt-1 mt-1 border-t border-slate-100 flex flex-wrap gap-1 text-[10px]">
                        {zc.high_gm_cells > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-900 font-semibold">
                            Longsor Tinggi: {zc.high_gm_cells}
                          </span>
                        )}
                        {zc.volcano_krb_cells > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-rose-50 border border-rose-200 text-rose-900 font-semibold">
                            KRB G. Api: {zc.volcano_krb_cells}
                          </span>
                        )}
                        {zc.high_eq_krb_cells > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-orange-50 border border-orange-200 text-orange-900 font-semibold">
                            KRB Gempa Tinggi: {zc.high_eq_krb_cells}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Tabel Prioritas per Kecamatan Kabupaten Bogor */}
        <div className="rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs sm:text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <GraduationCap className="h-4 w-4 text-emerald-700" />
                  <span>Peringkat Kesiapsiagaan Multi-Bencana Kecamatan Kab. Bogor ({districtSummary.length} Kecamatan)</span>
                </h3>
                <p className="text-[11px] text-slate-600 mt-0.5">
                  Saring berdasarkan jenis bahaya PVMBG atau klik salah satu kecamatan untuk menyorot zonanya pada peta.
                </p>
              </div>

              <div className="flex items-center gap-2">
                <div className="relative">
                  <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={districtSearch}
                    onChange={(e) => setDistrictSearch(e.target.value)}
                    placeholder="Cari kecamatan..."
                    className="pl-8 pr-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600 w-44"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setShowAllDistricts((v) => !v)}
                  className="text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-800"
                >
                  {showAllDistricts ? "Top 10" : `Semua (${districtSummary.length})`}
                </button>
              </div>
            </div>

            {/* Filter Cepat Jenis Bahaya PVMBG per Kecamatan */}
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              {[
                { id: "all", label: `Semua (${districtFilterCounts.all})` },
                { id: "landslide", label: `Longsor Tinggi (${districtFilterCounts.landslide})` },
                { id: "volcano", label: `KRB Gunung Api (${districtFilterCounts.volcano})` },
                { id: "earthquake", label: `KRB Gempa Tinggi (${districtFilterCounts.earthquake})` },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => {
                    setDistrictHazardFilter(f.id);
                    if (f.id !== "all") setShowAllDistricts(true);
                  }}
                  className={`px-2.5 py-1 rounded-md border font-semibold transition-colors ${
                    districtHazardFilter === f.id
                      ? "bg-slate-900 text-white border-slate-900"
                      : "bg-white text-slate-700 border-slate-300 hover:bg-slate-100"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto max-h-[340px] overflow-y-auto civic-scroll">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-white sticky top-0 z-10 border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-3.5 py-2.5 font-semibold">Kecamatan</th>
                  <th className="px-3 py-2.5 font-semibold">Zonasi Bahaya PVMBG</th>
                  <th className="px-3 py-2.5 font-semibold text-right">Penduduk</th>
                  <th className="px-3 py-2.5 font-semibold text-right">Bangunan</th>
                  <th className="px-3 py-2.5 font-semibold text-right">Sekolah</th>
                  <th className="px-3 py-2.5 font-semibold text-right">RS</th>
                  <th className="px-3 py-2.5 font-semibold text-right">Rata² Jarak RS</th>
                  <th className="px-3.5 py-2.5 font-semibold text-right">Zona Prioritas Tinggi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredDistricts.map((d) => {
                  const isSelected = selectedDistrict === d.district;
                  return (
                    <tr
                      key={d.district}
                      onClick={() => {
                        onSelectDistrict(isSelected ? null : d.district);
                      }}
                      className={`cursor-pointer transition-colors ${
                        isSelected
                          ? "bg-emerald-50 font-semibold"
                          : "hover:bg-slate-50"
                      }`}
                    >
                      <td className="px-3.5 py-2.5 font-semibold text-slate-900">
                        <span className="inline-flex items-center gap-1.5">
                          {isSelected && (
                            <span className="h-2 w-2 rounded-full bg-emerald-600" />
                          )}
                          {d.district}
                        </span>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex flex-wrap gap-1">
                          {(d.pvmbg_hazard_tags || []).map((tag) => {
                            const isVolc = tag.includes("KRB SALAK") || tag.includes("KRB GEDE") || tag.includes("G. Api");
                            const isHigh = tag.includes("Tinggi");
                            const cls = isVolc
                              ? "bg-rose-50 text-rose-800 border-rose-200"
                              : isHigh
                              ? "bg-amber-50 text-amber-900 border-amber-300"
                              : "bg-slate-100 text-slate-700 border-slate-200";
                            return (
                              <span
                                key={tag}
                                className={`inline-block px-1.5 py-0.5 rounded border text-[10px] font-semibold whitespace-nowrap ${cls}`}
                              >
                                {tag}
                              </span>
                            );
                          })}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right text-slate-800 tabular-nums">
                        {formatNumber(d.population)}
                      </td>
                      <td className="px-3 py-2.5 text-right text-slate-700 tabular-nums">
                        {formatNumber(d.buildings)}
                      </td>
                      <td className="px-3 py-2.5 text-right text-slate-700 tabular-nums">
                        {formatNumber(d.schools)}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">
                        <span
                          className={`inline-block px-1.5 py-0.5 rounded font-semibold ${
                            d.hospitals === 0
                              ? "bg-amber-100 text-amber-900"
                              : "bg-slate-100 text-slate-800"
                          }`}
                        >
                          {d.hospitals}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right text-slate-700 tabular-nums">
                        {d.avg_nearest_hospital_km} km
                      </td>
                      <td className="px-3.5 py-2.5 text-right tabular-nums">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-bold ${
                            d.high_priority_cells > 0
                              ? "bg-red-50 text-red-700 border border-red-200"
                              : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {d.high_priority_cells}/{d.cell_count} grid
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Transparansi Fitur ML & Sumber Data data-maben */}
        <div className="rounded-lg bg-slate-50 border border-slate-200 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-[11px] text-slate-600">
          <div>
            <strong className="text-slate-800">Model ML Zona:</strong> {model?.algorithm} (
            {model?.scaler}) · Fitur:{" "}
            <span className="font-medium text-slate-800">
              {(model?.feature_labels || []).join(", ")}
            </span>
          </div>
          <div className="text-slate-500">
            Sumber: PVMBG Geospatial API (Multi-Bahaya) · BIG/Ina-Geoportal · Grid Populasi · Google Open Buildings · OSM &amp; Disdik Jabar 2025
          </div>
        </div>
      </div>
    </section>
  );
}
