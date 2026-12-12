import React, { useMemo, useState } from "react";
import {
  Building2,
  Cpu,
  Filter,
  GraduationCap,
  Hospital,
  Layers,
  MapPin,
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
  activeZoneCluster,
  onSelectZoneCluster,
  selectedDistrict,
  onSelectDistrict,
  onFocusBogorMap,
}) {
  const [districtSearch, setDistrictSearch] = useState("");
  const [showAllDistricts, setShowAllDistricts] = useState(false);

  const summary = bogorData?.summary;
  const totals = summary?.totals;
  const model = bogorData?.model;
  const zoneClusters = bogorData?.zone_clusters ?? [];
  const districtSummary = bogorData?.district_summary ?? [];

  const filteredDistricts = useMemo(() => {
    const q = districtSearch.trim().toLowerCase();
    const list = q
      ? districtSummary.filter((d) => d.district.toLowerCase().includes(q))
      : districtSummary;
    return showAllDistricts ? list : list.slice(0, 10);
  }, [districtSummary, districtSearch, showAllDistricts]);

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

  return (
    <section
      aria-label="Studi Kasus Deep-Dive Kabupaten Bogor"
      className="rounded-xl border border-emerald-200 bg-white shadow-sm overflow-hidden"
    >
      {/* Header Deep-Dive */}
      <div className="px-4 sm:px-5 py-4 bg-gradient-to-r from-emerald-950 via-slate-900 to-slate-900 text-white flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-300">
            <Layers className="h-3.5 w-3.5" />
            <span>Studi Kasus Deep-Dive · Data Spasial Keterpaparan (data-maben)</span>
          </div>
          <h2 className="text-base sm:text-lg font-extrabold tracking-tight text-white">
            Klasterisasi Zona Kesiapsiagaan Kabupaten Bogor ({formatNumber(model?.total_zones)} Grid ~2 km)
          </h2>
          <p className="text-xs text-slate-300 max-w-3xl">
            Mengatasi keterbatasan jumlah kejadian gempa lokal di API MAGMA dengan mengklasterkan{" "}
            <strong className="text-white">{formatNumber(model?.total_zones)} zona spasial</strong>{" "}
            Kabupaten Bogor berdasarkan kepadatan penduduk, bangunan, jarak ke RS rujukan
            {model?.seismic_feature_active
              ? `, serta bobot paparan seismik dari ${model.magma_earthquakes_integrated} kejadian gempa MAGMA.`
              : " (bobot seismik MAGMA otomatis aktif ketika data gempa regional tersedia)."}
          </p>
        </div>

        <button
          type="button"
          onClick={onFocusBogorMap}
          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs px-3.5 py-2 transition-colors shrink-0"
        >
          <MapPin className="h-3.5 w-3.5" />
          <span>Fokus Peta ke Kab. Bogor</span>
        </button>
      </div>

      <div className="p-4 sm:p-5 space-y-5">
        {/* 4 Kartu KPI Ringkas */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
            <div className="flex items-center justify-between text-xs text-slate-600 font-medium">
              <span>Populasi Kab. Bogor</span>
              <Users className="h-4 w-4 text-emerald-700" />
            </div>
            <div className="mt-1 text-lg sm:text-xl font-extrabold text-slate-950">
              {formatNumber(totals?.population)}
            </div>
            <div className="text-[11px] text-slate-500">
              jiwa ({formatNumber(totals?.population_subcells)} sel raster 93m)
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
            <div className="flex items-center justify-between text-xs text-slate-600 font-medium">
              <span>Tapak Bangunan</span>
              <Building2 className="h-4 w-4 text-indigo-700" />
            </div>
            <div className="mt-1 text-lg sm:text-xl font-extrabold text-slate-950">
              {formatNumber(totals?.buildings)}
            </div>
            <div className="text-[11px] text-slate-500">
              luas ±{((totals?.building_area_m2 || 0) / 1_000_000).toFixed(1)} km² (Google Buildings)
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
            <div className="flex items-center justify-between text-xs text-slate-600 font-medium">
              <span>Fasilitas Publik</span>
              <Hospital className="h-4 w-4 text-rose-600" />
            </div>
            <div className="mt-1 text-lg sm:text-xl font-extrabold text-slate-950">
              {formatNumber(totals?.facilities_total)}
            </div>
            <div className="text-[11px] text-slate-500">
              {formatNumber(totals?.hospitals)} RS · {formatNumber(totals?.schools)} Sekolah ·{" "}
              {formatNumber(totals?.governments)} Pemda
            </div>
          </div>

          <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3">
            <div className="flex items-center justify-between text-xs text-emerald-900 font-semibold">
              <span>Kualitas Klaster ML</span>
              <Cpu className="h-4 w-4 text-emerald-700" />
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-lg sm:text-xl font-extrabold text-emerald-950">
                {silScore !== null ? silScore.toFixed(4) : "-"}
              </span>
              <span className="text-[11px] font-semibold text-emerald-800">
                Silhouette
              </span>
            </div>
            <div className="text-[11px] text-emerald-900/80">
              {silScore !== null ? describeSilhouetteScore(silScore) : "KMeans"} ·{" "}
              {model?.features?.length || 3} fitur
            </div>
          </div>
        </div>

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
                  onClick={() =>
                    onSelectZoneCluster(isActive ? null : zc.cluster_id)
                  }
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
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Tabel Prioritas per Kecamatan Kabupaten Bogor */}
        <div className="rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs sm:text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <GraduationCap className="h-4 w-4 text-emerald-700" />
                <span>Peringkat Kesiapsiagaan Kecamatan di Kabupaten Bogor ({districtSummary.length} Kecamatan)</span>
              </h3>
              <p className="text-[11px] text-slate-600 mt-0.5">
                Klik salah satu kecamatan untuk menyorot zonanya pada peta di atas.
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

          <div className="overflow-x-auto max-h-[340px] overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-white sticky top-0 z-10 border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-3.5 py-2.5 font-semibold">Kecamatan</th>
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
                        if (!isSelected) onFocusBogorMap();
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
            Sumber Exposure: BIG/Ina-Geoportal · Grid Populasi · Google Open Buildings · OSM &amp; Disdik Jabar 2025
          </div>
        </div>
      </div>
    </section>
  );
}
