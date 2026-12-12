import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ShieldAlert } from "lucide-react";
import {
  fetchBogorDeepDive,
  fetchBogorExposure,
  fetchClusters,
} from "./api/clusterApi";
import HeaderCompliance from "./components/HeaderCompliance";
import ClusterOverview from "./components/ClusterOverview";
import IndonesiaClusterMap from "./components/IndonesiaClusterMap";
import LocationDetailPanel from "./components/LocationDetailPanel";
import BogorDeepDiveSection from "./components/BogorDeepDiveSection";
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
  const [bogorData, setBogorData] = useState(null);
  const [bogorLoading, setBogorLoading] = useState(true);
  const [activeClusterFilter, setActiveClusterFilter] = useState(null);
  const [activeBogorZoneCluster, setActiveBogorZoneCluster] = useState(null);
  const [selectedDistrict, setSelectedDistrict] = useState(null);
  const [focusBogorTick, setFocusBogorTick] = useState(0);

  const [selectedLocationId, setSelectedLocationId] = useState(null);
  const [customExposure, setCustomExposure] = useState(null);
  const [exposureLoading, setExposureLoading] = useState(false);

  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadData = useCallback(
    async ({ clustersCount, search, startDate, endDate, signal }) => {
      setLoading(true);
      setBogorLoading(true);
      setError("");

      // Jalankan secara paralel; error MAGMA tidak menghalangi deep-dive Kab. Bogor
      const [clusterRes, bogorRes] = await Promise.allSettled([
        fetchClusters({
          nClusters: clustersCount,
          search,
          startDate,
          endDate,
          signal,
        }),
        fetchBogorDeepDive({
          nClusters: clustersCount,
          search,
          startDate,
          endDate,
          signal,
        }),
      ]);

      if (signal?.aborted) return;

      if (clusterRes.status === "fulfilled") {
        const payload = clusterRes.value;
        setData(payload);
        setSelectedLocationId((prev) => {
          if (prev && payload.records?.some((item) => item.id === prev)) {
            return prev;
          }
          return payload.records?.[0]?.id ?? null;
        });
      } else {
        const err = clusterRes.reason;
        if (err?.name !== "AbortError") {
          setError(
            err?.message || "Terjadi kesalahan saat mengambil data klaster gempa."
          );
        }
      }

      if (bogorRes.status === "fulfilled") {
        setBogorData(bogorRes.value);
      }

      setLoading(false);
      setBogorLoading(false);
    },
    []
  );

  // Muat data saat halaman dibuka, jumlah klaster diubah, atau filter diterapkan (tanpa auto-polling)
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
  const meta = data?.meta || bogorData?.meta;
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

  // Reset override radius setiap kali kejadian gempa yang dipilih berubah
  useEffect(() => {
    setCustomExposure(null);
  }, [selectedLocationId]);

  const selectedLocation = useMemo(() => {
    return (
      visibleRecords.find((item) => item.id === selectedLocationId) ||
      allRecords.find((item) => item.id === selectedLocationId) ||
      visibleRecords[0] ||
      null
    );
  }, [visibleRecords, allRecords, selectedLocationId]);

  const activeExposure = customExposure || selectedLocation?.bogor_exposure || null;

  const handleChangeExposureRadius = useCallback(
    async (radiusKm) => {
      if (!selectedLocation) return;
      setExposureLoading(true);
      try {
        const res = await fetchBogorExposure({
          lat: selectedLocation.latitude,
          lon: selectedLocation.longitude,
          magnitude: selectedLocation.magnitude,
          depthKm: selectedLocation.kedalaman,
          radiusKm,
        });
        setCustomExposure(res);
      } catch {
        // Pertahankan exposure sebelumnya jika gagal
      } finally {
        setExposureLoading(false);
      }
    },
    [selectedLocation]
  );

  const handleChangeClusters = (nextClusters) => {
    setActiveClusterFilter(null);
    setActiveBogorZoneCluster(null);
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

  const handleFocusBogorMap = () => {
    setFocusBogorTick((t) => t + 1);
    window.scrollTo({ top: 260, behavior: "smooth" });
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
              <div>
                <span>{error}</span>
                {bogorData?.available && (
                  <p className="text-xs text-red-800/90 mt-0.5">
                    Analisis spasial deep-dive Kabupaten Bogor (812 zona grid &amp; 41 kecamatan) tetap aktif di bawah.
                  </p>
                )}
              </div>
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

        {/* 2. Ringkasan Klaster Gempa, Filter Wilayah/Tanggal & Kontrol ML */}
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

        {/* 3 & 4. Peta Interaktif (MAGMA + Layer Kab. Bogor) + Panel Detail */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-7 xl:col-span-8">
            <IndonesiaClusterMap
              allRecords={allRecords}
              visibleRecords={visibleRecords}
              clusterSummary={clusterSummary}
              selectedLocation={selectedLocation}
              selectedLocationId={selectedLocation?.id ?? null}
              onSelectLocation={handleSelectLocation}
              activeClusterFilter={activeClusterFilter}
              appliedSearch={appliedFilter.search}
              bogorData={bogorData}
              activeBogorZoneCluster={activeBogorZoneCluster}
              selectedDistrict={selectedDistrict}
              selectedExposure={activeExposure}
              focusBogorTick={focusBogorTick}
            />
          </div>

          <div className="lg:col-span-5 xl:col-span-4">
            <LocationDetailPanel
              location={selectedLocation}
              meta={meta}
              exposure={activeExposure}
              exposureLoading={exposureLoading}
              onChangeExposureRadius={handleChangeExposureRadius}
              mobileOpen={mobileDetailOpen}
              onCloseMobile={() => setMobileDetailOpen(false)}
            />
          </div>
        </section>

        {/* 5. Studi Kasus Deep-Dive Kabupaten Bogor (812 Zona ML + 41 Kecamatan) */}
        <BogorDeepDiveSection
          bogorData={bogorData}
          loading={bogorLoading}
          activeZoneCluster={activeBogorZoneCluster}
          onSelectZoneCluster={setActiveBogorZoneCluster}
          selectedDistrict={selectedDistrict}
          onSelectDistrict={setSelectedDistrict}
          onFocusBogorMap={handleFocusBogorMap}
        />

        {/* 6. Tabel Ringkas Kejadian Gempa Bumi MAGMA */}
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
            Sumber bahaya:{" "}
            <strong className="text-slate-900">
              {meta?.source || "MAGMA Indonesia, PVMBG"}
            </strong>{" "}
            · Exposure Kab. Bogor: BIG, Google Open Buildings, OSM/Disdik Jabar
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
