import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ShieldAlert } from "lucide-react";
import { fetchClusters } from "./api/clusterApi";
import HeaderCompliance from "./components/HeaderCompliance";
import ClusterOverview from "./components/ClusterOverview";
import IndonesiaClusterMap from "./components/IndonesiaClusterMap";
import LocationDetailPanel from "./components/LocationDetailPanel";
import EarthquakeTable from "./components/EarthquakeTable";
import {
  formatWibTimestamp,
  getDefaultDateRangeWib,
} from "./utils/formatters";

export default function App() {
  const initialRange = useMemo(() => getDefaultDateRangeWib(60), []);

  const [nClusters, setNClusters] = useState(3);
  const [draftStartDate, setDraftStartDate] = useState(initialRange.startDate);
  const [draftEndDate, setDraftEndDate] = useState(initialRange.endDate);
  const [appliedRange, setAppliedRange] = useState(initialRange);
  const [dateError, setDateError] = useState("");

  const [data, setData] = useState(null);
  const [activeClusterFilter, setActiveClusterFilter] = useState(null);
  const [selectedLocationId, setSelectedLocationId] = useState(null);
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadData = useCallback(
    async ({ clustersCount, startDate, endDate, signal }) => {
      setLoading(true);
      setError("");
      try {
        const payload = await fetchClusters({
          nClusters: clustersCount,
          startDate,
          endDate,
          signal,
        });
        setData(payload);
        setSelectedLocationId((prev) => {
          if (prev && payload.records?.some((item) => item.id === prev)) {
            return prev;
          }
          return payload.records?.[0]?.id ?? null;
        });
      } catch (err) {
        if (err.name === "AbortError") return;
        setError(
          err.message || "Terjadi kesalahan saat mengambil data klaster gempa."
        );
      } finally {
        setLoading(false);
      }
    },
    []
  );

  // Muat data hanya saat halaman dibuka, jumlah klaster diubah, atau rentang tanggal diterapkan (tanpa auto-polling)
  useEffect(() => {
    const controller = new AbortController();
    loadData({
      clustersCount: nClusters,
      startDate: appliedRange.startDate,
      endDate: appliedRange.endDate,
      signal: controller.signal,
    });
    return () => controller.abort();
  }, [nClusters, appliedRange, loadData]);

  const allRecords = data?.records ?? [];
  const clusterSummary = data?.cluster_summary ?? data?.cluster_profiles ?? [];
  const meta = data?.meta;
  const model = data?.model;

  const visibleRecords = useMemo(() => {
    if (activeClusterFilter === null) return allRecords;
    return allRecords.filter(
      (item) => item.preparedness_analysis?.cluster_id === activeClusterFilter
    );
  }, [allRecords, activeClusterFilter]);

  useEffect(() => {
    if (visibleRecords.length === 0) return;
    const stillVisible = visibleRecords.some(
      (item) => item.id === selectedLocationId
    );
    if (!stillVisible) {
      setSelectedLocationId(visibleRecords[0].id);
    }
  }, [visibleRecords, selectedLocationId]);

  const selectedLocation = useMemo(() => {
    return (
      visibleRecords.find((item) => item.id === selectedLocationId) ||
      allRecords.find((item) => item.id === selectedLocationId) ||
      visibleRecords[0] ||
      null
    );
  }, [visibleRecords, allRecords, selectedLocationId]);

  const handleChangeClusters = (nextClusters) => {
    setActiveClusterFilter(null);
    setMobileDetailOpen(false);
    setNClusters(nextClusters);
  };

  const handleApplyAndRefresh = () => {
    if (!draftStartDate || !draftEndDate) {
      setDateError("Tanggal mulai dan tanggal akhir wajib diisi.");
      return;
    }
    if (draftStartDate > draftEndDate) {
      setDateError("Tanggal mulai tidak boleh melebihi tanggal akhir.");
      return;
    }
    setDateError("");
    setActiveClusterFilter(null);

    if (
      draftStartDate !== appliedRange.startDate ||
      draftEndDate !== appliedRange.endDate
    ) {
      setAppliedRange({
        startDate: draftStartDate,
        endDate: draftEndDate,
      });
    } else {
      loadData({
        clustersCount: nClusters,
        startDate: draftStartDate,
        endDate: draftEndDate,
      });
    }
  };

  const handleSelectLocation = (eq) => {
    setSelectedLocationId(eq.id);
    setMobileDetailOpen(true);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* 1. Header & Banner Kepatuhan (selalu terlihat) */}
      <HeaderCompliance meta={meta} />

      {/* Konten Utama */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-5 space-y-5">
        {error && (
          <div
            role="alert"
            className="rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-900 flex flex-wrap items-center justify-between gap-3"
          >
            <div className="flex items-center gap-2.5">
              <ShieldAlert className="h-5 w-5 text-red-600 shrink-0" />
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={handleApplyAndRefresh}
              className="px-3 py-1.5 rounded-lg bg-red-700 hover:bg-red-800 text-xs font-semibold text-white"
            >
              Coba Lagi
            </button>
          </div>
        )}

        {/* 2. Ringkasan Klaster, Filter Tanggal & Kontrol ML */}
        <ClusterOverview
          nClusters={nClusters}
          onChangeClusters={handleChangeClusters}
          startDate={draftStartDate}
          endDate={draftEndDate}
          onChangeStartDate={(val) => {
            setDraftStartDate(val);
            setDateError("");
          }}
          onChangeEndDate={(val) => {
            setDraftEndDate(val);
            setDateError("");
          }}
          dateError={dateError}
          onApplyAndRefresh={handleApplyAndRefresh}
          loading={loading}
          model={model}
          clusterSummary={clusterSummary}
          activeClusterFilter={activeClusterFilter}
          onSelectClusterFilter={setActiveClusterFilter}
          totalLocations={allRecords.length}
        />

        {/* 3 & 4. Peta Interaktif Indonesia + Panel Detail (Sidebar Desktop / Modal Mobile) */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-7 xl:col-span-8">
            <IndonesiaClusterMap
              allRecords={allRecords}
              visibleRecords={visibleRecords}
              clusterSummary={clusterSummary}
              selectedLocationId={selectedLocation?.id ?? null}
              onSelectLocation={handleSelectLocation}
              activeClusterFilter={activeClusterFilter}
            />
          </div>

          <div className="lg:col-span-5 xl:col-span-4">
            <LocationDetailPanel
              location={selectedLocation}
              meta={meta}
              mobileOpen={mobileDetailOpen}
              onCloseMobile={() => setMobileDetailOpen(false)}
            />
          </div>
        </section>

        {/* Tabel Ringkas Kejadian Gempa Bumi */}
        <EarthquakeTable
          records={visibleRecords}
          selectedLocationId={selectedLocation?.id ?? null}
          onSelectLocation={handleSelectLocation}
          activeClusterFilter={activeClusterFilter}
        />
      </main>

      {/* Footer Atribusi */}
      <footer className="border-t border-slate-200 bg-white mt-auto">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-slate-600">
          <div>
            Sumber data:{" "}
            <strong className="text-slate-900">
              {meta?.source || "MAGMA Indonesia, PVMBG"}
            </strong>{" "}
            · Peta dasar: OpenStreetMap (Leaflet)
          </div>
          <div>
            Pembaruan terakhir:{" "}
            <strong className="text-slate-900">
              {formatWibTimestamp(meta?.last_updated)}
            </strong>
          </div>
        </div>
      </footer>
    </div>
  );
}
