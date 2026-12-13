import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  CheckSquare,
  Crosshair,
  Flame,
  GraduationCap,
  Hospital,
  Loader2,
  MapPin,
  Mountain,
  RotateCcw,
  ShieldCheck,
  Users,
  Waves,
  X,
} from "lucide-react";
import {
  loadLocationChecklist,
  saveLocationChecklist,
} from "../utils/formatters";

export const BOGOR_SPOTLIGHT_POINTS = [
  {
    label: "G. Salak (Pamijahan)",
    lat: -6.705,
    lng: 106.685,
  },
  {
    label: "G. Gede (Cisarua)",
    lat: -6.705,
    lng: 106.955,
  },
  {
    label: "Sukajaya (Barat)",
    lat: -6.585,
    lng: 106.495,
  },
  {
    label: "Cibinong (Pusat)",
    lat: -6.485,
    lng: 106.842,
  },
];

function formatNumber(val) {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return "-";
  return new Intl.NumberFormat("id-ID").format(Math.round(Number(val)));
}

function formatShortEqClass(kelas) {
  if (!kelas) return "Di luar zona";
  return kelas.replace(/^Kawasan Rawan Bencana Gempabumi\s*/i, "");
}

function getBadgeStyle(text) {
  const low = String(text || "").toLowerCase();
  if (
    low.includes("tinggi") ||
    low.includes("rombakan") ||
    low.includes("krb 3")
  ) {
    return "bg-red-100 text-red-900 border-red-300";
  }
  if (low.includes("menengah") || low.includes("krb 2")) {
    return "bg-amber-100 text-amber-900 border-amber-300";
  }
  if (low.includes("rendah") || low.includes("krb 1")) {
    return "bg-emerald-100 text-emerald-900 border-emerald-300";
  }
  return "bg-slate-100 text-slate-600 border-slate-200";
}

function buildAdaptiveChecklist(data) {
  if (!data) return [];
  const items = [];
  const gmText = String(data.ground_movement?.unsur || "").toLowerCase();
  const hasVolcano = Boolean(data.volcano && Number(data.volcano.indga) > 0);
  const eqText = String(data.earthquake?.kelas || "").toLowerCase();
  const hasTsunami = Boolean(data.tsunami);

  if (
    gmText.includes("tinggi") ||
    gmText.includes("menengah") ||
    gmText.includes("rombakan")
  ) {
    items.push(
      "[Longsor] Waspadai retakan tanah, pohon/tiang miring, dan suara gemuruh lereng saat hujan deras berdurasi lama."
    );
    items.push(
      "[Longsor] Tentukan rute evakuasi menjauh dari kaki tebing curam dan alur sungai/lembah aliran bahan rombakan."
    );
  }

  if (hasVolcano) {
    const vname = data.volcano?.namobj || "Gunung Api";
    items.push(
      `[Gunung Api ${vname}] Siapkan masker N95/kain basah dan kacamata pelindung untuk antisipasi hujan abu vulkanik.`
    );
    items.push(
      `[Gunung Api ${vname}] Hindari lembah sungai berhulu puncak (jalur lahar hujan) dan patuhi radius rekomendasi resmi PVMBG.`
    );
  }

  if (eqText.includes("tinggi") || eqText.includes("menengah")) {
    items.push(
      "[Gempabumi] Latih teknik Drop-Cover-Hold On di bawah meja kokoh serta tambatkan lemari/perabot tinggi ke dinding."
    );
    items.push(
      "[Gempabumi] Periksa retakan kolom/dinding bangunan dan siapkan titik kumpul terbuka bebas reruntuhan."
    );
  }

  if (hasTsunami) {
    items.push(
      "[Tsunami] Terapkan prinsip 20-20-20: jika guncangan kuat >20 detik di pesisir, segera evakuasi ke dataran tinggi/TES."
    );
  }

  items.push(
    "[Umum] Siapkan Tas Siaga Bencana (air, P3K, obat pribadi, senter, peluit, salinan dokumen) dan simpan kontak BPBD setempat."
  );
  items.push(
    "[Resmi] Selalu verifikasi status aktivitas geologi terbaru melalui portal resmi MAGMA Indonesia (magma.esdm.go.id)."
  );

  return items;
}

