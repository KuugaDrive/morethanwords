import React, { useEffect, useMemo, useState } from "react";
import L from "leaflet";
import {
  Circle,
  CircleMarker,
  GeoJSON,
  MapContainer,
  Rectangle,
  TileLayer,
  Tooltip,
  WMSTileLayer,
  useMap,
  useMapEvents,
} from "react-leaflet";
import {
  AlertTriangle,
  Crosshair,
  Flame,
  Hospital,
  Landmark,
  Layers,
  Loader2,
  Map as MapIcon,
  MapPin,
  Mountain,
  Shield,
} from "lucide-react";
import { formatEventDatetime } from "../utils/formatters";

const INDONESIA_CENTER = [-2.5, 118.0];
const DEFAULT_ZOOM = 5;
const BOGOR_CENTER = [-6.54, 106.85];
const BOGOR_ZOOM = 10;

export const HAZARD_LAYER_MODES = [
  {
    id: "cluster",
    label: "Klaster ML Gabungan",
    shortLabel: "Klaster ML",
    icon: Layers,
    activeClass: "bg-emerald-700 text-white border-emerald-700",
  },
  {
    id: "landslide",
    label: "Gerakan Tanah (Longsor)",
    shortLabel: "Longsor",
    icon: Mountain,
    activeClass: "bg-amber-700 text-white border-amber-700",
  },
  {
    id: "volcano",
    label: "KRB Gunung Api (Salak & Gede)",
    shortLabel: "Gunung Api",
    icon: Flame,
    activeClass: "bg-rose-700 text-white border-rose-700",
  },
  {
    id: "earthquake",
    label: "KRB Gempabumi PVMBG",
    shortLabel: "KRB Gempa",
    icon: AlertTriangle,
    activeClass: "bg-orange-700 text-white border-orange-700",
  },
];

function formatNumber(val) {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return "-";
  return new Intl.NumberFormat("id-ID").format(Math.round(Number(val)));
}

function formatShortEqClass(kelas) {
  if (!kelas) return "-";
  return kelas.replace(/^Kawasan Rawan Bencana Gempabumi\s*/i, "");
}

function getZoneVisualStyle(zone, mode, isSelectedDistrict) {
  if (mode === "landslide") {
    const lvl = Number(zone.pvmbg_gm_level || 0);
    if (lvl >= 4) {
      return {
        color: "#b91c1c",
        fillColor: "#ef4444",
        fillOpacity: isSelectedDistrict ? 0.65 : 0.52,
        weight: isSelectedDistrict ? 1.5 : 0.5,
      };
    }
    if (lvl === 3) {
      return {
        color: "#b45309",
        fillColor: "#f59e0b",
        fillOpacity: isSelectedDistrict ? 0.55 : 0.38,
        weight: isSelectedDistrict ? 1.4 : 0.4,
      };
    }
    if (lvl === 2) {
      return {
        color: "#4d7c0f",
        fillColor: "#84cc16",
        fillOpacity: isSelectedDistrict ? 0.45 : 0.25,
        weight: isSelectedDistrict ? 1.2 : 0.35,
      };
    }
    return {
      color: "#15803d",
      fillColor: "#22c55e",
      fillOpacity: isSelectedDistrict ? 0.4 : 0.2,
      weight: isSelectedDistrict ? 1.2 : 0.3,
    };
  }

  if (mode === "volcano") {
    const krb = Number(zone.pvmbg_volcano_krb || 0);
    if (krb >= 3) {
      return {
        color: "#7f1d1d",
        fillColor: "#991b1b",
        fillOpacity: 0.78,
        weight: 1.5,
      };
    }
    if (krb === 2) {
      return {
        color: "#b91c1c",
        fillColor: "#ef4444",
        fillOpacity: 0.68,
        weight: 1.3,
      };
    }
    if (krb === 1) {
      return {
        color: "#c2410c",
        fillColor: "#f97316",
        fillOpacity: 0.58,
        weight: 1.1,
      };
    }
    return {
      color: "#94a3b8",
      fillColor: "#cbd5e1",
      fillOpacity: isSelectedDistrict ? 0.28 : 0.12,
      weight: isSelectedDistrict ? 1 : 0.25,
    };
  }

  if (mode === "earthquake") {
    const eqLvl = Number(zone.pvmbg_eq_level || 0);
    if (eqLvl >= 3) {
      return {
        color: "#b91c1c",
        fillColor: "#ef4444",
        fillOpacity: isSelectedDistrict ? 0.65 : 0.5,
        weight: isSelectedDistrict ? 1.5 : 0.5,
      };
    }
    if (eqLvl === 2) {
      return {
        color: "#d97706",
        fillColor: "#fbbf24",
        fillOpacity: isSelectedDistrict ? 0.45 : 0.28,
        weight: isSelectedDistrict ? 1.3 : 0.35,
      };
    }
    return {
      color: "#15803d",
      fillColor: "#22c55e",
      fillOpacity: isSelectedDistrict ? 0.45 : 0.28,
      weight: isSelectedDistrict ? 1.2 : 0.35,
    };
  }

  // Default: "cluster" (Klaster ML Multi-Bahaya Gabungan)
  return {
    color: zone.color,
    fillColor: zone.fill_color || zone.color,
    fillOpacity: isSelectedDistrict ? 0.52 : 0.35,
    weight: isSelectedDistrict ? 1.5 : 0.4,
  };
}

