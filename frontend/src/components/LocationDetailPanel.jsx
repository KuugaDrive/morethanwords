import React, { useEffect, useState } from "react";
import {
  BarChart3,
  BookOpen,
  Building2,
  CheckCircle2,
  CheckSquare,
  Clock,
  Compass,
  ExternalLink,
  FileText,
  Gauge,
  GraduationCap,
  Hospital,
  Landmark,
  MapPin,
  Radar,
  RotateCcw,
  ShieldCheck,
  Users,
  Waves,
  X,
} from "lucide-react";
import {
  formatEventDatetime,
  formatWibTimestamp,
  isSafeExternalUrl,
  loadLocationChecklist,
  saveLocationChecklist,
} from "../utils/formatters";

const EXPOSURE_RADII_KM = [10, 15, 25, 40, 50];

function formatNumber(val) {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return "-";
  return new Intl.NumberFormat("id-ID").format(Math.round(Number(val)));
}

function DetailBody({
  location,
  meta,
  exposure,
  exposureLoading,
  onChangeExposureRadius,
  onClose,
  showCloseButton,
}) {
  const [checkedMap, setCheckedMap] = useState({});

  const locationId = location?.id;
  const checklistItems = location?.preparedness_analysis?.community_checklist ?? [];
  const educationItems = location?.preparedness_analysis?.education_focus ?? [];
  const analysis = location?.preparedness_analysis;
  const isAnomaly = Boolean(location?.is_anomaly || analysis?.is_anomaly);
  const similarEvents =
    location?.similar_events ?? analysis?.similar_events ?? [];

  // Muat status checklist dari localStorage setiap kali kejadian/lokasi berubah
  useEffect(() => {
    if (!locationId) {
      setCheckedMap({});
      return;
    }
    setCheckedMap(loadLocationChecklist(locationId));
  }, [locationId]);

  const handleToggleItem = (itemText) => {
    if (!locationId) return;
    setCheckedMap((prev) => {
      const next = { ...prev, [itemText]: !prev[itemText] };
      saveLocationChecklist(locationId, next);
      return next;
    });
  };

  const handleResetChecklist = () => {
    if (!locationId) return;
    setCheckedMap({});
    saveLocationChecklist(locationId, {});
  };

  if (!location) {
    return (
      <div className="h-full min-h-[340px] flex flex-col items-center justify-center text-center p-6 text-slate-600">
        <MapPin className="h-10 w-10 text-slate-300 mb-3" />
        <p className="text-sm font-semibold text-slate-800">
          Belum ada kejadian gempa yang dipilih
        </p>
        <p className="text-xs text-slate-600 mt-1 max-w-xs">
          Klik salah satu titik episenter pada peta Indonesia atau pilih baris di
          tabel untuk melihat data resmi MAGMA dan panduan kesiapsiagaan.
        </p>
      </div>
    );
  }

  const completedCount = checklistItems.filter((item) => Boolean(checkedMap[item])).length;
  const totalChecklist = checklistItems.length;
  const progressPct =
    totalChecklist > 0 ? Math.round((completedCount / totalChecklist) * 100) : 0;

  const tsunamiKnown = typeof location.berpotensi_tsunami === "boolean";
  const isTsunamiPotential = location.berpotensi_tsunami === true;
  const intensityLabel =
    location.intensitas && String(location.intensitas).trim()
      ? location.intensitas
      : "Belum dilaporkan";
  const officialShareUrl = isSafeExternalUrl(location?.share?.url)
    ? location.share.url
    : null;
  const rekomendasiLines = (location.rekomendasi_text || "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  const deskripsiText = (location.deskripsi_text || "").trim();

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* Header Panel Detail */}
      <div className="px-4 py-3 border-b border-zinc-200 bg-white flex items-start justify-between gap-3 sticky top-0 z-10">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-zinc-500">
              Detail Kejadian Gempa Bumi
            </span>
            {isAnomaly && (
              <span className="px-1.5 py-0.5 rounded bg-red-100 text-red-800 border border-red-300 text-[10px] font-bold">
                Anomali
              </span>
            )}
          </div>
          <h2 className="text-sm font-bold tracking-tight text-zinc-950 leading-snug mt-0.5">
            {location.judul || location.lokasi || "Kajian Gempa Bumi"}
          </h2>
        </div>

        {showCloseButton && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup panel detail"
            className="p-1.5 rounded-md text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 transition-colors shrink-0"
          >
            <X className="h-5 w-5" />
          </button>
        )}
      </div>

      {/* Konten Scrollable: Pemisahan Tegas Bagian A (Resmi) vs Bagian B (Analitik) */}
      <div className="p-4 space-y-4 overflow-y-auto civic-scroll flex-1 min-h-0">
        {/* BAGIAN A: DATA RESMI MAGMA INDONESIA */}
        <section
          aria-label="Bagian A: Data Resmi MAGMA Indonesia"
          className="rounded-lg border border-zinc-300 border-l-4 border-l-zinc-900 bg-zinc-50/90 p-3.5 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-zinc-200">
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-zinc-900 text-white">
                Bagian A
              </span>
              <ShieldCheck className="h-4 w-4 text-zinc-800 shrink-0" />
              <h3 className="text-xs font-bold uppercase tracking-wide text-zinc-950">
                Data Resmi MAGMA
              </h3>
            </div>
            <span className="text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded bg-white border border-zinc-300 text-zinc-700">
              Apa Adanya · PVMBG
            </span>
          </div>

          {/* Badge Status Potensi Tsunami (apa adanya dari field berpotensi_tsunami) */}
          <div
            className={`rounded-md border px-3 py-2 flex items-center justify-between gap-2 text-xs ${
              isTsunamiPotential
                ? "bg-red-50 border-red-300 text-red-950"
                : "bg-white border-zinc-200 text-zinc-800"
            }`}
          >
            <span className="inline-flex items-center gap-1.5 font-semibold">
              <Waves
                className={`h-4 w-4 shrink-0 ${
                  isTsunamiPotential ? "text-red-600" : "text-zinc-500"
                }`}
              />
              <span>Potensi Tsunami</span>
            </span>
            <span
              className={`font-bold px-2 py-0.5 rounded text-[11px] ${
                !tsunamiKnown
                  ? "bg-zinc-100 text-zinc-700"
                  : isTsunamiPotential
                  ? "bg-red-600 text-white"
                  : "bg-zinc-100 text-zinc-800 border border-zinc-300"
              }`}
            >
              {!tsunamiKnown
                ? "Belum dilaporkan"
                : isTsunamiPotential
                ? "Berpotensi Tsunami"
                : "Tidak Berpotensi"}
            </span>
          </div>

          {/* Atribut Resmi Kejadian Gempa */}
          <dl className="grid grid-cols-2 gap-2 text-xs tabular-nums">
            <div className="bg-white rounded-md border border-zinc-200 p-2.5 col-span-2">
              <dt className="text-[11px] text-zinc-500 font-medium">Waktu Kejadian</dt>
              <dd className="mt-0.5 font-semibold text-zinc-950">
                {formatEventDatetime(location.local_datetime, location.time_zone)}
              </dd>
            </div>

            <div className="bg-white rounded-md border border-zinc-200 p-2.5">
              <dt className="text-[11px] text-zinc-500 font-medium">Magnitudo</dt>
              <dd className="mt-0.5 text-base font-bold tracking-tight text-zinc-950">
                {location.magnitude ?? "-"} <span className="text-xs font-semibold text-zinc-500">SR</span>
              </dd>
            </div>

            <div className="bg-white rounded-md border border-zinc-200 p-2.5">
              <dt className="text-[11px] text-zinc-500 font-medium">Kedalaman</dt>
              <dd className="mt-0.5 text-base font-bold tracking-tight text-zinc-950">
                {location.kedalaman ?? "-"} <span className="text-xs font-semibold text-zinc-500">km</span>
              </dd>
            </div>

            <div className="bg-white rounded-md border border-zinc-200 p-2.5 col-span-2">
              <dt className="text-[11px] text-zinc-500 font-medium">Lokasi &amp; Kota Terdekat</dt>
              <dd className="mt-0.5 font-semibold text-zinc-950">
                {location.lokasi || "-"}
              </dd>
              {location.kota_terdekat && (
                <dd className="mt-0.5 text-[11px] text-zinc-600">
                  {location.kota_terdekat}
                </dd>
              )}
            </div>

            <div className="bg-white rounded-md border border-zinc-200 p-2.5">
              <dt className="text-[11px] text-zinc-500 font-medium flex items-center gap-1">
                <Gauge className="h-3 w-3" />
                <span>Intensitas</span>
              </dt>
              <dd className="mt-0.5 font-semibold text-zinc-950">{intensityLabel}</dd>
            </div>

            <div className="bg-white rounded-md border border-zinc-200 p-2.5">
              <dt className="text-[11px] text-zinc-500 font-medium flex items-center gap-1">
                <Compass className="h-3 w-3" />
                <span>Koordinat</span>
              </dt>
              <dd className="mt-0.5 font-mono text-[11px] font-semibold text-zinc-900">
                {location.latitude}, {location.longitude}
              </dd>
            </div>
          </dl>

          {/* Deskripsi Ringkas (jika tersedia) */}
          {deskripsiText && (
            <div className="bg-white rounded-md border border-zinc-200 p-3 space-y-1 text-xs">
              <div className="font-semibold text-zinc-900 flex items-center gap-1.5">
                <FileText className="h-3.5 w-3.5 text-zinc-500 shrink-0" />
                <span>Deskripsi Kajian Resmi</span>
              </div>
              <p className="text-zinc-700 leading-relaxed whitespace-pre-line">
                {deskripsiText}
              </p>
            </div>
          )}

          {/* Rekomendasi Resmi PVMBG (teks bersih anti-XSS dari backend) */}
          <div className="bg-white rounded-md border border-zinc-200 p-3 space-y-1.5 text-xs">
            <div className="font-semibold text-zinc-950">Rekomendasi Resmi PVMBG</div>
            {rekomendasiLines.length > 0 ? (
              <div className="space-y-1 text-zinc-700 leading-relaxed">
                {rekomendasiLines.map((line, idx) => (
                  <p key={idx}>{line}</p>
                ))}
              </div>
            ) : (
              <p className="text-zinc-500 italic">
                Belum terdapat catatan rekomendasi tertulis pada laporan ini.
              </p>
            )}
          </div>

          {/* Tautan Sumber Resmi MAGMA + Stempel Pembaruan */}
          <div className="flex flex-col gap-2 pt-0.5">
            {officialShareUrl && (
              <a
                href={officialShareUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 w-full rounded-md border border-zinc-300 bg-white hover:bg-zinc-100 px-3 py-2 text-xs font-semibold text-zinc-950 transition-colors"
              >
                <span>Buka Kajian Resmi di MAGMA Indonesia</span>
                <ExternalLink className="h-3.5 w-3.5 shrink-0" />
              </a>
            )}

            <div className="flex items-center gap-1.5 text-[11px] text-zinc-500 tabular-nums">
              <Clock className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
              <span>
                Pembaruan cache:{" "}
                <strong className="font-semibold text-zinc-800">
                  {formatWibTimestamp(meta?.last_updated)}
                </strong>
              </span>
            </div>
          </div>
        </section>

        {/* Pemisah Visual Tegas antara Bagian A dan Bagian B */}
        <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.08em] text-zinc-400">
          <span className="h-px flex-1 bg-zinc-200" />
          <span>Pemisah Data Resmi &amp; Analitik</span>
          <span className="h-px flex-1 bg-zinc-200" />
        </div>

        {/* BAGIAN B: ANALITIK KESIAPSIAGAAN GEOCLUSTER-ID */}
        <section
          aria-label="Bagian B: Analitik Kesiapsiagaan GeoCluster-ID"
          className="rounded-lg border border-zinc-200 border-l-4 bg-white p-3.5 space-y-4"
          style={{ borderLeftColor: analysis?.color || "#18181b" }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-zinc-100">
            <div className="flex items-center gap-2">
              <span
                className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded text-white"
                style={{ backgroundColor: analysis?.color || "#18181b" }}
              >
                Bagian B
              </span>
              <BarChart3 className="h-3.5 w-3.5 text-zinc-500 shrink-0" />
              <h3 className="text-xs font-bold uppercase tracking-wide text-zinc-950">
                Analitik GeoCluster-ID
              </h3>
            </div>

            <span
              className="text-[11px] font-bold px-2 py-0.5 rounded"
              style={{
                backgroundColor: `${analysis?.color || "#52525b"}18`,
                color: analysis?.color || "#18181b",
                border: `1px solid ${analysis?.color || "#d4d4d8"}55`,
              }}
            >
              {analysis?.profile_code}
            </span>
          </div>

          {/* Label & Ringkasan Pola Data */}
          <div className="space-y-1">
            <div className="text-sm font-bold tracking-tight text-zinc-950">
              {analysis?.profile_label}
            </div>
            <p className="text-xs text-zinc-600 leading-relaxed">
              {analysis?.summary}
            </p>
          </div>

          {/* Fokus Edukasi (tanpa kotak berlapis) */}
          <div className="space-y-1.5 pt-3 border-t border-zinc-100">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-zinc-500">
              <BookOpen className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
              <span>Fokus Edukasi</span>
            </div>
            <ul className="space-y-1.5 text-xs text-zinc-700 list-disc pl-4 leading-relaxed">
              {educationItems.map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ul>
          </div>

          {/* Kejadian Serupa (Similar Events — tanpa kotak berlapis) */}
          {Array.isArray(similarEvents) && similarEvents.length > 0 && (
            <div className="space-y-2 pt-3 border-t border-zinc-100">
              <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                <span>Kejadian Historis Serupa</span>
                <span className="font-mono font-medium text-zinc-400 tabular-nums">
                  {similarEvents.length} terdekat
                </span>
              </div>
              <ul className="divide-y divide-zinc-100 text-[11px]">
                {similarEvents.map((sim, idx) => (
                  <li
                    key={sim.id || idx}
                    className="py-1.5 first:pt-0 last:pb-0 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-zinc-900 truncate">
                        {sim.judul || sim.lokasi || "Kejadian Serupa"}
                      </div>
                      <div className="text-[10px] text-zinc-500 tabular-nums">
                        M {sim.magnitude ?? "-"} SR · {sim.kedalaman ?? "-"} km
                      </div>
                    </div>
                    {sim.similarity_score !== undefined &&
                      sim.similarity_score !== null && (
                        <span className="shrink-0 font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded bg-zinc-100 text-zinc-700 tabular-nums">
                          {(Number(sim.similarity_score) * 100).toFixed(0)}%
                        </span>
                      )}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Estimasi Keterpaparan Kabupaten Bogor (garis pemisah bersih, ikon netral) */}
          {exposure && exposure.available && (
            <div className="space-y-2.5 pt-3 border-t border-zinc-100">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                  <Radar className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
                  <span>Keterpaparan Kab. Bogor</span>
                </div>
                <span className="text-[10px] font-mono font-semibold text-zinc-600 tabular-nums">
                  Radius {exposure.analysis_radius_km} km
                </span>
              </div>

              {/* Pemilih Radius Analisis Interaktif */}
              <div className="flex flex-wrap items-center gap-1 text-[11px]">
                <span className="text-zinc-500 mr-1">Radius:</span>
                {EXPOSURE_RADII_KM.map((r) => {
                  const active = Math.round(Number(exposure.analysis_radius_km)) === r;
                  return (
                    <button
                      key={r}
                      type="button"
                      disabled={exposureLoading}
                      onClick={() => onChangeExposureRadius && onChangeExposureRadius(r)}
                      className={`px-2 py-0.5 rounded border font-semibold transition-colors cursor-pointer tabular-nums ${
                        active
                          ? "bg-zinc-900 text-white border-zinc-900"
                          : "bg-white text-zinc-700 border-zinc-300 hover:bg-zinc-50"
                      }`}
                    >
                      {r} km
                    </button>
                  );
                })}
              </div>

              {exposureLoading ? (
                <div className="text-xs text-zinc-500 py-2">
                  Menghitung keterpaparan...
                </div>
              ) : exposure.in_bogor_coverage ? (
                <div className="space-y-2.5">
                  <div className="grid grid-cols-2 gap-2 text-xs tabular-nums">
                    <div className="bg-zinc-50/80 rounded-md border border-zinc-200/80 p-2">
                      <div className="flex items-center gap-1 text-[11px] text-zinc-500">
                        <Users className="h-3 w-3 text-zinc-400" />
                        <span>Penduduk</span>
                      </div>
                      <div className="mt-0.5 font-bold text-zinc-950">
                        {formatNumber(exposure.exposed_population)} jiwa
                      </div>
                      <div className="text-[10px] text-zinc-500">
                        {exposure.population_share_pct}% Kab. Bogor
                      </div>
                    </div>

                    <div className="bg-zinc-50/80 rounded-md border border-zinc-200/80 p-2">
                      <div className="flex items-center gap-1 text-[11px] text-zinc-500">
                        <Building2 className="h-3 w-3 text-zinc-400" />
                        <span>Bangunan</span>
                      </div>
                      <div className="mt-0.5 font-bold text-zinc-950">
                        {formatNumber(exposure.exposed_buildings)} unit
                      </div>
                      <div className="text-[10px] text-zinc-500">
                        ±{((exposure.exposed_building_area_m2 || 0) / 1_000_000).toFixed(2)} km²
                      </div>
                    </div>

                    <div className="bg-zinc-50/80 rounded-md border border-zinc-200/80 p-2">
                      <div className="flex items-center gap-1 text-[11px] text-zinc-500">
                        <GraduationCap className="h-3 w-3 text-zinc-400" />
                        <span>Sekolah</span>
                      </div>
                      <div className="mt-0.5 font-bold text-zinc-950">
                        {formatNumber(exposure.exposed_facilities?.schools)} unit
                      </div>
                    </div>

                    <div className="bg-zinc-50/80 rounded-md border border-zinc-200/80 p-2">
                      <div className="flex items-center gap-1 text-[11px] text-zinc-500">
                        <Hospital className="h-3 w-3 text-zinc-400" />
                        <span>RS &amp; Pemda</span>
                      </div>
                      <div className="mt-0.5 font-bold text-zinc-950">
                        {exposure.exposed_facilities?.hospitals ?? 0} RS ·{" "}
                        {exposure.exposed_facilities?.governments ?? 0} Pemda
                      </div>
                    </div>
                  </div>

                  {exposure.affected_districts?.length > 0 && (
                    <div className="space-y-1">
                      <div className="text-[11px] font-semibold text-zinc-600">
                        Kecamatan Teratas:
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {exposure.affected_districts.slice(0, 5).map((d) => (
                          <span
                            key={d.district}
                            className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded bg-zinc-100 text-zinc-800 tabular-nums"
                          >
                            <strong className="font-semibold">{d.district}</strong>
                            <span className="text-zinc-500">
                              {formatNumber(d.population)}
                            </span>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {exposure.nearest_hospitals?.length > 0 && (
                    <div className="space-y-1">
                      <div className="text-[11px] font-semibold text-zinc-600">
                        RS Rujukan Terdekat:
                      </div>
                      <ul className="divide-y divide-zinc-100 text-[11px] text-zinc-700 tabular-nums">
                        {exposure.nearest_hospitals.slice(0, 4).map((h, idx) => (
                          <li
                            key={`${h.name}-${idx}`}
                            className="py-1 flex items-center justify-between gap-2"
                          >
                            <span className="truncate">
                              <strong className="font-medium text-zinc-900">{h.name}</strong>{" "}
                              <span className="text-zinc-400">({h.district})</span>
                            </span>
                            <span className="font-mono text-zinc-600 shrink-0">
                              {h.distance_km} km
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {exposure.nearest_governments?.length > 0 && (
                    <div className="space-y-1">
                      <div className="flex items-center gap-1 text-[11px] font-semibold text-zinc-600">
                        <Landmark className="h-3 w-3 text-zinc-400" />
                        <span>Kantor Pemda Terdekat:</span>
                      </div>
                      <ul className="divide-y divide-zinc-100 text-[11px] text-zinc-700 tabular-nums">
                        {exposure.nearest_governments.slice(0, 2).map((g, idx) => (
                          <li
                            key={`${g.name}-${idx}`}
                            className="py-1 flex items-center justify-between gap-2"
                          >
                            <span className="truncate">
                              {g.name}{" "}
                              <span className="text-zinc-400">({g.district})</span>
                            </span>
                            <span className="font-mono text-zinc-500 shrink-0">
                              {g.distance_km} km
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-xs text-zinc-600 leading-relaxed">
                  {exposure.note ||
                    `Episenter berada ${exposure.min_distance_to_bogor_km} km dari Kabupaten Bogor (di luar radius analisis).`}
                </p>
              )}
            </div>
          )}

          {/* Checklist Kesiapsiagaan Warga (bersih tanpa kotak pastel berlapis) */}
          <div className="space-y-2.5 pt-3 border-t border-zinc-100">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                <CheckSquare className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
                <span>Checklist Kesiapsiagaan</span>
              </div>

              {completedCount > 0 && (
                <button
                  type="button"
                  onClick={handleResetChecklist}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-500 hover:text-zinc-900 transition-colors cursor-pointer"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Reset</span>
                </button>
              )}
            </div>

            <div className="space-y-1 tabular-nums">
              <div className="flex items-center justify-between text-[11px] text-zinc-600">
                <span>
                  {completedCount}/{totalChecklist} langkah selesai
                </span>
                <span className="font-semibold text-zinc-900">{progressPct}%</span>
              </div>
              <div className="h-1 w-full rounded-full bg-zinc-100 overflow-hidden">
                <div
                  className="h-full rounded-full bg-emerald-600 transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              {checklistItems.map((itemText, idx) => {
                const isChecked = Boolean(checkedMap[itemText]);
                return (
                  <label
                    key={`${locationId}-chk-${idx}`}
                    className={`flex items-start gap-2.5 min-h-[40px] px-2.5 py-2 rounded-md border cursor-pointer select-none transition-colors text-xs leading-snug ${
                      isChecked
                        ? "bg-zinc-50 border-zinc-200 text-zinc-500"
                        : "bg-white border-zinc-200 hover:border-zinc-400 text-zinc-800"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => handleToggleItem(itemText)}
                      className="mt-0.5 h-4 w-4 rounded border-zinc-400 text-zinc-900 focus:ring-zinc-900 shrink-0 cursor-pointer"
                    />
                    <span className={isChecked ? "line-through text-zinc-400" : ""}>
                      {itemText}
                    </span>
                  </label>
                );
              })}
            </div>

            <div className="flex items-center gap-1.5 text-[10px] text-zinc-400">
              <CheckCircle2 className="h-3 w-3 shrink-0" />
              <span>Tersimpan otomatis di browser Anda.</span>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

export default function LocationDetailPanel({
  location,
  meta,
  exposure,
  exposureLoading,
  onChangeExposureRadius,
  mobileOpen,
  onCloseMobile,
  inlineOnMobile = false,
  embedded = false,
}) {
  useEffect(() => {
    if (!mobileOpen) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === "Escape") onCloseMobile();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [mobileOpen, onCloseMobile]);

  if (embedded) {
    return (
      <div className="flex flex-col flex-1 min-h-0 overflow-hidden bg-white">
        <DetailBody
          location={location}
          meta={meta}
          exposure={exposure}
          exposureLoading={exposureLoading}
          onChangeExposureRadius={onChangeExposureRadius}
          onClose={onCloseMobile}
          showCloseButton={false}
        />
      </div>
    );
  }

  return (
    <>
      {/* Panel Sisi Kanan (juga tampil inline di mobile jika inlineOnMobile aktif) */}
      <aside
        aria-label="Panel Detail Kejadian Gempa"
        className={`${
          inlineOnMobile ? "flex flex-col" : "hidden lg:flex lg:flex-col"
        } rounded-xl border border-zinc-200/90 bg-white shadow-[0_1px_2px_rgba(9,9,11,0.05)] overflow-hidden h-[600px] lg:h-[670px] min-h-0`}
      >
        <DetailBody
          location={location}
          meta={meta}
          exposure={exposure}
          exposureLoading={exposureLoading}
          onChangeExposureRadius={onChangeExposureRadius}
          onClose={onCloseMobile}
          showCloseButton={false}
        />
      </aside>

      {/* Mobile & Tablet: Modal Overlay saat Marker/Baris Diklik */}
      {!inlineOnMobile && mobileOpen && location && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Detail kesiapsiagaan ${location.judul || location.lokasi}`}
          className="fixed inset-0 z-50 lg:hidden flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-sm p-0 sm:p-4"
          onClick={onCloseMobile}
        >
          <div
            className="w-full sm:max-w-lg max-h-[88vh] rounded-t-2xl sm:rounded-2xl bg-white shadow-2xl border border-slate-200 overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <DetailBody
              location={location}
              meta={meta}
              exposure={exposure}
              exposureLoading={exposureLoading}
              onChangeExposureRadius={onChangeExposureRadius}
              onClose={onCloseMobile}
              showCloseButton
            />
          </div>
        </div>
      )}
    </>
  );
}
