import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Crosshair, Radar, ShieldAlert } from "lucide-react";
import {
  fetchBogorDeepDive,
  fetchBogorExposure,
  fetchClusters,
  fetchGeohazardLocation,
  fetchGroundMovementDetail,
  fetchGroundMovements,
  fetchVolcanoVars,
} from "./api/clusterApi";
import HeaderCompliance from "./components/HeaderCompliance";
import ClusterOverview from "./components/ClusterOverview";
import IndonesiaClusterMap from "./components/IndonesiaClusterMap";
import LocationDetailPanel from "./components/LocationDetailPanel";
import MultiHazardInspector, {
  BOGOR_SPOTLIGHT_POINTS,
} from "./components/MultiHazardInspector";
import MultiHazardSimulator, {
  VOLCANO_SCENARIOS,
} from "./components/MultiHazardSimulator";
import BogorDeepDiveSection from "./components/BogorDeepDiveSection";
import MultiHazardCatalogSection from "./components/MultiHazardCatalogSection";
import EarthquakeTable from "./components/EarthquakeTable";
import { formatWibTimestamp } from "./utils/formatters";

// Default tab Gempa Bumi: Seluruh Indonesia ("") agar 3 klaster ML + Silhouette/DBI langsung terisi,
// sementara peta utama & analisis wilayah tetap fokus Kabupaten Bogor.
const DEFAULT_FILTER = {
  search: "",
  startDate: "",
  endDate: "",
};