function computeProportionalRadius(eq, minMag, maxMag) {
  const mag = Number(eq?.magnitude);
  const depth = Number(eq?.kedalaman);
  if (!Number.isFinite(mag)) return 9;
  const span = maxMag - minMag;
  const normMag =
    span > 0 ? Math.min(1, Math.max(0, (mag - minMag) / span)) : 0.5;
  const shallowBoost = Number.isFinite(depth) && depth <= 60 ? 0.15 : 0;
  const ratio = Math.min(1, normMag * 0.85 + shallowBoost);
  return Math.round(7 + ratio * 12);
}

function MapClickInspector({ onInspectPoint }) {
  useMapEvents({
    click(e) {
      onInspectPoint(e.latlng.lat, e.latlng.lng, false);
    },
  });
  return null;
}

function MapFlyToPoint({ point }) {
  const map = useMap();
  useEffect(() => {
    if (!point || !point.fly) return;
    map.setView([point.lat, point.lng], Math.max(map.getZoom(), 11), {
      animate: true,
    });
  }, [map, point]);
  return null;
}

function MapResizeObserver() {
  const map = useMap();
  useEffect(() => {
    const container = map.getContainer();
    if (!container || typeof ResizeObserver === "undefined") return undefined;
    let rafId = null;
    const observer = new ResizeObserver(() => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        map.invalidateSize({ animate: false });
      });
    });
    observer.observe(container);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, [map]);
  return null;
}

function MapViewportController({
  records,
  hasBogorData,
  showEarthquakeOverlay,
  focusBogorTick,
  selectedDistrictZones,
}) {
  const map = useMap();

  useEffect(() => {
    if (!focusBogorTick) return;
    if (selectedDistrictZones && selectedDistrictZones.length > 0) {
      const bounds = selectedDistrictZones.flatMap((z) => [
        [z.bounds[0], z.bounds[1]],
        [z.bounds[2], z.bounds[3]],
      ]);
      map.fitBounds(bounds, { padding: [45, 45], maxZoom: 12, animate: true });
      return;
    }
    map.setView(BOGOR_CENTER, BOGOR_ZOOM, { animate: true });
  }, [map, focusBogorTick, selectedDistrictZones]);

  useEffect(() => {
    // Default utama selalu fokus pada poligon 812 grid Kab. Bogor
    if (hasBogorData && !showEarthquakeOverlay) {
      map.setView(BOGOR_CENTER, BOGOR_ZOOM, { animate: true });
      return;
    }

    if (!records || records.length === 0) {
      if (hasBogorData) {
        map.setView(BOGOR_CENTER, BOGOR_ZOOM, { animate: true });
      } else {
        map.setView(INDONESIA_CENTER, DEFAULT_ZOOM, { animate: true });
      }
      return;
    }

    if (records.length === 1) {
      const only = records[0];
      map.setView([Number(only.latitude), Number(only.longitude)], 10, {
        animate: true,
      });
      return;
    }

    const bounds = records.map((item) => [
      Number(item.latitude),
      Number(item.longitude),
    ]);
    map.fitBounds(bounds, {
      padding: [45, 45],
      maxZoom: 10,
      animate: true,
    });
  }, [map, records, hasBogorData, showEarthquakeOverlay]);

  return null;
}

