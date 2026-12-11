import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ShieldAlert } from "lucide-react";
import { fetchClusters } from "./api/clusterApi";
import HeaderCompliance from "./components/HeaderCompliance";
import ClusterOverview from "./components/ClusterOverview";
import IndonesiaClusterMap from "./components/IndonesiaClusterMap";
import LocationDetailPanel from "./components/LocationDetailPanel";
import EarthquakeTable from "./components/EarthquakeTable";
import { formatWibTimestamp } from "./utils/formatters";

const DEFAULT_FILTER = {
  search: "Bogor",
  startDate: "",
  endDate: "",
};

export default function App() {
  const [nClusters, setNClusters] = useState(3);
  const [draftSearch, setDraftSearch] = useState(DEFAULT_FILTER.search);
  const [draftStartDate, setDraftStartDate] = useState(DEFAULT_FILTER.startDate);
  const [draftEndDate, setDraftEndDate] = useState(DEFAULT_FILTER.endDate);
  const [appliedFilter, setAppliedFilter] = useState(DEFAULT_FILTER);
  const [dateError, setDateError] = useState("");

  const [data, setData] = useState(null);
  const [activeClusterFilter, setActiveClusterFilter] = useState(null);
  const [selectedLocationId, setSelectedLocationId] = useState(null);
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadData = useCallback(
    async ({ clustersCount, search, startDate, endDate, signal }) => {
      setLoading(true);
      setError("");
      try {
        const payload = await fetchClusters({
          nClusters: clustersCount,
          search,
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

  // Muat data hanya saat halaman dibuka, jumlah klaster diubah, atau filter diterapkan (tanpa auto-polling)
  useEffect(() => {
    const controller = new AbortController();
    loadData({
      clustersCount: nClusters,
      search: appliedFilter.search,
      startDate: appliedFilter.startDate,
      endDate: appliedFilter.endDate,
      signal: controller.signal,
    });
    return () => controller.abort();
  }, [nClusters, appliedFilter, loadData]);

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
    if (draftStartDate && draftEndDate && draftStartDate > draftEndDate) {
      setDateError("Tanggal mulai tidak boleh melebihi tanggal akhir.");
      return;
    }
    setDateError("");
    setActiveClusterFilter(null);

    const nextSearch = draftSearch.trim();
    const sameFilter =
      nextSearch === appliedFilter.search &&
      draftStartDate === appliedFilter.startDate &&
      draftEndDate === appliedFilter.endDate;

    if (!sameFilter) {
      setAppliedFilter({
        search: nextSearch,
        startDate: draftStartDate,
        endDate: draftEndDate,
      });
    } else {
      loadData({
        clustersCount: nClusters,
        search: nextSearch,
        startDate: draftStartDate,
        endDate: draftEndDate,
      });
    }
  };

  const handleQuickPreset = ({ search, startDate, endDate }) => {
    const cleanSearch = (search || "").trim();
    setDateError("");
    setDraftSearch(cleanSearch);
    setDraftStartDate(startDate || "");
    setDraftEndDate(endDate || "");
    setActiveClusterFilter(null);
    setMobileDetailOpen(false);
    setAppliedFilter({
      search: cleanSearch,
      startDate: startDate || "",
      endDate: endDate || "",
    });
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

        {/* 2. Ringkasan Klaster, Filter Wilayah/Tanggal & Kontrol ML */}
        <ClusterOverview
          nClusters={nClusters}
          onChangeClusters={handleChangeClusters}
          search={draftSearch}
          onChangeSearch={setDraftSearch}
          appliedSearch={appliedFilter.search}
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
          onQuickPreset={handleQuickPreset}
          loading={loading}
          model={model}
          clusterSummary={clusterSummary}
          activeClusterFilter={activeClusterFilter}
          onSelectClusterFilter={setActiveClusterFilter}
          totalLocations={allRecords.length}
        />

        {/* 3 & 4. Peta Interaktif + Panel Detail (Sidebar Desktop / Modal Mobile) */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-7 xl:col-span-8">
            <IndonesiaClusterMap
              allRecords={allRecords}
              visibleRecords={visibleRecords}
              clusterSummary={clusterSummary}
              selectedLocationId={selectedLocation?.id ?? null}
              onSelectLocation={handleSelectLocation}
              activeClusterFilter={activeClusterFilter}
              appliedSearch={appliedFilter.search}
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
