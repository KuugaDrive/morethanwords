import React, { useEffect, useMemo } from "react";
import {
  CircleMarker,
  MapContainer,
  TileLayer,
  Tooltip,
  useMap,
} from "react-leaflet";
import { MapPin } from "lucide-react";
import { formatEventDatetime } from "../utils/formatters";

const INDONESIA_CENTER = [-2.5, 118.0];
const DEFAULT_ZOOM = 5;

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

function MapViewportController({ records }) {
  const map = useMap();

  useEffect(() => {
    if (!records || records.length === 0) {
      map.setView(INDONESIA_CENTER, DEFAULT_ZOOM, { animate: true });
      return;
    }

    if (records.length === 1) {
      const only = records[0];
      map.setView([Number(only.latitude), Number(only.longitude)], 9, {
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
  }, [map, records]);

  return null;
}

export default function IndonesiaClusterMap({
  allRecords,
  visibleRecords,
  clusterSummary,
  selectedLocationId,
  onSelectLocation,
  activeClusterFilter,
  appliedSearch,
}) {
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

  return (
    <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden flex flex-col">
      {/* Header Peta */}
      <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-white">
        <div className="flex items-center gap-2">
          <MapPin className="h-4 w-4 text-emerald-700 shrink-0" />
          <h2 className="text-sm font-bold text-slate-900">
            Peta Interaktif Sebaran Klaster Gempa Bumi
            {appliedSearch ? ` — ${appliedSearch}` : " Indonesia"}
          </h2>
        </div>

        <div className="text-xs text-slate-600">
          Menampilkan{" "}
          <strong className="text-slate-900">{plottableRecords.length}</strong>{" "}
          {activeClusterFilter !== null ? "kejadian terfilter" : "kejadian"} · Klik
          titik untuk detail
        </div>
      </div>

      {/* Kanvas Leaflet + OpenStreetMap */}
      <div className="h-[420px] sm:h-[500px] lg:h-[580px] w-full relative bg-slate-100">
        <MapContainer
          center={INDONESIA_CENTER}
          zoom={DEFAULT_ZOOM}
          minZoom={4}
          maxZoom={14}
          scrollWheelZoom
          className="h-full w-full"
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />

          <MapViewportController records={plottableRecords} />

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
                  fillOpacity: isSelected ? 0.95 : 0.82,
                }}
                eventHandlers={{
                  click: () => onSelectLocation(eq),
                }}
              >
                <Tooltip direction="top" offset={[0, -6]} opacity={0.97}>
                  <div className="text-xs text-slate-900 space-y-0.5 max-w-[240px]">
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
                    <div className="text-[11px] text-slate-700">
                      Potensi Tsunami:{" "}
                      <strong
                        className={
                          eq.berpotensi_tsunami ? "text-red-700" : "text-slate-800"
                        }
                      >
                        {eq.berpotensi_tsunami
                          ? "Berpotensi Tsunami"
                          : "Tidak Berpotensi Tsunami"}
                      </strong>
                    </div>
                    <div className="text-[11px] font-semibold">
                      Klaster ML: {analysis?.profile_code}
                    </div>
                  </div>
                </Tooltip>
              </CircleMarker>
            );
          })}
        </MapContainer>
      </div>

      {/* Legenda Peta Ramah Masyarakat Awam */}
      <div className="px-4 py-2.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700">
        <div className="flex flex-wrap items-center gap-3">
          <span className="font-semibold text-slate-800">Legenda Klaster:</span>
          {clusterSummary.map((cluster) => (
            <span
              key={cluster.cluster_id}
              className="inline-flex items-center gap-1.5"
            >
              <span
                className="h-3 w-3 rounded-full border border-white shadow-sm shrink-0"
                style={{ backgroundColor: cluster.color }}
              />
              <span>{cluster.profile_code}</span>
            </span>
          ))}
        </div>
        <span className="text-[11px] text-slate-600">
          Ukuran lingkaran proporsional terhadap magnitudo (SR) &amp; kedalaman
          dangkal.
        </span>
      </div>
    </div>
  );
}
