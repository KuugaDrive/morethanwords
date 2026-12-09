import React, { useMemo } from "react";
import { CircleMarker, MapContainer, TileLayer, Tooltip } from "react-leaflet";
import { MapPin } from "lucide-react";

const INDONESIA_CENTER = [-2.5, 118.0];
const DEFAULT_ZOOM = 5;

function computeProportionalRadius(volcano, maxEvents, maxHeight) {
  const events = Math.max(0, Number(volcano?.event_count_30d) || 0);
  const height = Math.max(0, Number(volcano?.max_column_height_m) || 0);

  const normEvents = maxEvents > 0 ? events / maxEvents : 0;
  const normHeight = maxHeight > 0 ? height / maxHeight : 0;
  const combinedRatio = Math.min(1, Math.max(0, (normEvents + normHeight) / 2));

  // Rentang radius 7px (aktivitas terendah) sampai 18px (aktivitas tertinggi)
  return Math.round(7 + Math.sqrt(combinedRatio) * 11);
}

export default function IndonesiaClusterMap({
  allRecords,
  visibleRecords,
  clusterSummary,
  selectedLocationId,
  onSelectLocation,
  activeClusterFilter,
}) {
  const { maxEvents, maxHeight } = useMemo(() => {
    let highestEvents = 0;
    let highestHeight = 0;
    for (const item of allRecords) {
      const ev = Number(item?.event_count_30d) || 0;
      const ht = Number(item?.max_column_height_m) || 0;
      if (ev > highestEvents) highestEvents = ev;
      if (ht > highestHeight) highestHeight = ht;
    }
    return { maxEvents: highestEvents, maxHeight: highestHeight };
  }, [allRecords]);

  return (
    <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden flex flex-col">
      {/* Header Peta */}
      <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-white">
        <div className="flex items-center gap-2">
          <MapPin className="h-4 w-4 text-emerald-700 shrink-0" />
          <h2 className="text-sm font-bold text-slate-900">
            Peta Interaktif Sebaran Klaster Indonesia
          </h2>
        </div>

        <div className="text-xs text-slate-600">
          Menampilkan{" "}
          <strong className="text-slate-900">{visibleRecords.length}</strong>{" "}
          {activeClusterFilter !== null ? "lokasi terfilter" : "lokasi"} · Klik
          titik untuk detail
        </div>
      </div>

      {/* Kanvas Leaflet + OpenStreetMap */}
      <div className="h-[420px] sm:h-[500px] lg:h-[560px] w-full relative bg-slate-100">
        <MapContainer
          center={INDONESIA_CENTER}
          zoom={DEFAULT_ZOOM}
          minZoom={4}
          maxZoom={13}
          scrollWheelZoom
          className="h-full w-full"
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />

          {visibleRecords.map((volcano) => {
            const analysis = volcano.preparedness_analysis;
            const isSelected = volcano.id === selectedLocationId;
            const baseRadius = computeProportionalRadius(
              volcano,
              maxEvents,
              maxHeight
            );

            return (
              <CircleMarker
                key={volcano.id}
                center={[volcano.latitude, volcano.longitude]}
                radius={isSelected ? baseRadius + 2 : baseRadius}
                pathOptions={{
                  color: isSelected ? "#0f172a" : "#ffffff",
                  weight: isSelected ? 3 : 2,
                  fillColor: analysis?.color || "#475569",
                  fillOpacity: isSelected ? 0.95 : 0.82,
                }}
                eventHandlers={{
                  click: () => onSelectLocation(volcano),
                }}
              >
                <Tooltip direction="top" offset={[0, -6]} opacity={0.96}>
                  <div className="text-xs text-slate-900 space-y-0.5">
                    <div className="font-bold">{volcano.name}</div>
                    <div className="text-[11px] text-slate-600">
                      Status Resmi: {volcano.official_status}
                    </div>
                    <div className="text-[11px] font-semibold">
                      Klaster: {analysis?.profile_code} ({volcano.event_count_30d}{" "}
                      kejadian/30h)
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
          <span className="font-semibold text-slate-800">Legenda Warna:</span>
          {clusterSummary.map((cluster) => (
            <span key={cluster.cluster_id} className="inline-flex items-center gap-1.5">
              <span
                className="h-3 w-3 rounded-full border border-white shadow-sm shrink-0"
                style={{ backgroundColor: cluster.color }}
              />
              <span>{cluster.profile_code}</span>
            </span>
          ))}
        </div>
        <span className="text-[11px] text-slate-600">
          Ukuran lingkaran proporsional terhadap jumlah kejadian 30 hari &amp; tinggi
          kolom letusan.
        </span>
      </div>
    </div>
  );
}
