import React, { useEffect, useState } from "react";
import {
  BookOpen,
  CheckCircle2,
  CheckSquare,
  Clock,
  Compass,
  MapPin,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import {
  formatWibTimestamp,
  loadLocationChecklist,
  saveLocationChecklist,
} from "../utils/formatters";

function DetailBody({ location, meta, onClose, showCloseButton }) {
  const [checkedMap, setCheckedMap] = useState({});

  const locationId = location?.id;
  const checklistItems = location?.preparedness_analysis?.community_checklist ?? [];
  const educationItems = location?.preparedness_analysis?.education_focus ?? [];
  const analysis = location?.preparedness_analysis;

  // Muat status checklist dari localStorage setiap kali lokasi berubah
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
      <div className="h-full min-h-[320px] flex flex-col items-center justify-center text-center p-6 text-slate-600">
        <MapPin className="h-10 w-10 text-slate-300 mb-3" />
        <p className="text-sm font-semibold text-slate-800">
          Belum ada lokasi yang dipilih
        </p>
        <p className="text-xs text-slate-600 mt-1 max-w-xs">
          Klik salah satu titik gunung api pada peta Indonesia atau pilih dari
          daftar lokasi untuk melihat data resmi dan panduan kesiapsiagaan.
        </p>
      </div>
    );
  }

  const completedCount = checklistItems.filter((item) => Boolean(checkedMap[item])).length;
  const totalChecklist = checklistItems.length;
  const progressPct =
    totalChecklist > 0 ? Math.round((completedCount / totalChecklist) * 100) : 0;

  return (
    <div className="flex flex-col h-full">
      {/* Header Panel Detail */}
      <div className="px-4 py-3.5 border-b border-slate-200 bg-white flex items-start justify-between gap-3 sticky top-0 z-10">
        <div>
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Detail Lokasi Pemantauan
          </span>
          <h2 className="text-base font-extrabold text-slate-900 leading-tight mt-0.5">
            {location.name}
          </h2>
        </div>

        {showCloseButton && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup panel detail"
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        )}
      </div>

      {/* Konten Scrollable: Pemisahan Tegas Bagian A vs Bagian B */}
      <div className="p-4 space-y-4 overflow-y-auto flex-1">
        {/* BAGIAN A: DATA RESMI MAGMA INDONESIA */}
        <section
          aria-label="Data Resmi MAGMA Indonesia"
          className="rounded-xl border-2 border-slate-300 bg-slate-50 p-4 space-y-3"
        >
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-slate-800 shrink-0" />
              <h3 className="text-xs font-extrabold uppercase tracking-wide text-slate-900">
                Data Resmi MAGMA Indonesia
              </h3>
            </div>
            <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-slate-200 text-slate-800">
              Tanpa Modifikasi
            </span>
          </div>

          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            <div className="bg-white rounded-lg border border-slate-200 p-2.5">
              <dt className="text-slate-500 font-medium">Nama Lokasi</dt>
              <dd className="mt-0.5 font-bold text-slate-900">{location.name}</dd>
            </div>

            <div className="bg-white rounded-lg border border-slate-200 p-2.5">
              <dt className="text-slate-500 font-medium">Provinsi</dt>
              <dd className="mt-0.5 font-semibold text-slate-900">
                {location.province}
              </dd>
            </div>

            <div className="bg-white rounded-lg border border-slate-200 p-2.5 sm:col-span-2">
              <dt className="text-slate-500 font-medium">
                Status Tingkat Aktivitas Resmi (PVMBG)
              </dt>
              <dd className="mt-1 text-sm font-extrabold text-slate-950">
                {location.official_status}
              </dd>
            </div>

            <div className="bg-white rounded-lg border border-slate-200 p-2.5">
              <dt className="text-slate-500 font-medium flex items-center gap-1">
                <Compass className="h-3 w-3" />
                <span>Koordinat</span>
              </dt>
              <dd className="mt-0.5 font-mono text-[11px] font-semibold text-slate-900">
                {location.latitude}, {location.longitude}
              </dd>
            </div>

            <div className="bg-white rounded-lg border border-slate-200 p-2.5">
              <dt className="text-slate-500 font-medium">Data Aktivitas (30h)</dt>
              <dd className="mt-0.5 font-semibold text-slate-900">
                {location.event_count_30d} kejadian · {location.max_column_height_m} m
              </dd>
            </div>
          </dl>

          <div className="flex items-center gap-1.5 text-[11px] text-slate-600 pt-1">
            <Clock className="h-3.5 w-3.5 shrink-0 text-slate-500" />
            <span>
              Pembaruan data:{" "}
              <strong className="text-slate-800">
                {formatWibTimestamp(meta?.last_updated)}
              </strong>
            </span>
          </div>
        </section>

        {/* BAGIAN B: ANALITIK KESIAPSIAGAAN GEOCLUSTER-ID */}
        <section
          aria-label="Analitik Kesiapsiagaan GeoCluster-ID"
          className="rounded-xl border-2 bg-white p-4 space-y-4 shadow-sm"
          style={{ borderColor: analysis?.color || "#cbd5e1" }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200">
            <div className="flex items-center gap-2">
              <Sparkles
                className="h-4 w-4 shrink-0"
                style={{ color: analysis?.color || "#0f172a" }}
              />
              <h3 className="text-xs font-extrabold uppercase tracking-wide text-slate-900">
                Analitik Kesiapsiagaan GeoCluster-ID
              </h3>
            </div>

            <span
              className="text-xs font-extrabold px-2.5 py-0.5 rounded-full"
              style={{
                backgroundColor: `${analysis?.color || "#475569"}1a`,
                color: analysis?.color || "#0f172a",
                border: `1px solid ${analysis?.color || "#cbd5e1"}`,
              }}
            >
              {analysis?.profile_code}
            </span>
          </div>

          {/* Label & Ringkasan Pola Data */}
          <div className="space-y-1.5">
            <div className="text-sm font-bold text-slate-900">
              {analysis?.profile_label}
            </div>
            <p className="text-xs text-slate-700 leading-relaxed">
              {analysis?.summary}
            </p>
            <p className="text-[11px] text-slate-500 italic">
              * Profil ini adalah hasil pengelompokan ML untuk panduan edukasi &amp;
              kesiapsiagaan, bukan pengganti status resmi PVMBG.
            </p>
          </div>

          {/* Fokus Edukasi untuk Relawan / Pemda */}
          <div className="space-y-2 rounded-lg bg-slate-50 border border-slate-200 p-3">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
              <BookOpen className="h-4 w-4 text-indigo-700 shrink-0" />
              <span>Fokus Edukasi untuk Relawan &amp; Pemda</span>
            </div>
            <ul className="space-y-1.5 text-xs text-slate-800 list-disc pl-4 leading-relaxed">
              {educationItems.map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ul>
          </div>

          {/* Checklist Kesiapsiagaan Warga Interaktif (Tersimpan di localStorage) */}
          <div className="space-y-2.5 rounded-lg bg-emerald-50/60 border border-emerald-200 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                <CheckSquare className="h-4 w-4 text-emerald-700 shrink-0" />
                <span>Checklist Kesiapsiagaan Warga</span>
              </div>

              {completedCount > 0 && (
                <button
                  type="button"
                  onClick={handleResetChecklist}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 hover:text-slate-900"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Reset</span>
                </button>
              )}
            </div>

            {/* Progress Bar Kesiapsiagaan */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] font-medium text-slate-700">
                <span>
                  Progres lokasi ini:{" "}
                  <strong>
                    {completedCount}/{totalChecklist} langkah
                  </strong>
                </span>
                <span className="font-bold text-emerald-800">{progressPct}%</span>
              </div>
              <div className="h-2 w-full rounded-full bg-emerald-100 overflow-hidden">
                <div
                  className="h-full rounded-full bg-emerald-600 transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>

            <div className="space-y-2 pt-1">
              {checklistItems.map((itemText, idx) => {
                const isChecked = Boolean(checkedMap[itemText]);
                return (
                  <label
                    key={`${locationId}-chk-${idx}`}
                    className={`flex items-start gap-2.5 p-2 rounded-lg border cursor-pointer transition-colors text-xs leading-snug ${
                      isChecked
                        ? "bg-emerald-100/70 border-emerald-300 text-slate-700"
                        : "bg-white border-slate-200 hover:border-emerald-400 text-slate-900"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => handleToggleItem(itemText)}
                      className="mt-0.5 h-4 w-4 rounded border-slate-400 text-emerald-700 focus:ring-emerald-600 shrink-0"
                    />
                    <span className={isChecked ? "line-through text-slate-600" : ""}>
                      {itemText}
                    </span>
                  </label>
                );
              })}
            </div>

            <div className="flex items-center gap-1.5 text-[11px] text-emerald-900 pt-0.5">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
              <span>
                Centang tersimpan otomatis di browser Anda untuk lokasi{" "}
                <strong>{location.name}</strong>.
              </span>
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
  mobileOpen,
  onCloseMobile,
}) {
  // Tutup modal mobile dengan tombol Escape
  useEffect(() => {
    if (!mobileOpen) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === "Escape") onCloseMobile();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [mobileOpen, onCloseMobile]);

  return (
    <>
      {/* Desktop: Panel Sisi Kanan */}
      <aside
        aria-label="Panel Detail Lokasi"
        className="hidden lg:flex lg:flex-col rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden max-h-[654px]"
      >
        <DetailBody
          location={location}
          meta={meta}
          onClose={onCloseMobile}
          showCloseButton={false}
        />
      </aside>

      {/* Mobile & Tablet: Modal Overlay saat Marker/Lokasi Diklik */}
      {mobileOpen && location && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Detail kesiapsiagaan ${location.name}`}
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
              onClose={onCloseMobile}
              showCloseButton
            />
          </div>
        </div>
      )}
    </>
  );
}
