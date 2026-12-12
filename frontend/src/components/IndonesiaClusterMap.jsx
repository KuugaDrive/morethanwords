import React, { useEffect, useMemo, useState } from "react";
import {
  Circle,
  CircleMarker,
  GeoJSON,
  MapContainer,
  Rectangle,
  TileLayer,
  Tooltip,
  useMap,
} from "react-leaflet";
import { Hospital, Layers, MapPin, Radar, Shield } from "lucide-react";
import { formatEventDatetime } from "../utils/formatters";

const INDONESIA_CENTER = [-2.5, 118.0];
const DEFAULT_ZOOM = 5;
const BOGOR_CENTER = [-6.54, 106.85];
const BOGOR_ZOOM = 10;

function formatNumber(val) {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return "-";
  return new Intl.NumberFormat("id-ID").format(Math.round(Number(val)));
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

function MapViewportController({
  records,
  hasBogorData,
  appliedSearch,
  focusBogorTick,
  selectedDistrictZones,
}) {
  const map = useMap();

  // Fokus paksa ke Kab. Bogor saat tombol ditekan atau kecamatan dipilih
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
    const isBogorSearch =
      typeof appliedSearch === "string" &&
      appliedSearch.toLowerCase().includes("bogor");

    if (!records || records.length === 0) {
      if (hasBogorData && (isBogorSearch || !appliedSearch)) {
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
  }, [map, records, hasBogorData, appliedSearch]);

  return null;
}

export default function IndonesiaClusterMap({
  allRecords,
  visibleRecords,
  clusterSummary,
  selectedLocation,
  selectedLocationId,
  onSelectLocation,
  activeClusterFilter,
  appliedSearch,
  bogorData,
  activeBogorZoneCluster,
  selectedDistrict,
  selectedExposure,
  focusBogorTick,
}) {
  const [showBoundary, setShowBoundary] = useState(true);
  const [showBogorZones, setShowBogorZones] = useState(true);
  const [showHospitals, setShowHospitals] = useState(false);
  const [showExposureRing, setShowExposureRing] = useState(true);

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
  }, [bogorData, activeBogorZoneCluster, selectedDistrict]);

  const selectedDistrictZones = useMemo(() => {
    if (!selectedDistrict || !bogorData?.zones) return null;
    return bogorData.zones.filter((z) => z.district === selectedDistrict);
  }, [bogorData, selectedDistrict]);

  const hospitals = bogorData?.facilities?.hospitals ?? [];
  const bogorZoneClusters = bogorData?.zone_clusters ?? [];
  const hasBogorData = Boolean(bogorData?.available);

  const exposureRadiusMeters =
    selectedExposure?.in_bogor_coverage && selectedExposure?.analysis_radius_km
      ? Number(selectedExposure.analysis_radius_km) * 1000
      : null;

  return (
    <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden flex flex-col">
      {/* Header Peta + Kontrol Layer Kab. Bogor */}
      <div className="px-4 py-3 border-b border-slate-200 flex flex-col gap-2.5 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <MapPin className="h-4 w-4 text-emerald-700 shrink-0" />
            <h2 className="text-sm font-bold text-slate-900">
              Peta Interaktif Gempa MAGMA &amp; Zona Kesiapsiagaan
              {appliedSearch ? ` — ${appliedSearch}` : " Indonesia"}
            </h2>
          </div>

          <div className="text-xs text-slate-600">
            <strong className="text-slate-900">{plottableRecords.length}</strong>{" "}
            gempa
            {hasBogorData && showBogorZones && (
              <>
                {" · "}
                <strong className="text-emerald-800">
                  {visibleBogorZones.length}
                </strong>{" "}
                zona Kab. Bogor
              </>
            )}
          </div>
        </div>

        {/* Toggle Layer Spasial Kabupaten Bogor (data-maben) */}
        {hasBogorData && (
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="font-semibold text-slate-500 mr-1">
              Layer Kab. Bogor:
            </span>

            <button
              type="button"
              onClick={() => setShowBoundary((v) => !v)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border font-semibold transition-colors ${
                showBoundary
                  ? "bg-slate-900 text-white border-slate-900"
                  : "bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100"
              }`}
            >
              <Shield className="h-3 w-3" />
              <span>Batas Wilayah</span>
            </button>

            <button
              type="button"
              onClick={() => setShowBogorZones((v) => !v)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border font-semibold transition-colors ${
                showBogorZones
                  ? "bg-emerald-700 text-white border-emerald-700"
                  : "bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100"
              }`}
            >
              <Layers className="h-3 w-3" />
              <span>Klaster Zona ({visibleBogorZones.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setShowHospitals((v) => !v)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border font-semibold transition-colors ${
                showHospitals
                  ? "bg-sky-700 text-white border-sky-700"
                  : "bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100"
              }`}
            >
              <Hospital className="h-3 w-3" />
              <span>RS Rujukan ({hospitals.length})</span>
            </button>

            {exposureRadiusMeters && (
              <button
                type="button"
                onClick={() => setShowExposureRing((v) => !v)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border font-semibold transition-colors ${
                  showExposureRing
                    ? "bg-rose-700 text-white border-rose-700"
                    : "bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100"
                }`}
              >
                <Radar className="h-3 w-3" />
                <span>Radius Paparan ({selectedExposure.analysis_radius_km} km)</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Kanvas Leaflet + OpenStreetMap */}
      <div className="h-[440px] sm:h-[520px] lg:h-[600px] w-full relative bg-slate-100">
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

          <MapViewportController
            records={plottableRecords}
            hasBogorData={hasBogorData}
            appliedSearch={appliedSearch}
            focusBogorTick={focusBogorTick}
            selectedDistrictZones={selectedDistrictZones}
          />

          {/* Layer 1: Batas Administrasi Kabupaten Bogor (KAB_Bogor.geojson) */}
          {hasBogorData && showBoundary && bogorData?.boundary && (
            <GeoJSON
              key="bogor-boundary"
              data={bogorData.boundary}
              style={{
                color: "#0f172a",
                weight: 2.2,
                dashArray: "6 4",
                fillColor: "#0f172a",
                fillOpacity: 0.03,
              }}
              interactive={false}
            />
          )}

          {/* Layer 2: Choropleth 812 Grid Klaster Zona Kesiapsiagaan Kab. Bogor */}
          {hasBogorData &&
            showBogorZones &&
            visibleBogorZones.map((zone) => (
              <Rectangle
                key={zone.id}
                bounds={[
                  [zone.bounds[0], zone.bounds[1]],
                  [zone.bounds[2], zone.bounds[3]],
                ]}
                pathOptions={{
                  color: zone.color,
                  weight: selectedDistrict === zone.district ? 1.5 : 0.4,
                  opacity: selectedDistrict === zone.district ? 0.9 : 0.45,
                  fillColor: zone.fill_color || zone.color,
                  fillOpacity: selectedDistrict === zone.district ? 0.5 : 0.34,
                }}
              >
                <Tooltip sticky direction="top" opacity={0.97}>
                  <div className="text-xs text-slate-900 space-y-0.5 min-w-[185px]">
                    <div className="flex items-center justify-between gap-2 font-bold">
                      <span>Kec. {zone.district}</span>
                      <span
                        className="px-1.5 py-0.5 rounded text-[10px] font-extrabold text-white"
                        style={{ backgroundColor: zone.color }}
                      >
                        {zone.zone_code}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-700">
                      Penduduk: <strong>{formatNumber(zone.population)} jiwa</strong>
                    </div>
                    <div className="text-[11px] text-slate-700">
                      Bangunan: <strong>{formatNumber(zone.building_count)} unit</strong>
                    </div>
                    <div className="text-[11px] text-slate-700">
                      Sekolah: <strong>{zone.schools}</strong> · RS di sel:{" "}
                      <strong>{zone.hospitals}</strong>
                    </div>
                    <div className="text-[11px] text-slate-600">
                      RS terdekat: <strong>{zone.nearest_hospital_km} km</strong>{" "}
                      ({zone.nearest_hospital_name || "-"})
                    </div>
                  </div>
                </Tooltip>
              </Rectangle>
            ))}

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

          {/* Layer 4: Lingkaran Radius Paparan Gempa Terpilih */}
          {showExposureRing &&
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
                  fillOpacity: 0.09,
                }}
                interactive={false}
              />
            )}

          {/* Layer 5: Marker Episenter Gempa Bumi Resmi MAGMA */}
          {plottableRecords.map((eq) => {
            const analysis = eq.preparedness_analysis;
            const isSelected = eq.id === selectedLocationId;
            const baseRadius = computeProportionalRadius(eq, minMag, maxMag);

            return (
              <CircleMarker
                key={eq.id}
                center={[Number(eq.latitude), Number(eq.longitude)]}
                radius={isSelected ? baseRadius + 2 : baseRadius}
                pathOptions={{
                  color: isSelected ? "#0f172a" : "#ffffff",
                  weight: isSelected ? 3 : 2,
                  fillColor: analysis?.color || "#475569",
                  fillOpacity: isSelected ? 0.95 : 0.85,
                }}
                eventHandlers={{
                  click: () => onSelectLocation(eq),
                }}
              >
                <Tooltip direction="top" offset={[0, -6]} opacity={0.97}>
                  <div className="text-xs text-slate-900 space-y-0.5 max-w-[250px]">
                    <div className="font-bold leading-snug">
                      {eq.judul || eq.lokasi || "Kejadian Gempa Bumi"}
                    </div>
                    <div className="text-[11px] text-slate-700">
                      M <strong>{eq.magnitude ?? "-"} SR</strong> · Kedalaman{" "}
                      <strong>{eq.kedalaman ?? "-"} km</strong>
                    </div>
                    <div className="text-[11px] text-slate-600">
                      {formatEventDatetime(eq.local_datetime, eq.time_zone)}
                    </div>
                    {eq.bogor_exposure?.in_bogor_coverage && (
                      <div className="text-[11px] text-emerald-800 font-semibold pt-0.5">
                        Paparan Bogor ({eq.bogor_exposure.analysis_radius_km} km): ±
                        {formatNumber(eq.bogor_exposure.exposed_population)} jiwa
                      </div>
                    )}
                    <div className="text-[11px] font-semibold">
                      Klaster Gempa: {analysis?.profile_code}
                    </div>
                  </div>
                </Tooltip>
              </CircleMarker>
            );
          })}
        </MapContainer>
      </div>

      {/* Legenda Peta Gabungan (Klaster Gempa + Klaster Zona Bogor) */}
      <div className="px-4 py-2.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700">
        <div className="flex flex-wrap items-center gap-3">
          {clusterSummary.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-slate-800">Gempa:</span>
              {clusterSummary.map((cluster) => (
                <span
                  key={cluster.cluster_id}
                  className="inline-flex items-center gap-1"
                >
                  <span
                    className="h-3 w-3 rounded-full border border-white shadow-sm shrink-0"
                    style={{ backgroundColor: cluster.color }}
                  />
                  <span>{cluster.profile_code}</span>
                </span>
              ))}
            </div>
          )}

          {hasBogorData && showBogorZones && bogorZoneClusters.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-slate-800">Zona Bogor:</span>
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
        </div>

        <span className="text-[11px] text-slate-600">
          {selectedDistrict
            ? `Menyorot Kec. ${selectedDistrict}`
            : "Arahkan kursor ke grid/titik untuk detail."}
        </span>
      </div>
    </div>
  );
}
