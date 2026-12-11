import React from "react";
import {
  Activity,
  Calendar,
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
  startDate,
  endDate,
  onChangeStartDate,
  onChangeEndDate,
  dateError,
  onApplyAndRefresh,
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

  const handleSubmit = (event) => {
    event.preventDefault();
    onApplyAndRefresh();
  };

  return (
    <section aria-label="Kontrol ML dan Ringkasan Klaster" className="space-y-4">
      {/* Baris Kontrol Periode & ML + Transparansi Model */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Kontrol Rentang Tanggal, Jumlah Klaster & Tombol Segarkan Manual */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-6 rounded-xl border border-slate-200 bg-white p-4 shadow-sm flex flex-col justify-between gap-3"
        >
          <div>
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Layers className="h-4 w-4 text-slate-700" />
              <span>Filter Periode Gempa &amp; Pengaturan Klaster</span>
            </h2>
            <p className="text-xs text-slate-600 mt-1">
              Pilih rentang tanggal (WIB) dan jumlah klaster kesiapsiagaan, lalu
              klik <strong>Segarkan Data</strong> secara manual.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            <label className="flex flex-col gap-1 font-medium text-slate-700">
              <span className="inline-flex items-center gap-1">
                <Calendar className="h-3.5 w-3.5 text-slate-500" />
                <span>Tanggal Mulai (WIB)</span>
              </span>
              <input
                type="date"
                value={startDate}
                max={endDate || undefined}
                onChange={(e) => onChangeStartDate(e.target.value)}
                disabled={loading}
                className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-2 text-slate-900 font-medium focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </label>

            <label className="flex flex-col gap-1 font-medium text-slate-700">
              <span className="inline-flex items-center gap-1">
                <Calendar className="h-3.5 w-3.5 text-slate-500" />
                <span>Tanggal Akhir (WIB)</span>
              </span>
              <input
                type="date"
                value={endDate}
                min={startDate || undefined}
                onChange={(e) => onChangeEndDate(e.target.value)}
                disabled={loading}
                className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-2 text-slate-900 font-medium focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </label>
          </div>

          {dateError && (
            <p className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg px-2.5 py-1.5">
              {dateError}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2.5 pt-0.5">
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
              type="submit"
              disabled={loading}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white transition-colors shadow-sm"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
              />
              <span>{loading ? "Memuat..." : "Segarkan Data"}</span>
            </button>
          </div>
        </form>

        {/* Kotak Info Transparan Model ML */}
        <div className="lg:col-span-6 rounded-xl border border-slate-200 bg-white p-4 shadow-sm flex flex-col justify-between">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Cpu className="h-4 w-4 text-indigo-600" />
              <span>Transparansi Model Machine Learning</span>
            </h2>
            <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-800 border border-indigo-200">
              Unsupervised · Gempa &amp; Tsunami
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
              <div className="text-slate-500 font-medium">Algoritma</div>
              <div className="mt-1 font-bold text-slate-900">{algorithmLabel}</div>
              <div className="mt-0.5 text-[11px] text-slate-600">
                {model?.effective_clusters ?? nClusters} klaster dari{" "}
                {model?.total_records ?? totalLocations} kejadian
              </div>
            </div>

            <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
              <div className="text-slate-500 font-medium">Fitur Numerik</div>
              <ul className="mt-1 space-y-0.5 text-slate-900 font-medium">
                {featuresUsed.length > 0 ? (
                  featuresUsed.map((feat) => (
                    <li
                      key={feat}
                      className="truncate"
                      title={formatFeatureLabel(feat)}
                    >
                      • {feat}
                    </li>
                  ))
                ) : (
                  <>
                    <li>• magnitude</li>
                    <li>• kedalaman</li>
                  </>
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

          <p className="mt-3 text-[11px] text-slate-600">
            Urutan klaster disusun berdasarkan skor bahaya geofisika (magnitudo
            tinggi &amp; kedalaman dangkal): Klaster 0 terendah hingga Klaster{" "}
            {Math.max(1, (model?.effective_clusters ?? nClusters) - 1)} tertinggi.
          </p>
        </div>
      </div>

      {/* Kartu Ringkasan Klaster (Klik untuk Filter Peta) */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
            <Filter className="h-3.5 w-3.5 text-slate-500" />
            <span>
              Ringkasan Klaster Kejadian (klik kartu untuk memfilter titik pada peta)
            </span>
          </div>

          {activeClusterFilter !== null && (
            <button
              type="button"
              onClick={() => onSelectClusterFilter(null)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 hover:text-slate-950 bg-white border border-slate-300 rounded-lg px-2.5 py-1 shadow-sm"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Tampilkan Semua ({totalLocations} kejadian)</span>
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
          {/* Kartu Semua Kejadian */}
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
                kejadian gempa
              </span>
            </div>
            <p
              className={`mt-1.5 text-xs ${
                activeClusterFilter === null ? "text-slate-300" : "text-slate-600"
              }`}
            >
              Tampilkan seluruh episenter gempa pada periode terpilih.
            </p>
          </button>

          {/* Kartu Tiap Klaster */}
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
                  <span className="text-xs text-slate-600">kejadian</span>
                </div>

                <p className="mt-1 text-xs font-semibold text-slate-800 leading-snug">
                  {cluster.profile_label}
                </p>

                <p className="mt-1.5 text-[11px] text-slate-600">
                  Rata-rata: <strong>M {cluster.avg_magnitude ?? "-"} SR</strong> ·
                  Kedalaman <strong>{cluster.avg_depth_km ?? "-"} km</strong>
                </p>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