export default function App() {
  const mapSectionRef = useRef(null);

  const [nClusters, setNClusters] = useState(3);
  const [algorithm, setAlgorithm] = useState("kmeans");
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
  const [hazardLayerMode, setHazardLayerMode] = useState("cluster");
  const [selectedDistrict, setSelectedDistrict] = useState(null);
  const [focusBogorTick, setFocusBogorTick] = useState(0);

  // Panel kanan: 2 Tab Seimbang ("inspect" = Inspeksi Titik PVMBG, "simulate" = Simulasi Dampak Multi-Bencana)
  const [rightPanelTab, setRightPanelTab] = useState("inspect");
  const [inspectedPoint, setInspectedPoint] = useState(null);
  const [geohazardResult, setGeohazardResult] = useState(null);
  const [geohazardLoading, setGeohazardLoading] = useState(false);
  const [geohazardError, setGeohazardError] = useState("");
  const [locatingGps, setLocatingGps] = useState(false);

  // State Simulasi Dampak Multi-Bencana (Longsor | Gunung Api | Gempa)
  const [simHazardType, setSimHazardType] = useState("landslide");
  const [simTarget, setSimTarget] = useState(null);
  const [simRadiusKm, setSimRadiusKm] = useState(10);
  const [simExposure, setSimExposure] = useState(null);
  const [simLoading, setSimLoading] = useState(false);
  const [simError, setSimError] = useState("");

  // State Laporan Resmi PVMBG: Gerakan Tanah & VAR Gunung Api
  const [groundMovements, setGroundMovements] = useState([]);
  const [selectedGroundMovement, setSelectedGroundMovement] = useState(null);
  const [groundMovementDetail, setGroundMovementDetail] = useState(null);
  const [groundMovementDetailLoading, setGroundMovementDetailLoading] = useState(false);
  const [volcanoVars, setVolcanoVars] = useState([]);

  // State Kajian Gempa MAGMA
  const [selectedLocationId, setSelectedLocationId] = useState(null);
  const [customExposure, setCustomExposure] = useState(null);
  const [exposureLoading, setExposureLoading] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const scrollToMap = useCallback(() => {
    mapSectionRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  }, []);

  // Bangun daftar hotspot Gerakan Tanah Tinggi / Alur Rombakan terpadat dari 812 grid Kab. Bogor
  const landslideHotspots = useMemo(() => {
    const zones = bogorData?.zones ?? [];
    const highZones = zones
      .filter((z) => Number(z.pvmbg_gm_level || 0) >= 4)
      .sort((a, b) => (b.population || 0) - (a.population || 0));

    const seenDistricts = new Set();
    const picks = [];
    for (const z of highZones) {
      if (seenDistricts.has(z.district)) continue;
      seenDistricts.add(z.district);
      picks.push({
        id: z.id,
        shortLabel: z.district,
        name: `Hotspot Longsor — Kec. ${z.district}`,
        subtitle: `Zonasi PVMBG: ${z.pvmbg_gm_label} · ${new Intl.NumberFormat("id-ID").format(z.population)} jiwa di grid`,
        lat: z.lat,
        lon: z.lon,
        defaultRadiusKm: 10,
        color: "#d97706",
      });
      if (picks.length >= 6) break;
    }
    return picks;
  }, [bogorData]);

  // Set default simTarget saat hotspot longsor siap
  useEffect(() => {
    if (simHazardType === "landslide" && !simTarget && landslideHotspots.length > 0) {
      setSimTarget(landslideHotspots[0]);
      setSimRadiusKm(10);
    }
  }, [simHazardType, simTarget, landslideHotspots]);

  // Hitung keterpaparan Kab. Bogor via /api/v1/bogor/exposure untuk simulasi Longsor & Gunung Api
  useEffect(() => {
    if (simHazardType === "earthquake" || !simTarget) return;
    const controller = new AbortController();
    setSimLoading(true);
    setSimError("");

    fetchBogorExposure({
      lat: simTarget.lat,
      lon: simTarget.lon,
      radiusKm: simRadiusKm,
      signal: controller.signal,
    })
      .then((res) => {
        if (!controller.signal.aborted) {
          setSimExposure(res);
          setSimLoading(false);
        }
      })
      .catch((err) => {
        if (err?.name === "AbortError" || controller.signal.aborted) return;
        setSimExposure(null);
        setSimError(err?.message || "Gagal menghitung simulasi keterpaparan Kab. Bogor.");
        setSimLoading(false);
      });

    return () => controller.abort();
  }, [simHazardType, simTarget, simRadiusKm]);

  const handleChangeSimHazardType = useCallback(
    (nextType) => {
      setSimHazardType(nextType);
      setRightPanelTab("simulate");
      if (nextType === "volcano") {
        setHazardLayerMode("volcano");
        const firstVolc = VOLCANO_SCENARIOS[0];
        setSimTarget(firstVolc);
        setSimRadiusKm(firstVolc.defaultRadiusKm);
      } else if (nextType === "landslide") {
        setHazardLayerMode("landslide");
        if (landslideHotspots.length > 0) {
          setSimTarget(landslideHotspots[0]);
          setSimRadiusKm(10);
        }
      }
    },
    [landslideHotspots]
  );

  const handleSelectSimTarget = useCallback((target) => {
    setSimTarget(target);
    if (target?.defaultRadiusKm) {
      setSimRadiusKm(target.defaultRadiusKm);
    }
    setInspectedPoint({ lat: target.lat, lng: target.lon, fly: true });
  }, []);

  const handleInspectPoint = useCallback(async (lat, lng, fly = false) => {
    setInspectedPoint({ lat, lng, fly });
    setRightPanelTab("inspect");
    setGeohazardLoading(true);
    setGeohazardError("");
    try {
      const res = await fetchGeohazardLocation({ lat, lng });
      setGeohazardResult(res);
    } catch (err) {
      setGeohazardResult(null);
      setGeohazardError(
        err?.message || "Gagal memeriksa zonasi bahaya geologi PVMBG."
      );
    } finally {
      setGeohazardLoading(false);
    }
  }, []);

  const handleCheckMyLocation = useCallback(() => {
    if (!navigator.geolocation) {
      setRightPanelTab("inspect");
      setGeohazardError("Browser ini tidak mendukung deteksi lokasi GPS.");
      return;
    }
    setLocatingGps(true);
    setRightPanelTab("inspect");
    setGeohazardError("");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocatingGps(false);
        handleInspectPoint(pos.coords.latitude, pos.coords.longitude, true);
      },
      () => {
        setLocatingGps(false);
        setGeohazardError(
          "Izin lokasi ditolak atau gagal membaca GPS. Klik titik mana saja di peta untuk cek zonasi PVMBG."
        );
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }, [handleInspectPoint]);

  // Muat laporan resmi PVMBG untuk Gerakan Tanah (Bogor) & VAR Gunung Api (Salak/Gede/Jabar) sekali saat buka
  useEffect(() => {
    const controller = new AbortController();
    Promise.allSettled([
      fetchGroundMovements({ search: "Bogor", signal: controller.signal }),
      fetchVolcanoVars({ scope: "bogor_regional", signal: controller.signal }),
    ]).then(([gmRes, volcRes]) => {
      if (controller.signal.aborted) return;
      if (gmRes.status === "fulfilled") {
        const recs = gmRes.value?.records ?? [];
        setGroundMovements(recs);
        if (recs.length > 0) {
          setSelectedGroundMovement((prev) => prev || recs[0]);
        }
      }
      if (volcRes.status === "fulfilled") {
        setVolcanoVars(volcRes.value?.records ?? []);
      }
    });
    return () => controller.abort();
  }, []);

  // Muat detail penuh laporan Gerakan Tanah terpilih saat tab Simulasi Longsor dibuka
  useEffect(() => {
    if (!selectedGroundMovement?.id) return;
    const controller = new AbortController();
    setGroundMovementDetailLoading(true);
    fetchGroundMovementDetail({
      reportId: selectedGroundMovement.id,
      signal: controller.signal,
    })
      .then((res) => {
        if (!controller.signal.aborted) {
          setGroundMovementDetail(res?.detail || null);
          setGroundMovementDetailLoading(false);
        }
      })
      .catch((err) => {
        if (err?.name === "AbortError" || controller.signal.aborted) return;
        setGroundMovementDetail(null);
        setGroundMovementDetailLoading(false);
      });
    return () => controller.abort();
  }, [selectedGroundMovement?.id]);

  // Muat titik spotlight awal (G. Salak — Pamijahan) agar panel langsung hidup
  useEffect(() => {
    const initial = BOGOR_SPOTLIGHT_POINTS[0];
    if (initial) {
      handleInspectPoint(initial.lat, initial.lng, false);
    }
  }, [handleInspectPoint]);

  const loadData = useCallback(
    async ({ clustersCount, algo, search, startDate, endDate, signal }) => {
      setLoading(true);
      setBogorLoading(true);
      setError("");

      const [clusterRes, bogorRes] = await Promise.allSettled([
        fetchClusters({
          nClusters: clustersCount,
          algorithm: algo,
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
            err?.message || "Terjadi kesalahan saat mengambil data kajian gempa MAGMA."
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

  useEffect(() => {
    const controller = new AbortController();
    loadData({
      clustersCount: nClusters,
      algo: algorithm,
      search: appliedFilter.search,
      startDate: appliedFilter.startDate,
      endDate: appliedFilter.endDate,
      signal: controller.signal,
    });
    return () => controller.abort();
  }, [nClusters, algorithm, appliedFilter, loadData]);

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
        algo: algorithm,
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
    setAppliedFilter({
      search: cleanSearch,
      startDate: startDate || "",
      endDate: endDate || "",
    });
  };

  // Klik baris Kecamatan di tabel 41 kecamatan -> sorot peta + inspeksi PVMBG pusat kecamatan + scroll halus
  const handleSelectDistrictRow = useCallback(
    (districtName) => {
      setSelectedDistrict(districtName);
      if (districtName && bogorData?.zones) {
        const cells = bogorData.zones.filter((z) => z.district === districtName);
        if (cells.length > 0) {
          const avgLat = cells.reduce((s, c) => s + c.lat, 0) / cells.length;
          const avgLon = cells.reduce((s, c) => s + c.lon, 0) / cells.length;
          handleInspectPoint(avgLat, avgLon, false);
        }
        setFocusBogorTick((t) => t + 1);
        scrollToMap();
      }
    },
    [bogorData, handleInspectPoint, scrollToMap]
  );

  // Klik laporan penyelidikan Gerakan Tanah resmi PVMBG -> baca detail + simulasi radius (GPS atau fallback centroid kecamatan)
  const handleSelectGroundMovement = useCallback(
    (gm) => {
      setSelectedGroundMovement(gm);
      setHazardLayerMode("landslide");
      setSimHazardType("landslide");
      setRightPanelTab("simulate");
      const rl = gm.resolved_location;
      const lat = rl ? Number(rl.lat) : Number(gm.latitude);
      const lon = rl ? Number(rl.lon) : Number(gm.longitude);
      if (Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) > 0.1 && Math.abs(lon) > 0.1) {
        const sourceTag =
          rl?.source === "centroid_kecamatan"
            ? `Estimasi centroid Kec. ${rl.district}`
            : `Koordinat resmi PVMBG`;
        setSimTarget({
          id: gm.id,
          shortLabel: rl?.district || gm.kecamatan || "Laporan PVMBG",
          name: gm.judul,
          subtitle: `${sourceTag} · ${gm.local_datetime?.slice(0, 10) || ""}`,
          lat,
          lon,
          defaultRadiusKm: 10,
          color: "#d97706",
        });
        setSimRadiusKm(10);
        setInspectedPoint({ lat, lng: lon, fly: true });
      }
      scrollToMap();
    },
    [scrollToMap]
  );

  // Klik kartu VAR Gunung Api (Salak / Gede) -> buka VAR & simulasi radius Kab. Bogor
  const handleSelectVolcanoVar = useCallback(
    (v) => {
      const code = (v.gunung_api?.code || "").toUpperCase();
      const scenario =
        VOLCANO_SCENARIOS.find((s) => s.gaCode === code) || VOLCANO_SCENARIOS[0];
      setHazardLayerMode("volcano");
      setSimHazardType("volcano");
      setRightPanelTab("simulate");
      setSimTarget(scenario);
      setSimRadiusKm(scenario.defaultRadiusKm);
      setInspectedPoint({ lat: scenario.lat, lng: scenario.lon, fly: true });
      scrollToMap();
    },
    [scrollToMap]
  );

  // Klik baris Zona Longsor Tinggi di katalog -> buka Simulasi Dampak Longsor + lingkaran radius di peta + scroll halus
  const handleSelectLandslideZone = useCallback(
    (zone) => {
      setHazardLayerMode("landslide");
      setSimHazardType("landslide");
      setRightPanelTab("simulate");
      setSimTarget({
        id: zone.id,
        shortLabel: zone.district,
        name: `Zona Longsor — Kec. ${zone.district}`,
        subtitle: `Zonasi PVMBG: ${zone.pvmbg_gm_label} · ${new Intl.NumberFormat("id-ID").format(zone.population)} jiwa di grid`,
        lat: zone.lat,
        lon: zone.lon,
        defaultRadiusKm: 10,
        color: "#d97706",
      });
      setSimRadiusKm(10);
      setInspectedPoint({ lat: zone.lat, lng: zone.lon, fly: true });
      scrollToMap();
    },
    [scrollToMap]
  );

  // Klik baris Zona KRB Gunung Api di katalog -> buka Simulasi Dampak Gunung Api + lingkaran radius + scroll halus
  const handleSelectVolcanoZone = useCallback(
    (zone) => {
      const isGede = String(zone.pvmbg_volcano_name || "")
        .toLowerCase()
        .includes("gede");
      const scenario = isGede ? VOLCANO_SCENARIOS[1] : VOLCANO_SCENARIOS[0];
      setHazardLayerMode("volcano");
      setSimHazardType("volcano");
      setRightPanelTab("simulate");
      setSimTarget(scenario);
      setSimRadiusKm(scenario.defaultRadiusKm);
      setInspectedPoint({ lat: zone.lat, lng: zone.lon, fly: true });
      scrollToMap();
    },
    [scrollToMap]
  );

  // Klik baris Kajian Gempa MAGMA -> buka Simulasi Dampak Gempa (Bagian A + B) + scroll halus
  const handleSelectEarthquake = useCallback(
    (eq) => {
      setSelectedLocationId(eq.id);
      setSimHazardType("earthquake");
      setRightPanelTab("simulate");
      scrollToMap();
    },
    [scrollToMap]
  );

  const handleFocusBogorMap = useCallback(() => {
    setFocusBogorTick((t) => t + 1);
    scrollToMap();
  }, [scrollToMap]);

  const showEarthquakeOverlay =
    rightPanelTab === "simulate" && simHazardType === "earthquake";

  const activeSimulationCircle =
    rightPanelTab === "simulate" &&
    simHazardType !== "earthquake" &&
    simTarget
      ? {
          lat: simTarget.lat,
          lon: simTarget.lon,
          radiusKm: simRadiusKm,
          color: simHazardType === "volcano" ? "#dc2626" : "#d97706",
          label: simTarget.name,
        }
      : null;

  return (
    <div className="min-h-screen bg-zinc-100/80 text-zinc-950 flex flex-col">
      {/* 1. Header & Banner Kepatuhan PVMBG */}
      <HeaderCompliance meta={meta} />

      {/* Konten Utama — Fluid Full-Width Geospatial Dashboard Multi-Bencana */}
      <main className="flex-1 w-full max-w-[1920px] mx-auto px-3 sm:px-5 lg:px-6 py-3.5 sm:py-4 lg:py-5 space-y-5">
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
                    Peta &amp; analisis Multi-Bencana PVMBG Kabupaten Bogor (812 grid &amp; 41 kecamatan) tetap aktif.
                  </p>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={handleApplyAndRefresh}
              className="px-3 py-1.5 rounded-lg bg-red-700 hover:bg-red-800 text-xs font-semibold text-white cursor-pointer"
            >
              Coba Lagi
            </button>
          </div>
        )}

        {/* 2. Peta Interaktif Multi-Bencana Geologi + Panel Inspeksi & Simulasi (2 Tab Seimbang) */}
        <section
          ref={mapSectionRef}
          className="scroll-mt-20 grid grid-cols-1 lg:grid-cols-12 gap-4 xl:gap-5 items-start"
        >
          <div className="lg:col-span-7 xl:col-span-8 2xl:col-span-9 min-w-0">
            <IndonesiaClusterMap
              allRecords={allRecords}
              visibleRecords={visibleRecords}
              selectedLocation={selectedLocation}
              selectedLocationId={selectedLocation?.id ?? null}
              onSelectLocation={handleSelectEarthquake}
              appliedSearch={appliedFilter.search}
              bogorData={bogorData}
              hazardLayerMode={hazardLayerMode}
              onChangeHazardLayerMode={setHazardLayerMode}
              activeBogorZoneCluster={activeBogorZoneCluster}
              selectedDistrict={selectedDistrict}
              selectedExposure={activeExposure}
              focusBogorTick={focusBogorTick}
              inspectedPoint={inspectedPoint}
              onInspectPoint={handleInspectPoint}
              onCheckMyLocation={handleCheckMyLocation}
              locatingGps={locatingGps}
              showEarthquakeOverlay={showEarthquakeOverlay}
              simulationCircle={activeSimulationCircle}
              volcanoVars={volcanoVars}
              onSelectVolcanoVar={handleSelectVolcanoVar}
            />
          </div>

          <div className="lg:col-span-5 xl:col-span-4 2xl:col-span-3 space-y-2 min-w-0">
            {/* Switcher 2 Tab: Inspeksi Titik PVMBG vs Simulasi Dampak Multi-Bencana */}
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-zinc-200/80 p-1 text-xs font-semibold border border-zinc-300/60">
              <button
                type="button"
                onClick={() => setRightPanelTab("inspect")}
                className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-md transition-all cursor-pointer ${
                  rightPanelTab === "inspect"
                    ? "bg-white text-zinc-950 shadow-sm"
                    : "text-zinc-600 hover:text-zinc-900"
                }`}
              >
                <Crosshair className="h-3.5 w-3.5 text-zinc-700" />
                <span>Inspeksi PVMBG</span>
              </button>
              <button
                type="button"
                onClick={() => setRightPanelTab("simulate")}
                className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-md transition-all cursor-pointer ${
                  rightPanelTab === "simulate"
                    ? "bg-white text-zinc-950 shadow-sm"
                    : "text-zinc-600 hover:text-zinc-900"
                }`}
              >
                <Radar className="h-3.5 w-3.5 text-zinc-700" />
                <span>Simulasi Dampak</span>
              </button>
            </div>

            {/* Container tinggi tetap + min-h-0 agar scroll internal 100% berfungsi di desktop & HP */}
            <aside
              aria-label={
                rightPanelTab === "inspect"
                  ? "Panel Inspeksi Multi-Bahaya PVMBG"
                  : "Panel Simulasi Dampak Multi-Bencana"
              }
              className="flex flex-col rounded-xl border border-zinc-200/90 bg-white shadow-[0_1px_2px_rgba(9,9,11,0.05)] overflow-hidden h-[540px] sm:h-[580px] lg:h-[670px] xl:h-[710px] 2xl:h-[750px] min-h-0"
            >
              {rightPanelTab === "inspect" ? (
                <MultiHazardInspector
                  inspectedPoint={inspectedPoint}
                  geohazardResult={geohazardResult}
                  loading={geohazardLoading}
                  error={geohazardError}
                  locatingGps={locatingGps}
                  onInspectPoint={handleInspectPoint}
                  onCheckMyLocation={handleCheckMyLocation}
                />
              ) : (
                <MultiHazardSimulator
                  simHazardType={simHazardType}
                  onChangeSimHazardType={handleChangeSimHazardType}
                  simTarget={simTarget}
                  onSelectSimTarget={handleSelectSimTarget}
                  simRadiusKm={simRadiusKm}
                  onChangeSimRadiusKm={setSimRadiusKm}
                  simExposure={simExposure}
                  simLoading={simLoading}
                  simError={simError}
                  landslideHotspots={landslideHotspots}
                  volcanoVars={volcanoVars}
                  selectedGroundMovement={selectedGroundMovement}
                  groundMovementDetail={groundMovementDetail}
                  groundMovementDetailLoading={groundMovementDetailLoading}
                  earthquakeCount={allRecords.length}
                  earthquakePanelNode={
                    <LocationDetailPanel
                      location={selectedLocation}
                      meta={meta}
                      exposure={activeExposure}
                      exposureLoading={exposureLoading}
                      onChangeExposureRadius={handleChangeExposureRadius}
                      mobileOpen={false}
                      onCloseMobile={() => {}}
                      inlineOnMobile
                      embedded
                    />
                  }
                />
              )}
            </aside>
          </div>
        </section>

        {/* 3. Analisis Utama: Multi-Bahaya Geologi PVMBG × Keterpaparan Kab. Bogor (812 Grid & 41 Kecamatan) */}
        <BogorDeepDiveSection
          bogorData={bogorData}
          loading={bogorLoading}
          nClusters={nClusters}
          onChangeClusters={handleChangeClusters}
          hazardLayerMode={hazardLayerMode}
          onChangeHazardLayerMode={setHazardLayerMode}
          activeZoneCluster={activeBogorZoneCluster}
          onSelectZoneCluster={setActiveBogorZoneCluster}
          selectedDistrict={selectedDistrict}
          onSelectDistrict={handleSelectDistrictRow}
          onFocusBogorMap={handleFocusBogorMap}
        />

        {/* 4. Katalog Multi-Bencana Setara: Gerakan Tanah (Laporan PVMBG + 68 Zona) | Gunung Api (VAR + 21 KRB) | Gempa MAGMA */}
        <MultiHazardCatalogSection
          bogorZones={bogorData?.zones ?? []}
          groundMovements={groundMovements}
          selectedGroundMovementId={selectedGroundMovement?.id ?? null}
          onSelectGroundMovement={handleSelectGroundMovement}
          volcanoVars={volcanoVars}
          onSelectVolcanoVar={handleSelectVolcanoVar}
          earthquakeCount={allRecords.length}
          onSelectLandslideZone={handleSelectLandslideZone}
          onSelectVolcanoZone={handleSelectVolcanoZone}
          earthquakeContentNode={
            <>
              <ClusterOverview
                nClusters={nClusters}
                onChangeClusters={handleChangeClusters}
                algorithm={algorithm}
                onChangeAlgorithm={setAlgorithm}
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

              <EarthquakeTable
                records={visibleRecords}
                selectedLocationId={selectedLocation?.id ?? null}
                onSelectLocation={handleSelectEarthquake}
                activeClusterFilter={activeClusterFilter}
              />
            </>
          }
        />
      </main>

      {/* Footer Atribusi */}
      <footer className="border-t border-zinc-200 bg-white mt-auto">
        <div className="w-full max-w-[1920px] mx-auto px-3 sm:px-5 lg:px-6 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-[11px] text-zinc-600">
          <div>
            Sumber:{" "}
            <strong className="font-semibold text-zinc-900">
              MAGMA Indonesia, PVMBG
            </strong>{" "}
            (Geospatial API, WMS Jabar &amp; Kajian Gempa) · Keterpaparan Kab. Bogor: BIG, Google Open Buildings, OSM/Disdik Jabar
          </div>
          <div className="tabular-nums">
            Pembaruan:{" "}
            <strong className="font-semibold text-zinc-900">
              {formatWibTimestamp(meta?.last_updated)}
            </strong>
          </div>
        </div>
      </footer>
    </div>
  );
}