export default function IndonesiaClusterMap({
  allRecords,
  visibleRecords,
  selectedLocation,
  selectedLocationId,
  onSelectLocation,
  appliedSearch,
  bogorData,
  hazardLayerMode,
  onChangeHazardLayerMode,
  activeBogorZoneCluster,
  selectedDistrict,
  selectedExposure,
  focusBogorTick,
  inspectedPoint,
  onInspectPoint,
  onCheckMyLocation,
  locatingGps,
  showEarthquakeOverlay = false,
  simulationCircle = null,
  volcanoVars = [],
  onSelectVolcanoVar,
}) {
  const [showBoundary, setShowBoundary] = useState(true);
  const [showBogorZones, setShowBogorZones] = useState(true);
  const [showPvmbgWms, setShowPvmbgWms] = useState(false);
  const [showHospitals, setShowHospitals] = useState(false);
  const [showGovernments, setShowGovernments] = useState(false);

  const { minMag, maxMag } = useMemo(() => {
    const mags = allRecords
      .map((item) => Number(item?.magnitude))
      .filter((val) => Number.isFinite(val));
    if (mags.length === 0) return { minMag: 3.0, maxMag: 7.0 };
    return {
      minMag: Math.min(...mags),
      maxMag: Math.max(...mags),
    };
  }, [allRecords]);

  const plottableRecords = useMemo(
    () =>
      visibleRecords.filter(
        (item) =>
          Number.isFinite(Number(item?.latitude)) &&
          Number.isFinite(Number(item?.longitude))
      ),
    [visibleRecords]
  );

  const visibleBogorZones = useMemo(() => {
    const zones = bogorData?.zones ?? [];
    if (zones.length === 0) return [];
    return zones.filter((z) => {
      if (
        hazardLayerMode === "cluster" &&
        activeBogorZoneCluster !== null &&
        z.cluster_id !== activeBogorZoneCluster
      ) {
        return false;
      }
      if (selectedDistrict && z.district !== selectedDistrict) {
        return false;
      }
      return true;
    });
  }, [bogorData, hazardLayerMode, activeBogorZoneCluster, selectedDistrict]);

  const selectedDistrictZones = useMemo(() => {
    if (!selectedDistrict || !bogorData?.zones) return null;
    return bogorData.zones.filter((z) => z.district === selectedDistrict);
  }, [bogorData, selectedDistrict]);

  const hospitals = bogorData?.facilities?.hospitals ?? [];
  const governments = bogorData?.facilities?.governments ?? [];
  const bogorZoneClusters = bogorData?.zone_clusters ?? [];
  const hasBogorData = Boolean(bogorData?.available);
  const wmsConfig = bogorData?.wms_config || {
    url: "https://vsi.esdm.go.id/data/api/public/geohazard/map-layer/wms",
    layer: "stakeholder_pvmbg:Jabar_Zonasi",
    version: "1.1.1",
  };

  const exposureRadiusMeters =
    showEarthquakeOverlay &&
    selectedExposure?.in_bogor_coverage &&
    selectedExposure?.analysis_radius_km
      ? Number(selectedExposure.analysis_radius_km) * 1000
      : null;

  const activeModeMeta =
    HAZARD_LAYER_MODES.find((m) => m.id === hazardLayerMode) ||
    HAZARD_LAYER_MODES[0];

  return (
    <div className="rounded-xl border border-zinc-200/90 bg-white shadow-[0_1px_2px_rgba(9,9,11,0.05)] overflow-hidden flex flex-col">
      {/* Header Peta Multi-Bencana Geologi PVMBG × Kab. Bogor */}
      <div className="px-4 py-3 border-b border-zinc-200 flex flex-col gap-2 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <MapPin className="h-4 w-4 text-zinc-700 shrink-0" />
            <h2 className="text-sm font-bold tracking-tight text-zinc-950 truncate">
              Peta Multi-Bencana Geologi PVMBG &amp; Keterpaparan Kab. Bogor
            </h2>
          </div>

          <div className="text-[11px] text-zinc-600 tabular-nums shrink-0">
            {hasBogorData && showBogorZones && (
              <>
                <strong className="font-semibold text-zinc-900">
                  {visibleBogorZones.length}
                </strong>{" "}
                grid · {activeModeMeta.shortLabel}
              </>
            )}
          </div>
        </div>

        {/* Baris 1: Segmented Mode Bahaya (812 Grid Kab. Bogor) */}
        {hasBogorData && (
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="font-semibold text-zinc-500 mr-0.5">
              Mode Bahaya:
            </span>
            <div className="inline-flex flex-wrap items-center gap-1 p-0.5 rounded-lg bg-zinc-100 border border-zinc-200">
              {HAZARD_LAYER_MODES.map((mode) => {
                const Icon = mode.icon;
                const isActive = showBogorZones && hazardLayerMode === mode.id;
                return (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => {
                      setShowBogorZones(true);
                      onChangeHazardLayerMode(mode.id);
                    }}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-[11px] font-semibold transition-all ${
                      isActive
                        ? `${mode.activeClass} shadow-sm`
                        : "bg-transparent text-zinc-700 border-transparent hover:bg-white hover:text-zinc-950"
                    }`}
                  >
                    <Icon className="h-3 w-3" />
                    <span>{mode.shortLabel}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Baris 2: Toggle Overlay Geospasial Netral */}
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="font-semibold text-zinc-500 mr-0.5">Overlay:</span>

          <button
            type="button"
            onClick={() => setShowPvmbgWms((v) => !v)}
            title="Layer raster resmi PVMBG (stakeholder_pvmbg:Jabar_Zonasi)"
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border font-semibold transition-colors ${
              showPvmbgWms
                ? "bg-sky-700 text-white border-sky-700"
                : "bg-white text-zinc-700 border-zinc-300 hover:bg-zinc-50"
            }`}
          >
            <MapIcon className="h-3 w-3" />
            <span>WMS PVMBG Jabar</span>
          </button>

          {hasBogorData && (
            <>
              <button
                type="button"
                onClick={() => setShowBogorZones((v) => !v)}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border font-semibold transition-colors ${
                  showBogorZones
                    ? "bg-zinc-900 text-white border-zinc-900"
                    : "bg-white text-zinc-700 border-zinc-300 hover:bg-zinc-50"
                }`}
              >
                <Layers className="h-3 w-3" />
                <span>Grid Bogor</span>
              </button>

              <button
                type="button"
                onClick={() => setShowBoundary((v) => !v)}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border font-semibold transition-colors ${
                  showBoundary
                    ? "bg-zinc-800 text-white border-zinc-800"
                    : "bg-white text-zinc-700 border-zinc-300 hover:bg-zinc-50"
                }`}
              >
                <Shield className="h-3 w-3" />
                <span>Batas Kab.</span>
              </button>

              <button
                type="button"
                onClick={() => setShowHospitals((v) => !v)}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border font-semibold transition-colors tabular-nums ${
                  showHospitals
                    ? "bg-sky-700 text-white border-sky-700"
                    : "bg-white text-zinc-700 border-zinc-300 hover:bg-zinc-50"
                }`}
              >
                <Hospital className="h-3 w-3" />
                <span>RS ({hospitals.length})</span>
              </button>

              <button
                type="button"
                onClick={() => setShowGovernments((v) => !v)}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border font-semibold transition-colors tabular-nums ${
                  showGovernments
                    ? "bg-teal-700 text-white border-teal-700"
                    : "bg-white text-zinc-700 border-zinc-300 hover:bg-zinc-50"
                }`}
              >
                <Landmark className="h-3 w-3" />
                <span>Pemda ({governments.length})</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={onCheckMyLocation}
            disabled={locatingGps}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border font-semibold transition-colors bg-zinc-900 text-white border-zinc-900 hover:bg-zinc-800 disabled:opacity-60 sm:ml-auto"
          >
            {locatingGps ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <Crosshair className="h-3 w-3" />
            )}
            <span>Cek Lokasi Saya</span>
          </button>
        </div>
      </div>

      {/* Kanvas Leaflet + OpenStreetMap + WMS PVMBG */}
      <div className="h-[380px] sm:h-[480px] lg:h-[575px] xl:h-[615px] 2xl:h-[655px] w-full relative bg-zinc-100">
        <MapContainer
          center={hasBogorData ? BOGOR_CENTER : INDONESIA_CENTER}
          zoom={hasBogorData ? BOGOR_ZOOM : DEFAULT_ZOOM}
          minZoom={4}
          maxZoom={15}
          scrollWheelZoom
          className="h-full w-full"
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />

          {/* Layer WMS Resmi PVMBG (Geospatial API: stakeholder_pvmbg:Jabar_Zonasi) */}
          {showPvmbgWms && (
            <WMSTileLayer
              url={wmsConfig.url}
              layers={wmsConfig.layer}
              format="image/png"
              transparent={true}
              version={wmsConfig.version || "1.1.1"}
              params={{ tiled: true }}
              opacity={0.62}
              attribution="Zonasi Bahaya Geologi: PVMBG, Badan Geologi ESDM"
            />
          )}

          <MapClickInspector onInspectPoint={onInspectPoint} />
          <MapFlyToPoint point={inspectedPoint} />
          <MapResizeObserver />

          <MapViewportController
            records={plottableRecords}
            hasBogorData={hasBogorData}
            showEarthquakeOverlay={showEarthquakeOverlay}
            focusBogorTick={focusBogorTick}
            selectedDistrictZones={selectedDistrictZones}
          />

          {/* Layer 1: Batas Administrasi Kabupaten Bogor */}
          {hasBogorData && showBoundary && bogorData?.boundary && (
            <GeoJSON
              key="bogor-boundary"
              data={bogorData.boundary}
              style={{
                color: "#0f172a",
                weight: 2.2,
                dashArray: "6 4",
                fillColor: "#0f172a",
                fillOpacity: 0.02,
              }}
              interactive={false}
            />
          )}

          {/* Layer 2: Choropleth 812 Grid Multi-Bahaya Kab. Bogor */}
          {hasBogorData &&
            showBogorZones &&
            visibleBogorZones.map((zone) => {
              const isSelectedDist = selectedDistrict === zone.district;
              const style = getZoneVisualStyle(
                zone,
                hazardLayerMode,
                isSelectedDist
              );
              return (
                <Rectangle
                  key={zone.id}
                  bounds={[
                    [zone.bounds[0], zone.bounds[1]],
                    [zone.bounds[2], zone.bounds[3]],
                  ]}
                  pathOptions={{
                    color: style.color,
                    weight: style.weight,
                    opacity: isSelectedDist ? 0.92 : 0.55,
                    fillColor: style.fillColor,
                    fillOpacity: style.fillOpacity,
                  }}
                  eventHandlers={{
                    click: (e) => {
                      L.DomEvent.stopPropagation(e);
                      onInspectPoint(e.latlng.lat, e.latlng.lng, false);
                    },
                  }}
                >
                  <Tooltip sticky direction="top" opacity={0.98}>
                    <div className="text-xs text-zinc-900 space-y-0.5 min-w-[215px]">
                      <div className="flex items-center justify-between gap-2 font-bold">
                        <span>Kec. {zone.district}</span>
                        <span
                          className="px-1.5 py-0.5 rounded text-[10px] font-bold text-white"
                          style={{ backgroundColor: zone.color }}
                        >
                          {zone.zone_code}
                        </span>
                      </div>
                      <div className="text-[11px] text-zinc-700 tabular-nums">
                        Penduduk:{" "}
                        <strong className="text-zinc-950">{formatNumber(zone.population)} jiwa</strong> ·
                        Bangunan:{" "}
                        <strong className="text-zinc-950">{formatNumber(zone.building_count)}</strong>
                      </div>
                      <div className="text-[11px] text-zinc-700 tabular-nums">
                        Sekolah: <strong className="text-zinc-950">{zone.schools}</strong> · RS terdekat:{" "}
                        <strong className="text-zinc-950">{zone.nearest_hospital_km} km</strong>
                      </div>
                      {(zone.pvmbg_gm_label ||
                        zone.pvmbg_eq_class ||
                        zone.pvmbg_volcano_name) && (
                        <div className="pt-1 mt-1 border-t border-zinc-200 space-y-0.5 text-[11px]">
                          <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                            Zonasi Resmi PVMBG
                          </div>
                          {zone.pvmbg_gm_label && (
                            <div className="text-zinc-700">
                              Gerakan Tanah:{" "}
                              <strong className="text-zinc-950">{zone.pvmbg_gm_label}</strong>
                            </div>
                          )}
                          {zone.pvmbg_eq_class && (
                            <div className="text-zinc-700">
                              KRB Gempa:{" "}
                              <strong className="text-zinc-950">
                                {formatShortEqClass(zone.pvmbg_eq_class)}
                              </strong>
                            </div>
                          )}
                          {zone.pvmbg_volcano_name &&
                            zone.pvmbg_volcano_krb > 0 && (
                              <div className="text-red-700 font-semibold">
                                Gunung Api: G. {zone.pvmbg_volcano_name} (KRB{" "}
                                {zone.pvmbg_volcano_krb})
                              </div>
                            )}
                        </div>
                      )}
                      <div className="text-[10px] text-zinc-500 pt-0.5">
                        Klik sel untuk buka detail &amp; checklist di panel kanan
                      </div>
                    </div>
                  </Tooltip>
                </Rectangle>
              );
            })}

          {/* Layer 3: Titik 45 Rumah Sakit Rujukan Kab. Bogor */}
          {hasBogorData &&
            showHospitals &&
            hospitals.map((h) => (
              <CircleMarker
                key={h.id}
                center={[h.lat, h.lon]}
                radius={4.5}
                pathOptions={{
                  color: "#ffffff",
                  weight: 1.5,
                  fillColor: "#0284c7",
                  fillOpacity: 0.95,
                }}
              >
                <Tooltip direction="top" offset={[0, -4]} opacity={0.97}>
                  <div className="text-xs text-slate-900">
                    <div className="font-bold text-sky-900">{h.name}</div>
                    <div className="text-[11px] text-slate-600">
                      RS Rujukan · Kec. {h.district || "Kab. Bogor"}
                    </div>
                  </div>
                </Tooltip>
              </CircleMarker>
            ))}

          {/* Layer 3b: Titik 135 Kantor Pemerintahan / Posko Koordinasi Kab. Bogor */}
          {hasBogorData &&
            showGovernments &&
            governments.map((g) => (
              <CircleMarker
                key={g.id}
                center={[g.lat, g.lon]}
                radius={3.8}
                pathOptions={{
                  color: "#ffffff",
                  weight: 1.2,
                  fillColor: "#0f766e",
                  fillOpacity: 0.9,
                }}
              >
                <Tooltip direction="top" offset={[0, -4]} opacity={0.97}>
                  <div className="text-xs text-slate-900">
                    <div className="font-bold text-teal-900">{g.name}</div>
                    <div className="text-[11px] text-slate-600">
                      Kantor Pemda · Kec. {g.district || "Kab. Bogor"}
                    </div>
                  </div>
                </Tooltip>
              </CircleMarker>
            ))}

          {/* Layer 3c: Marker Puncak Gunung Api Aktif Perbatasan Kab. Bogor (G. Salak & G. Gede) */}
          {hazardLayerMode === "volcano" &&
            volcanoVars
              .filter((v) => v.is_bogor_border)
              .map((v) => {
                const ga = v.gunung_api || {};
                const lt = v.laporan_terakhir || {};
                const lat = Number(ga.koordinat?.latitude);
                const lon = Number(ga.koordinat?.longitude);
                if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
                return (
                  <CircleMarker
                    key={ga.code}
                    center={[lat, lon]}
                    radius={9}
                    pathOptions={{
                      color: "#ffffff",
                      weight: 2.5,
                      fillColor: "#b91c1c",
                      fillOpacity: 0.95,
                    }}
                    eventHandlers={{
                      click: (e) => {
                        L.DomEvent.stopPropagation(e);
                        onSelectVolcanoVar?.(v);
                      },
                    }}
                  >
                    <Tooltip direction="top" offset={[0, -8]} opacity={0.98}>
                      <div className="text-xs text-zinc-900 space-y-0.5 min-w-[180px]">
                        <div className="font-bold text-red-800">
                          Puncak G. {ga.nama} ({ga.elevation} mdpl)
                        </div>
                        <div className="text-[11px] font-semibold text-zinc-800">
                          Status PVMBG: {ga.status_label}
                        </div>
                        <div className="text-[10px] text-zinc-500 tabular-nums">
                          VAR Terbaru: {lt.tanggal || "-"} · Klik untuk simulasi
                        </div>
                      </div>
                    </Tooltip>
                  </CircleMarker>
                );
              })}

          {/* Layer 4a: Lingkaran Radius Simulasi Multi-Bencana (Longsor / Gunung Api) */}
          {simulationCircle &&
            Number.isFinite(Number(simulationCircle.lat)) &&
            Number.isFinite(Number(simulationCircle.lon)) &&
            Number.isFinite(Number(simulationCircle.radiusKm)) && (
              <>
                <Circle
                  center={[
                    Number(simulationCircle.lat),
                    Number(simulationCircle.lon),
                  ]}
                  radius={Number(simulationCircle.radiusKm) * 1000}
                  pathOptions={{
                    color: simulationCircle.color || "#d97706",
                    weight: 2.2,
                    dashArray: "6 5",
                    fillColor: simulationCircle.color || "#d97706",
                    fillOpacity: 0.1,
                  }}
                  interactive={false}
                />
                <CircleMarker
                  center={[
                    Number(simulationCircle.lat),
                    Number(simulationCircle.lon),
                  ]}
                  radius={7}
                  pathOptions={{
                    color: "#ffffff",
                    weight: 2.5,
                    fillColor: simulationCircle.color || "#d97706",
                    fillOpacity: 0.96,
                  }}
                  interactive={false}
                />
              </>
            )}

          {/* Layer 4b: Lingkaran Radius Paparan & Titik Gempa (hanya tampil saat simulasi Gempa aktif) */}
          {showEarthquakeOverlay &&
            selectedLocation &&
            exposureRadiusMeters &&
            Number.isFinite(Number(selectedLocation.latitude)) &&
            Number.isFinite(Number(selectedLocation.longitude)) && (
              <Circle
                center={[
                  Number(selectedLocation.latitude),
                  Number(selectedLocation.longitude),
                ]}
                radius={exposureRadiusMeters}
                pathOptions={{
                  color: "#be123c",
                  weight: 2,
                  dashArray: "6 6",
                  fillColor: "#f43f5e",
                  fillOpacity: 0.08,
                }}
                interactive={false}
              />
            )}

          {showEarthquakeOverlay &&
            plottableRecords.map((eq) => {
              const analysis = eq.preparedness_analysis;
              const isSelected = eq.id === selectedLocationId;
              const isAnomaly = Boolean(eq.is_anomaly || analysis?.is_anomaly);
              const baseRadius = computeProportionalRadius(eq, minMag, maxMag);

              return (
                <React.Fragment key={eq.id}>
                  {/* Halo elegan untuk kejadian anomali geofisika (is_anomaly) */}
                  {isAnomaly && (
                    <CircleMarker
                      center={[Number(eq.latitude), Number(eq.longitude)]}
                      radius={baseRadius + 6}
                      pathOptions={{
                        color: "#dc2626",
                        weight: 1.75,
                        dashArray: "4 3",
                        fillColor: "#dc2626",
                        fillOpacity: 0.1,
                      }}
                      interactive={false}
                    />
                  )}
                  <CircleMarker
                    center={[Number(eq.latitude), Number(eq.longitude)]}
                    radius={isSelected ? baseRadius + 2 : baseRadius}
                    pathOptions={{
                      color: isSelected
                        ? "#09090b"
                        : isAnomaly
                        ? "#fef08a"
                        : "#ffffff",
                      weight: isSelected ? 3 : 2,
                      fillColor: analysis?.color || "#52525b",
                      fillOpacity: isSelected ? 0.96 : 0.88,
                    }}
                    eventHandlers={{
                      click: (e) => {
                        L.DomEvent.stopPropagation(e);
                        onSelectLocation(eq);
                      },
                    }}
                  >
                    <Tooltip direction="top" offset={[0, -6]} opacity={0.98}>
                      <div className="text-xs text-zinc-900 space-y-0.5 max-w-[250px]">
                        <div className="flex items-start justify-between gap-2">
                          <span className="font-bold leading-snug">
                            {eq.judul || eq.lokasi || "Kejadian Gempa Bumi"}
                          </span>
                          {isAnomaly && (
                            <span className="shrink-0 px-1.5 py-0.5 rounded bg-red-100 text-red-800 border border-red-300 text-[10px] font-bold">
                              Anomali
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-zinc-700 tabular-nums">
                          M <strong>{eq.magnitude ?? "-"} SR</strong> · Kedalaman{" "}
                          <strong>{eq.kedalaman ?? "-"} km</strong>
                        </div>
                        <div className="text-[11px] text-zinc-500 tabular-nums">
                          {formatEventDatetime(eq.local_datetime, eq.time_zone)}
                        </div>
                        {eq.bogor_exposure?.in_bogor_coverage && (
                          <div className="text-[11px] text-emerald-800 font-semibold pt-0.5 tabular-nums">
                            Paparan Bogor ({eq.bogor_exposure.analysis_radius_km}{" "}
                            km): ±
                            {formatNumber(eq.bogor_exposure.exposed_population)}{" "}
                            jiwa
                          </div>
                        )}
                        <div className="text-[10px] text-zinc-500">
                          Klik untuk buka kajian gempa resmi PVMBG
                        </div>
                      </div>
                    </Tooltip>
                  </CircleMarker>
                </React.Fragment>
              );
            })}

          {/* Marker Pin Titik Inspeksi Multi-Bahaya PVMBG */}
          {inspectedPoint && (
            <CircleMarker
              center={[inspectedPoint.lat, inspectedPoint.lng]}
              radius={6.5}
              pathOptions={{
                color: "#ffffff",
                weight: 2.5,
                fillColor: "#09090b",
                fillOpacity: 0.95,
              }}
              interactive={false}
            />
          )}
        </MapContainer>
      </div>

      {/* Legenda Dinamis di Luar Kanvas (tidak menutupi wilayah peta) */}
      <div className="px-4 py-2 border-t border-zinc-200 bg-zinc-50 flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-700">
        <div className="flex flex-wrap items-center gap-3">
          {hasBogorData && showBogorZones && hazardLayerMode === "cluster" && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-slate-800">Klaster ML:</span>
              {bogorZoneClusters.map((zc) => (
                <span
                  key={zc.cluster_id}
                  className="inline-flex items-center gap-1"
                >
                  <span
                    className="h-3 w-3 rounded-sm border shrink-0"
                    style={{
                      backgroundColor: `${zc.fill_color || zc.color}66`,
                      borderColor: zc.color,
                    }}
                  />
                  <span>{zc.zone_code}</span>
                </span>
              ))}
            </div>
          )}

          {hasBogorData &&
            showBogorZones &&
            hazardLayerMode === "landslide" && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-slate-800">
                  Gerakan Tanah:
                </span>
                {[
                  { label: "Tinggi / Alur Rombakan", bg: "#ef4444" },
                  { label: "Menengah", bg: "#f59e0b" },
                  { label: "Rendah", bg: "#84cc16" },
                  { label: "Sangat Rendah", bg: "#22c55e" },
                ].map((item) => (
                  <span
                    key={item.label}
                    className="inline-flex items-center gap-1"
                  >
                    <span
                      className="h-3 w-3 rounded-sm shrink-0"
                      style={{ backgroundColor: item.bg }}
                    />
                    <span>{item.label}</span>
                  </span>
                ))}
              </div>
            )}

          {hasBogorData && showBogorZones && hazardLayerMode === "volcano" && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-slate-800">
                KRB G. Salak &amp; Gede:
              </span>
              {[
                { label: "KRB 3", bg: "#991b1b" },
                { label: "KRB 2", bg: "#ef4444" },
                { label: "KRB 1", bg: "#f97316" },
                { label: "Di luar KRB", bg: "#cbd5e1" },
              ].map((item) => (
                <span
                  key={item.label}
                  className="inline-flex items-center gap-1"
                >
                  <span
                    className="h-3 w-3 rounded-sm shrink-0"
                    style={{ backgroundColor: item.bg }}
                  />
                  <span>{item.label}</span>
                </span>
              ))}
            </div>
          )}

          {hasBogorData &&
            showBogorZones &&
            hazardLayerMode === "earthquake" && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-slate-800">KRB Gempa:</span>
                {[
                  { label: "Tinggi", bg: "#ef4444" },
                  { label: "Menengah", bg: "#fbbf24" },
                  { label: "Rendah", bg: "#22c55e" },
                ].map((item) => (
                  <span
                    key={item.label}
                    className="inline-flex items-center gap-1"
                  >
                    <span
                      className="h-3 w-3 rounded-sm shrink-0"
                      style={{ backgroundColor: item.bg }}
                    />
                    <span>{item.label}</span>
                  </span>
                ))}
              </div>
            )}
        </div>

        <span className="text-[11px] text-slate-600">
          {selectedDistrict
            ? `Menyorot Kec. ${selectedDistrict}`
            : "Klik titik mana saja di peta untuk cek zonasi PVMBG."}
        </span>
      </div>
    </div>
  );
}
