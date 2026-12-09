import React from "react";
import {
  Activity,
  Cpu,
  Filter,
  Layers,
  RefreshCw,
  RotateCcw,
} from "lucide-react";
import {
  describeSilhouetteScore,
  formatFeatureLabel,
} from "../utils/formatters";

export default function ClusterOverview({
  nClusters,
  onChangeClusters,
  onRefresh,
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

  return (
    <section aria-label="Kontrol ML dan Ringkasan Klaster" className="space-y-4">
      {/* Baris Kontrol ML + Transparansi Model */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Kontrol Klaster & Tombol Segarkan Manual */}
        <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-4 shadow-sm flex flex-col justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Layers className="h-4 w-4 text-slate-700" />
              <span>Pengaturan Analisis Klaster</span>
            </h2>
            <p className="text-xs text-slate-600 mt-1">
              Pilih jumlah kelompok kesiapsiagaan lalu segarkan data secara manual
              kapan saja dibutuhkan.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-300 rounded-lg px-3 py-2">
              <span>Jumlah Klaster:</span>
              <select
                aria-label="Pilih jumlah klaster"
                value={nClusters}
                onChange={(e) => onChangeClusters(Number(e.target.value))}
                disabled={loading}
                className="bg-white text-slate-900 font-semibold rounded border border-slate-300 px-2 py-0.5 focus:outline-none focus:ring-2 focus:ring-slate-900"
              >
                <option value={2}>2 Klaster</option>
                <option value={3}>3 Klaster</option>
              </select>
            </label>

            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white transition-colors shadow-sm"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
              />
              <span>{loading ? "Memuat..." : "Segarkan Data"}</span>
            </button>
          </div>
        </div>

        {/* Kotak Info Transparan Model ML */}
        <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Cpu className="h-4 w-4 text-indigo-600" />
              <span>Transparansi Model Machine Learning</span>
            </h2>
            <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-800 border border-indigo-200">
              Unsupervised Learning · Edukasi Kesiapsiagaan
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
              <div className="text-slate-500 font-medium">Algoritma</div>
              <div className="mt-1 font-bold text-slate-900">{algorithmLabel}</div>
              <div className="mt-0.5 text-[11px] text-slate-600">
                {model?.effective_clusters ?? nClusters} klaster dari{" "}
                {model?.total_records ?? totalLocations} lokasi
              </div>
            </div>

            <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
              <div className="text-slate-500 font-medium">Fitur Numerik</div>
              <ul className="mt-1 space-y-0.5 text-slate-900 font-medium">
                {featuresUsed.length > 0 ? (
                  featuresUsed.map((feat) => (
                    <li key={feat} className="truncate" title={formatFeatureLabel(feat)}>
                      • {feat}
                    </li>
                  ))
                ) : (
                  <li>• event_count_30d</li>
                )}
              </ul>
            </div>

            <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
              <div className="flex items-center justify-between text-slate-500 font-medium">
                <span>Silhouette Score</span>
                <Activity className="h-3.5 w-3.5 text-emerald-600" />
              </div>
              <div className="mt-1 text-lg font-extrabold text-slate-900">
                {silhouetteVal !== null ? silhouetteVal.toFixed(4) : "—"}
              </div>
              <div className="text-[11px] text-slate-600">
                {describeSilhouetteScore(silhouetteVal)}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Kartu Ringkasan Klaster (Klik untuk Filter Peta) */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
            <Filter className="h-3.5 w-3.5 text-slate-500" />
            <span>
              Ringkasan Klaster (klik kartu untuk memfilter lokasi pada peta)
            </span>
          </div>

          {activeClusterFilter !== null && (
            <button
              type="button"
              onClick={() => onSelectClusterFilter(null)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 hover:text-slate-950 bg-white border border-slate-300 rounded-lg px-2.5 py-1 shadow-sm"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Tampilkan Semua ({totalLocations} lokasi)</span>
            </button>
          )}
        </div>

        <div
          className={`grid grid-cols-1 gap-3 ${
            clusterSummary.length === 2
              ? "sm:grid-cols-3"
              : "sm:grid-cols-2 lg:grid-cols-4"
          }`}
        >
          {/* Kartu Semua Lokasi */}
          <button
            type="button"
            onClick={() => onSelectClusterFilter(null)}
            aria-pressed={activeClusterFilter === null}
            className={`text-left rounded-xl border p-4 transition-all ${
              activeClusterFilter === null
                ? "bg-slate-900 text-white border-slate-900 ring-2 ring-slate-900/20 shadow-md"
                : "bg-white text-slate-900 border-slate-200 hover:border-slate-400 shadow-sm"
            }`}
          >
            <div className="flex items-center justify-between">
              <span
                className={`text-xs font-bold uppercase tracking-wide ${
                  activeClusterFilter === null ? "text-slate-200" : "text-slate-600"
                }`}
              >
                Semua Klaster
              </span>
              <span
                className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                  activeClusterFilter === null
                    ? "bg-white/15 text-white"
                    : "bg-slate-100 text-slate-700"
                }`}
              >
                {activeClusterFilter === null ? "Aktif" : "Filter"}
              </span>
            </div>
            <div className="mt-2 flex items-baseline gap-1.5">
              <span className="text-2xl font-extrabold">{totalLocations}</span>
              <span
                className={`text-xs ${
                  activeClusterFilter === null ? "text-slate-300" : "text-slate-600"
                }`}
              >
                lokasi terpantau
              </span>
            </div>
            <p
              className={`mt-1.5 text-xs ${
                activeClusterFilter === null ? "text-slate-300" : "text-slate-600"
              }`}
            >
              Tampilkan seluruh gunung api di peta Indonesia.
            </p>
          </button>

          {/* Kartu Tiap Klaster */}
          {clusterSummary.map((cluster) => {
            const isActive = activeClusterFilter === cluster.cluster_id;
            const count = cluster.volcano_count ?? cluster.count ?? 0;

            return (
              <button
                key={cluster.cluster_id}
                type="button"
                onClick={() =>
                  onSelectClusterFilter(isActive ? null : cluster.cluster_id)
                }
                aria-pressed={isActive}
                className={`text-left rounded-xl border p-4 transition-all bg-white shadow-sm ${
                  isActive
                    ? "border-slate-900 ring-2 shadow-md"
                    : "border-slate-200 hover:border-slate-400"
                }`}
                style={
                  isActive
                    ? {
                        borderColor: cluster.color,
                        boxShadow: `0 0 0 2px ${cluster.color}33`,
                      }
                    : undefined
                }
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-0.5 rounded-full"
                    style={{
                      backgroundColor: `${cluster.color}18`,
                      color: cluster.color,
                      border: `1px solid ${cluster.color}55`,
                    }}
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: cluster.color }}
                    />
                    {cluster.profile_code}
                  </span>

                  <span
                    className={`text-[11px] font-semibold ${
                      isActive ? "text-slate-900" : "text-slate-500"
                    }`}
                  >
                    {isActive ? "Sedang Difilter" : "Klik filter"}
                  </span>
                </div>

                <div className="mt-2 flex items-baseline gap-1.5">
                  <span className="text-2xl font-extrabold text-slate-900">
                    {count}
                  </span>
                  <span className="text-xs text-slate-600">lokasi</span>
                </div>

                <p className="mt-1 text-xs font-semibold text-slate-800 leading-snug">
                  {cluster.profile_label}
                </p>

                <p className="mt-1.5 text-[11px] text-slate-600">
                  Rata-rata: {cluster.avg_event_count_30d} kejadian/30h ·{" "}
                  {cluster.avg_max_column_height_m} m
                </p>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