export default function MultiHazardInspector({
  inspectedPoint,
  geohazardResult,
  loading,
  error,
  locatingGps,
  onInspectPoint,
  onCheckMyLocation,
  onClose,
  showCloseButton = false,
}) {
  const [checkedMap, setCheckedMap] = useState({});

  const data = geohazardResult?.data || null;
  const bogorExp = geohazardResult?.bogor_grid_exposure || null;

  const storageId = inspectedPoint
    ? `pvmbg-${inspectedPoint.lat.toFixed(3)}-${inspectedPoint.lng.toFixed(3)}`
    : null;

  const checklistItems = useMemo(() => buildAdaptiveChecklist(data), [data]);

  useEffect(() => {
    if (!storageId) {
      setCheckedMap({});
      return;
    }
    setCheckedMap(loadLocationChecklist(storageId));
  }, [storageId]);

  const handleToggle = (text) => {
    if (!storageId) return;
    setCheckedMap((prev) => {
      const next = { ...prev, [text]: !prev[text] };
      saveLocationChecklist(storageId, next);
      return next;
    });
  };

  const handleReset = () => {
    if (!storageId) return;
    setCheckedMap({});
    saveLocationChecklist(storageId, {});
  };

  const completed = checklistItems.filter((item) => Boolean(checkedMap[item])).length;
  const pct =
    checklistItems.length > 0
      ? Math.round((completed / checklistItems.length) * 100)
      : 0;

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* Header Inspeksi Multi-Bahaya */}
      <div className="px-4 py-3 border-b border-zinc-200 bg-white space-y-2.5 shrink-0">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-zinc-500">
              <Crosshair className="h-3 w-3 text-zinc-600" />
              <span>Zonasi Multi-Bahaya PVMBG · Live</span>
            </span>
            <h3 className="text-sm font-bold tracking-tight text-zinc-950 leading-snug mt-0.5 truncate">
              {bogorExp?.district
                ? `Kec. ${bogorExp.district}, Kab. Bogor`
                : data?.kab_kota
                ? `${data.kab_kota}, ${data.provinsi}`
                : "Klik Titik Mana Saja di Peta"}
            </h3>
            {inspectedPoint && (
              <div className="text-[11px] font-mono tabular-nums text-zinc-500 mt-0.5">
                {inspectedPoint.lat.toFixed(4)}, {inspectedPoint.lng.toFixed(4)}
                {geohazardResult?.cache_hit ? " · Cache Valkey" : ""}
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onCheckMyLocation}
              disabled={locatingGps}
              title="Deteksi lokasi GPS saya"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-[11px] font-semibold bg-zinc-900 hover:bg-zinc-800 disabled:opacity-60 text-white transition-colors"
            >
              {locatingGps ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <MapPin className="h-3 w-3" />
              )}
              <span>GPS</span>
            </button>
            {showCloseButton && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup panel"
                className="p-1.5 rounded-md hover:bg-zinc-100 text-zinc-600"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        {/* Preset Cepat Titik Multi-Bahaya Kab. Bogor */}
        <div className="flex flex-wrap items-center gap-1">
          {BOGOR_SPOTLIGHT_POINTS.map((pt) => {
            const active =
              inspectedPoint &&
              Math.abs(inspectedPoint.lat - pt.lat) < 0.002 &&
              Math.abs(inspectedPoint.lng - pt.lng) < 0.002;
            return (
              <button
                key={pt.label}
                type="button"
                onClick={() => onInspectPoint(pt.lat, pt.lng, true)}
                className={`text-[10px] font-semibold px-2 py-0.5 rounded border transition-colors ${
                  active
                    ? "bg-zinc-900 text-white border-zinc-900"
                    : "bg-zinc-50 text-zinc-700 border-zinc-200 hover:bg-zinc-100"
                }`}
              >
                {pt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Isi Scrollable */}
      <div className="flex-1 min-h-0 overflow-y-auto civic-scroll p-4 space-y-3.5 text-xs">
        {loading && (
          <div className="flex items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-3 text-zinc-700">
            <Loader2 className="h-4 w-4 animate-spin shrink-0 text-zinc-600" />
            <span>
              Memeriksa zonasi Gerakan Tanah, Gunung Api, Gempa &amp; Tsunami dari
              PVMBG...
            </span>
          </div>
        )}

        {error && !loading && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-red-800">
            {error}
          </div>
        )}

        {!loading && data && (
          <>
            {/* 4 Kartu Multi-Bahaya Geologi Resmi PVMBG */}
            <div className="space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Status Zonasi Resmi PVMBG di Titik Ini
              </div>

              {/* 1. Gerakan Tanah / Longsor */}
              <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-bold text-slate-800">
                    <Mountain className="h-4 w-4 text-amber-700 shrink-0" />
                    <span>Gerakan Tanah / Longsor</span>
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full border text-[10px] font-extrabold ${getBadgeStyle(
                      data.ground_movement?.unsur
                    )}`}
                  >
                    {data.ground_movement?.unsur || "Di luar zona"}
                  </span>
                </div>
                {data.ground_movement?.keterangan && (
                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    {data.ground_movement.keterangan}
                  </p>
                )}
              </div>

              {/* 2. Gunung Api (KRB) */}
              <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-bold text-slate-800">
                    <Flame className="h-4 w-4 text-rose-600 shrink-0" />
                    <span>KRB Gunung Api</span>
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full border text-[10px] font-extrabold ${getBadgeStyle(
                      data.volcano ? `KRB ${data.volcano.indga}` : ""
                    )}`}
                  >
                    {data.volcano
                      ? `G. ${data.volcano.namobj} · KRB ${data.volcano.indga}`
                      : "Di luar KRB"}
                  </span>
                </div>
                {data.volcano?.remark && (
                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    {data.volcano.remark}
                  </p>
                )}
                {data.volcano_advisory?.remark && (
                  <p className="text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded px-2 py-1 leading-snug">
                    <strong>Advisory (Provisional — bukan level KRB):</strong>{" "}
                    {data.volcano_advisory.remark}
                  </p>
                )}
              </div>

              {/* 3. Gempabumi (KRB) */}
              <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-bold text-slate-800">
                    <AlertTriangle className="h-4 w-4 text-orange-600 shrink-0" />
                    <span>KRB Gempabumi</span>
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full border text-[10px] font-extrabold ${getBadgeStyle(
                      data.earthquake?.kelas
                    )}`}
                  >
                    {formatShortEqClass(data.earthquake?.kelas)}
                  </span>
                </div>
                {data.earthquake?.namobj && (
                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    {data.earthquake.namobj}
                  </p>
                )}
              </div>

              {/* 4. Tsunami (KRB) */}
              <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-bold text-slate-800">
                  <Waves className="h-4 w-4 text-sky-600 shrink-0" />
                  <span>KRB Tsunami</span>
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full border text-[10px] font-extrabold ${getBadgeStyle(
                    data.tsunami?.unsur
                  )}`}
                >
                  {data.tsunami?.unsur || "Di luar KRB"}
                </span>
              </div>
            </div>

            {/* Keterpaparan Grid data-maben Kab. Bogor */}
            {bogorExp && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-emerald-950">
                    <ShieldCheck className="h-4 w-4 text-emerald-700" />
                    <span>Keterpaparan Grid (~2 km) · Kec. {bogorExp.district}</span>
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 text-[11px] tabular-nums">
                  <div className="rounded-lg bg-white border border-zinc-200 p-2">
                    <div className="flex items-center gap-1 text-zinc-500">
                      <Users className="h-3.5 w-3.5 text-emerald-700" />
                      <span>Penduduk Grid</span>
                    </div>
                    <div className="font-bold text-zinc-950 text-sm mt-0.5">
                      {formatNumber(bogorExp.population)} jiwa
                    </div>
                  </div>
                  <div className="rounded-lg bg-white border border-zinc-200 p-2">
                    <div className="flex items-center gap-1 text-zinc-500">
                      <Building2 className="h-3.5 w-3.5 text-zinc-700" />
                      <span>Bangunan</span>
                    </div>
                    <div className="font-bold text-zinc-950 text-sm mt-0.5">
                      {formatNumber(bogorExp.building_count)} unit
                    </div>
                  </div>
                  <div className="rounded-lg bg-white border border-zinc-200 p-2">
                    <div className="flex items-center gap-1 text-zinc-500">
                      <GraduationCap className="h-3.5 w-3.5 text-amber-700" />
                      <span>Sekolah di Grid</span>
                    </div>
                    <div className="font-bold text-zinc-950 text-sm mt-0.5">
                      {formatNumber(bogorExp.schools)} sekolah
                    </div>
                  </div>
                  <div className="rounded-lg bg-white border border-zinc-200 p-2">
                    <div className="flex items-center gap-1 text-zinc-500">
                      <Hospital className="h-3.5 w-3.5 text-sky-700" />
                      <span>RS Terdekat</span>
                    </div>
                    <div className="font-bold text-zinc-950 text-sm mt-0.5">
                      {bogorExp.nearest_hospital_km} km
                    </div>
                    <div className="text-[10px] text-zinc-500 truncate">
                      {bogorExp.nearest_hospital_name || "-"}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Checklist Kesiapsiagaan Adaptif Multi-Bencana */}
            {checklistItems.length > 0 && (
              <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-extrabold text-slate-900">
                    <CheckSquare className="h-4 w-4 text-emerald-700" />
                    <span>Checklist Kesiapsiagaan Multi-Bahaya</span>
                  </div>
                  {completed > 0 && (
                    <button
                      type="button"
                      onClick={handleReset}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-slate-900"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>Reset</span>
                    </button>
                  )}
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-slate-600">
                    <span>
                      Progres: <strong>{completed}/{checklistItems.length}</strong>
                    </span>
                    <span className="font-bold text-emerald-800">{pct}%</span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-emerald-600 transition-all duration-300"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  {checklistItems.map((text, idx) => {
                    const isChecked = Boolean(checkedMap[text]);
                    return (
                      <label
                        key={`${storageId}-${idx}`}
                        className={`flex items-start gap-2 p-2 rounded-lg border cursor-pointer transition-colors text-[11px] leading-snug ${
                          isChecked
                            ? "bg-emerald-50 border-emerald-200 text-slate-600"
                            : "bg-slate-50/50 border-slate-200 hover:border-emerald-400 text-slate-800"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => handleToggle(text)}
                          className="mt-0.5 h-3.5 w-3.5 rounded border-slate-400 text-emerald-700 focus:ring-emerald-600 shrink-0"
                        />
                        <span className={isChecked ? "line-through" : ""}>
                          {text}
                        </span>
                      </label>
                    );
                  })}
                </div>

                <div className="flex items-center gap-1.5 text-[10px] text-slate-500">
                  <CheckCircle2 className="h-3 w-3 text-emerald-600 shrink-0" />
                  <span>
                    Checklist otomatis menyesuaikan bahaya PVMBG di titik terpilih.
                  </span>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
