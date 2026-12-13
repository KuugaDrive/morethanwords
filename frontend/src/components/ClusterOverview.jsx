import React from "react";
import {
  Activity,
  Calendar,
  Cpu,
  Filter,
  Layers,
  MapPin,
  RefreshCw,
  RotateCcw,
  Search,
} from "lucide-react";
import {
  describeSilhouetteScore,
  formatFeatureLabel,
  getDefaultDateRangeWib,
} from "../utils/formatters";

export default function ClusterOverview({
  nClusters,
  onChangeClusters,
  algorithm,
  onChangeAlgorithm,
  search,
  onChangeSearch,
  appliedSearch,
  startDate,
  endDate,
  onChangeStartDate,
  onChangeEndDate,
  dateError,
  onApplyAndRefresh,
  onQuickPreset,
  loading,
  model,
  clusterSummary,
  activeClusterFilter,
  onSelectClusterFilter,
  totalLocations,
}) {
  const featuresUsed = model?.features_used ?? model?.features ?? [];
  const algorithmLabel = model?.algorithm
    ? model?.scaler
      ? `${model.algorithm} (${model.scaler})`
      : model.algorithm
    : "KMeans (StandardScaler)";

  const silhouetteVal =
    model?.silhouette_score !== null && model?.silhouette_score !== undefined
      ? Number(model.silhouette_score)
      : null;

  const dbiVal =
    model?.davies_bouldin_index !== null &&
    model?.davies_bouldin_index !== undefined
      ? Number(model.davies_bouldin_index)
      : null;

  const modelComparison =
    model?.model_comparison ?? model?.comparison ?? [];

  const isAllTime = !startDate && !endDate;

  const handleSubmit = (event) => {
    event.preventDefault();
    onApplyAndRefresh();
  };

  const handleSetLast60Days = () => {
    const range = getDefaultDateRangeWib(60);
    onChangeStartDate(range.startDate);
    onChangeEndDate(range.endDate);
  };

  const handleSetAllTime = () => {
    onChangeStartDate("");
    onChangeEndDate("");
  };

  return (
    <section aria-label="Kontrol ML dan Ringkasan Klaster" className="space-y-4">
      {/* Baris Kontrol Wilayah/Periode/ML + Transparansi Model */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Panel 1: Bar Kontrol Sejajar Rapi */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-6 rounded-xl border border-zinc-200/90 bg-white p-4 shadow-[0_1px_2px_rgba(9,9,11,0.05)] flex flex-col justify-between gap-3.5"
        >
          <div className="space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold tracking-tight text-zinc-950 flex items-center gap-2">
                <Layers className="h-4 w-4 text-zinc-700" />
                <span>Filter Arsip Kajian Gempa MAGMA</span>
              </h3>
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded bg-zinc-100 text-zinc-800 border border-zinc-200">
                <MapPin className="h-3 w-3 text-zinc-600" />
                <span>{appliedSearch || "Seluruh Indonesia"}</span>
              </span>
            </div>
            <p className="text-[11px] text-zinc-500 leading-relaxed">
              Kosongkan rentang tanggal untuk menarik <strong>semua waktu</strong>, lalu klik{" "}
              <strong className="text-zinc-800">Segarkan Data</strong> secara manual (tanpa auto-polling).
            </p>
          </div>

          {/* Input Pencarian Wilayah + Preset Cepat */}
          <div className="space-y-2 text-xs">
            <label className="flex flex-col gap-1 font-medium text-zinc-700">
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-600">
                <Search className="h-3 w-3 text-zinc-500" />
                <span>Wilayah / Kabupaten</span>
              </span>
              <input
                type="text"
                value={search}
                onChange={(e) => onChangeSearch(e.target.value)}
                placeholder="Contoh: Bogor, Sukabumi, Bandung (kosong = seluruh Indonesia)"
                disabled={loading}
                className="h-9 rounded-md border border-zinc-300 bg-zinc-50/70 px-3 text-xs text-zinc-950 font-medium placeholder:font-normal placeholder:text-zinc-400 focus:bg-white focus:border-zinc-900 focus:outline-none focus:ring-1 focus:ring-zinc-900 transition-colors"
              />
            </label>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-medium text-zinc-500">Preset:</span>
              <button
                type="button"
                disabled={loading}
                onClick={() =>
                  onQuickPreset({ search: "Bogor", startDate: "", endDate: "" })
                }
                className="text-[11px] font-semibold px-2 py-0.5 rounded border border-zinc-300 bg-white hover:bg-zinc-100 text-zinc-800 transition-colors"
              >
                Kab. Bogor (Semua Waktu)
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={() => {
                  const r = getDefaultDateRangeWib(60);
                  onQuickPreset({
                    search: "",
                    startDate: r.startDate,
                    endDate: r.endDate,
                  });
                }}
                className="text-[11px] font-semibold px-2 py-0.5 rounded border border-zinc-300 bg-white hover:bg-zinc-100 text-zinc-800 transition-colors"
              >
                Seluruh Indonesia (60 Hari)
              </button>
            </div>
          </div>

          {/* Rentang Tanggal Sejajar */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-semibold text-zinc-600">
                Rentang Tanggal Opsional (WIB)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleSetAllTime}
                  className={`font-semibold underline-offset-2 hover:underline ${
                    isAllTime ? "text-emerald-700" : "text-zinc-500"
                  }`}
                >
                  Semua Waktu
                </button>
                <span className="text-zinc-300">|</span>
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleSetLast60Days}
                  className="font-semibold text-zinc-600 hover:text-zinc-950 underline-offset-2 hover:underline"
                >
                  60 Hari Terakhir
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              <label className="flex flex-col gap-1">
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-600">
                  <Calendar className="h-3 w-3 text-zinc-400" />
                  <span>Mulai</span>
                </span>
                <input
                  type="date"
                  value={startDate}
                  max={endDate || undefined}
                  onChange={(e) => onChangeStartDate(e.target.value)}
                  disabled={loading}
                  className="h-9 rounded-md border border-zinc-300 bg-zinc-50/70 px-2.5 text-xs text-zinc-950 font-medium tabular-nums focus:bg-white focus:border-zinc-900 focus:outline-none focus:ring-1 focus:ring-zinc-900"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-600">
                  <Calendar className="h-3 w-3 text-zinc-400" />
                  <span>Akhir</span>
                </span>
                <input
                  type="date"
                  value={endDate}
                  min={startDate || undefined}
                  onChange={(e) => onChangeEndDate(e.target.value)}
                  disabled={loading}
                  className="h-9 rounded-md border border-zinc-300 bg-zinc-50/70 px-2.5 text-xs text-zinc-950 font-medium tabular-nums focus:bg-white focus:border-zinc-900 focus:outline-none focus:ring-1 focus:ring-zinc-900"
                />
              </label>
            </div>
          </div>

          {dateError && (
            <p className="text-xs font-medium text-red-800 bg-red-50 border border-red-200 rounded-md px-2.5 py-1.5">
              {dateError}
            </p>
          )}

          {/* Baris Aksi Sejajar: Jumlah Klaster, Algoritma (opsional) & Tombol Segarkan */}
          <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-zinc-100">
            <label className="inline-flex items-center gap-2 h-9 text-xs font-medium text-zinc-700 bg-zinc-50 border border-zinc-300 rounded-md px-2.5">
              <span className="text-zinc-500">Klaster:</span>
              <select
                aria-label="Pilih jumlah klaster"
                value={nClusters}
                onChange={(e) => onChangeClusters(Number(e.target.value))}
                disabled={loading}
                className="bg-transparent text-zinc-950 font-semibold focus:outline-none cursor-pointer"
              >
                <option value={2}>2 Klaster</option>
                <option value={3}>3 Klaster</option>
              </select>
            </label>

            {typeof onChangeAlgorithm === "function" && (
              <label className="inline-flex items-center gap-2 h-9 text-xs font-medium text-zinc-700 bg-zinc-50 border border-zinc-300 rounded-md px-2.5">
                <span className="text-zinc-500">Model:</span>
                <select
                  aria-label="Pilih algoritma ML"
                  value={algorithm || "kmeans"}
                  onChange={(e) => onChangeAlgorithm(e.target.value)}
                  disabled={loading}
                  className="bg-transparent text-zinc-950 font-semibold focus:outline-none cursor-pointer"
                >
                  <option value="kmeans">K-Means</option>
                  <option value="gmm">GMM</option>
                  <option value="agglomerative">Agglomerative</option>
                </select>
              </label>
            )}

            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center justify-center gap-2 h-9 px-4 rounded-md text-xs font-semibold bg-zinc-950 hover:bg-zinc-800 disabled:opacity-60 text-white transition-colors ml-auto"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
              />
              <span>{loading ? "Memuat..." : "Segarkan Data"}</span>
            </button>
          </div>
        </form>

        {/* Panel 2: Transparansi & Evaluasi Model ML */}
        <div className="lg:col-span-6 rounded-xl border border-zinc-200/90 bg-white p-4 shadow-[0_1px_2px_rgba(9,9,11,0.05)] flex flex-col justify-between gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold tracking-tight text-zinc-950 flex items-center gap-2">
              <Cpu className="h-4 w-4 text-zinc-700" />
              <span>Transparansi Model Machine Learning</span>
            </h3>
            <span className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded bg-zinc-100 text-zinc-700 border border-zinc-200">
              Unsupervised · Gempa Bumi
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs tabular-nums">
            <div className="rounded-lg bg-zinc-50 border border-zinc-200 p-2.5">
              <div className="text-[11px] text-zinc-500 font-medium">Algoritma</div>
              <div className="mt-1 font-bold text-zinc-950 leading-snug">
                {algorithmLabel}
              </div>
              <div className="mt-0.5 text-[10px] text-zinc-500">
                {model?.effective_clusters ?? 0} klaster /{" "}
                {model?.total_records ?? totalLocations} data
              </div>
            </div>

            <div className="rounded-lg bg-zinc-50 border border-zinc-200 p-2.5">
              <div className="text-[11px] text-zinc-500 font-medium">Fitur Numerik</div>
              <ul className="mt-1 space-y-0.5 text-zinc-900 font-semibold text-[11px]">
                {featuresUsed.length > 0 ? (
                  featuresUsed.map((feat) => (
                    <li
                      key={feat}
                      className="truncate font-mono"
                      title={formatFeatureLabel(feat)}
                    >
                      • {feat}
                    </li>
                  ))
                ) : (
                  <>
                    <li className="font-mono">• magnitude</li>
                    <li className="font-mono">• kedalaman</li>
                  </>
                )}
              </ul>
            </div>

            <div className="rounded-lg bg-zinc-50 border border-zinc-200 p-2.5">
              <div className="flex items-center justify-between text-[11px] text-zinc-500 font-medium">
                <span>Silhouette</span>
                <Activity className="h-3 w-3 text-emerald-600" />
              </div>
              <div className="mt-1 text-base font-bold tracking-tight text-zinc-950">
                {silhouetteVal !== null ? silhouetteVal.toFixed(4) : "—"}
              </div>
              <div className="text-[10px] text-zinc-500">
                {describeSilhouetteScore(silhouetteVal)}
              </div>
            </div>

            <div className="rounded-lg bg-zinc-50 border border-zinc-200 p-2.5">
              <div className="text-[11px] text-zinc-500 font-medium">
                Davies-Bouldin
              </div>
              <div className="mt-1 text-base font-bold tracking-tight text-zinc-950">
                {dbiVal !== null ? dbiVal.toFixed(4) : "—"}
              </div>
              <div className="text-[10px] text-zinc-500">
                {dbiVal !== null ? "Lebih rendah lebih baik" : "Min. 3 kejadian"}
              </div>
            </div>
          </div>

          {/* Tabel Perbandingan Model ML (tampil otomatis jika backend menyediakan komparasi) */}
          {Array.isArray(modelComparison) && modelComparison.length > 0 && (
            <div className="rounded-lg border border-zinc-200 overflow-hidden">
              <table className="w-full text-left text-[11px] border-collapse tabular-nums">
                <thead className="bg-zinc-50 border-b border-zinc-200 text-zinc-500 uppercase tracking-wider text-[10px]">
                  <tr>
                    <th className="px-2.5 py-1.5 font-semibold">Model</th>
                    <th className="px-2.5 py-1.5 font-semibold text-right">
                      Silhouette ↑
                    </th>
                    <th className="px-2.5 py-1.5 font-semibold text-right">
                      Davies-Bouldin ↓
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {modelComparison.map((row, idx) => (
                    <tr
                      key={row.algorithm || idx}
                      className={row.is_selected ? "bg-zinc-50 font-semibold" : "bg-white"}
                    >
                      <td className="px-2.5 py-1.5 text-zinc-900">
                        {row.algorithm || row.name}
                      </td>
                      <td className="px-2.5 py-1.5 text-right font-mono text-zinc-900">
                        {row.silhouette_score !== null &&
                        row.silhouette_score !== undefined
                          ? Number(row.silhouette_score).toFixed(4)
                          : "—"}
                      </td>
                      <td className="px-2.5 py-1.5 text-right font-mono text-zinc-700">
                        {row.davies_bouldin_index !== null &&
                        row.davies_bouldin_index !== undefined
                          ? Number(row.davies_bouldin_index).toFixed(4)
                          : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <p className="text-[11px] text-zinc-500 leading-relaxed">
            Peringkat klaster diurutkan berdasarkan skor bahaya geofisika
            (magnitudo tinggi &amp; kedalaman dangkal): PROFIL-A terendah hingga
            PROFIL-C tertinggi. Jika data &lt; 3 kejadian, metrik evaluasi
            internal tidak dihitung.
          </p>
        </div>
      </div>

      {/* Kartu Ringkasan Klaster (Klik untuk Filter Peta/Tabel) */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-zinc-700">
            <Filter className="h-3.5 w-3.5 text-zinc-500" />
            <span>
              Ringkasan Klaster Kejadian Gempa (klik kartu untuk menyaring daftar)
            </span>
          </div>

          {activeClusterFilter !== null && (
            <button
              type="button"
              onClick={() => onSelectClusterFilter(null)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-700 hover:text-zinc-950 bg-white border border-zinc-300 rounded-md px-2.5 py-1 transition-colors tabular-nums"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Tampilkan Semua ({totalLocations})</span>
            </button>
          )}
        </div>

        <div
          className={`grid grid-cols-1 gap-3 ${
            clusterSummary.length <= 1
              ? "sm:grid-cols-2"
              : clusterSummary.length === 2
              ? "sm:grid-cols-3"
              : "sm:grid-cols-2 lg:grid-cols-4"
          }`}
        >
          {/* Kartu Semua Kejadian */}
          <button
            type="button"
            onClick={() => onSelectClusterFilter(null)}
            aria-pressed={activeClusterFilter === null}
            className={`text-left rounded-xl border p-3.5 transition-all tabular-nums ${
              activeClusterFilter === null
                ? "bg-zinc-950 text-white border-zinc-950 shadow-sm"
                : "bg-white text-zinc-900 border-zinc-200 hover:border-zinc-400"
            }`}
          >
            <div className="flex items-center justify-between">
              <span
                className={`text-[11px] font-bold uppercase tracking-wider ${
                  activeClusterFilter === null ? "text-zinc-300" : "text-zinc-500"
                }`}
              >
                Semua Klaster
              </span>
              <span
                className={`text-[10px] font-semibold px-2 py-0.5 rounded ${
                  activeClusterFilter === null
                    ? "bg-white/15 text-white"
                    : "bg-zinc-100 text-zinc-700"
                }`}
              >
                {activeClusterFilter === null ? "Aktif" : "Filter"}
              </span>
            </div>
            <div className="mt-2 flex items-baseline gap-1.5">
              <span className="text-2xl font-bold tracking-tight">
                {totalLocations}
              </span>
              <span
                className={`text-xs ${
                  activeClusterFilter === null ? "text-zinc-300" : "text-zinc-500"
                }`}
              >
                kejadian
              </span>
            </div>
            <p
              className={`mt-1.5 text-[11px] ${
                activeClusterFilter === null ? "text-zinc-400" : "text-zinc-600"
              }`}
            >
              Wilayah:{" "}
              <strong className={activeClusterFilter === null ? "text-zinc-100" : "text-zinc-900"}>
                {appliedSearch || "Seluruh Indonesia"}
              </strong>
            </p>
          </button>

          {/* Kartu Tiap Klaster dengan Aksen Semantik Atas */}
          {clusterSummary.map((cluster) => {
            const isActive = activeClusterFilter === cluster.cluster_id;
            const count = cluster.event_count ?? cluster.count ?? 0;

            return (
              <button
                key={cluster.cluster_id}
                type="button"
                onClick={() =>
                  onSelectClusterFilter(isActive ? null : cluster.cluster_id)
                }
                aria-pressed={isActive}
                className={`text-left rounded-xl border border-t-[3px] p-3.5 transition-all bg-white tabular-nums ${
                  isActive
                    ? "ring-2 shadow-sm"
                    : "border-zinc-200 hover:border-zinc-300"
                }`}
                style={{
                  borderTopColor: cluster.color,
                  ...(isActive
                    ? {
                        borderColor: cluster.color,
                        boxShadow: `0 0 0 2px ${cluster.color}26`,
                      }
                    : {}),
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="inline-flex items-center gap-1.5 text-[11px] font-bold px-2 py-0.5 rounded"
                    style={{
                      backgroundColor: `${cluster.color}16`,
                      color: cluster.color,
                      border: `1px solid ${cluster.color}44`,
                    }}
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: cluster.color }}
                    />
                    {cluster.profile_code}
                  </span>

                  <span
                    className={`text-[10px] font-semibold ${
                      isActive ? "text-zinc-900" : "text-zinc-400"
                    }`}
                  >
                    {isActive ? "Difilter" : "Klik filter"}
                  </span>
                </div>

                <div className="mt-2 flex items-baseline gap-1.5">
                  <span className="text-2xl font-bold tracking-tight text-zinc-950">
                    {count}
                  </span>
                  <span className="text-xs text-zinc-500">kejadian</span>
                </div>

                <p className="mt-1 text-xs font-semibold text-zinc-800 leading-snug line-clamp-2">
                  {cluster.profile_label}
                </p>

                <p className="mt-1.5 pt-1.5 border-t border-zinc-100 text-[11px] text-zinc-600">
                  Rata² <strong className="text-zinc-900">M {cluster.avg_magnitude ?? "-"} SR</strong> ·{" "}
                  <strong className="text-zinc-900">{cluster.avg_depth_km ?? "-"} km</strong>
                </p>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
