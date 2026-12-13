import React, { useEffect, useMemo, useState } from "react";
import {
  Activity,
  Building2,
  CheckCircle2,
  CheckSquare,
  ExternalLink,
  FileText,
  Flame,
  GraduationCap,
  Hospital,
  Landmark,
  Loader2,
  Mountain,
  Radar,
  RotateCcw,
  ShieldCheck,
  Users,
} from "lucide-react";
import {
  isSafeExternalUrl,
  loadLocationChecklist,
  saveLocationChecklist,
} from "../utils/formatters";

export const VOLCANO_SCENARIOS = [
  {
    id: "salak",
    gaCode: "SAL",
    name: "Gunung Salak (Kawah Utama)",
    subtitle: "Perbatasan Kab. Bogor – Sukabumi · 12 grid KRB 1–3 di Kab. Bogor",
    lat: -6.72,
    lon: 106.73,
    defaultRadiusKm: 10,
    color: "#dc2626",
  },
  {
    id: "gede",
    gaCode: "GED",
    name: "Gunung Gede (Kawah Utama)",
    subtitle: "Perbatasan Kab. Bogor – Cianjur · 9 grid KRB 1 di Kab. Bogor",
    lat: -6.77,
    lon: 106.965,
    defaultRadiusKm: 15,
    color: "#ea580c",
  },
];

const SIM_RADII_BY_HAZARD = {
  landslide: [5, 10, 15, 25],
  volcano: [5, 7, 10, 15, 25],
};

const CHECKLIST_BY_HAZARD = {
  landslide: [
    "Pantau retakan tanah baru, dinding miring, atau air sumur/mata air mendadak keruh saat hujan deras.",
    "Hindari aktivitas atau bermalam di kaki tebing terjal serta alur aliran bahan rombakan.",
    "Tetapkan jalur evakuasi menjauhi lereng menuju lapangan terbuka atau balai desa aman.",
    "Siapkan Tas Siaga Bencana (senter, peluit, obat, dokumen penting) & kontak BPBD Kab. Bogor.",
    "Pantau informasi resmi prakiraan gerakan tanah dari PVMBG / MAGMA Indonesia.",
  ],
  volcano: [
    "Siapkan masker N95/kain basah dan kacamata pelindung untuk antisipasi hujan abu vulkanik.",
    "Jauhi lembah dan bantaran sungai yang berhulu di puncak G. Salak / G. Gede (potensi lahar hujan).",
    "Kenali rute evakuasi resmi dan titik kumpul terdekat di luar radius rekomendasi PVMBG.",
    "Tutup sumber air bersih, ventilasi rumah, serta lindungi perangkat elektronik dari abu vulkanik.",
    "Selalu ikuti tingkat aktivitas resmi gunung api di MAGMA Indonesia (magma.esdm.go.id).",
  ],
};

function formatNumber(val) {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return "-";
  return new Intl.NumberFormat("id-ID").format(Math.round(Number(val)));
}

function getVolcanoStatusBadge(level) {
  const lv = Number(level || 1);
  if (lv >= 4) return "bg-red-700 text-white border-red-700";
  if (lv === 3) return "bg-orange-100 text-orange-900 border-orange-300";
  if (lv === 2) return "bg-amber-100 text-amber-900 border-amber-300";
  return "bg-emerald-100 text-emerald-900 border-emerald-300";
}

export default function MultiHazardSimulator({
  simHazardType,
  onChangeSimHazardType,
  simTarget,
  onSelectSimTarget,
  simRadiusKm,
  onChangeSimRadiusKm,
  simExposure,
  simLoading,
  simError,
  landslideHotspots,
  volcanoVars = [],
  selectedGroundMovement,
  groundMovementDetail,
  groundMovementDetailLoading,
  earthquakeCount,
  earthquakePanelNode,
}) {
  const [checkedMap, setCheckedMap] = useState({});
  const [expandGmText, setExpandGmText] = useState(false);
  const [photoErrorKey, setPhotoErrorKey] = useState("");

  const checklistItems = useMemo(
    () => CHECKLIST_BY_HAZARD[simHazardType] || [],
    [simHazardType]
  );

  const storageId =
    simTarget && simHazardType !== "earthquake"
      ? `sim-${simHazardType}-${simTarget.id}`
      : null;

  useEffect(() => {
    setExpandGmText(false);
  }, [selectedGroundMovement?.id]);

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

  const radii = SIM_RADII_BY_HAZARD[simHazardType] || [5, 10, 15, 25];
  const isVolcano = simHazardType === "volcano";
  const accentColor = isVolcano ? "#dc2626" : "#d97706";

  // Cocokkan data VAR resmi PVMBG dengan gunung api yang dipilih (SAL / GED)
  const activeVolcanoVar = useMemo(() => {
    if (!isVolcano || !simTarget?.gaCode) return null;
    return (
      volcanoVars.find(
        (v) => (v.gunung_api?.code || "").toUpperCase() === simTarget.gaCode
      ) || null
    );
  }, [isVolcano, simTarget, volcanoVars]);

  const gmOfficialUrl = isSafeExternalUrl(
    groundMovementDetail?.share?.url || selectedGroundMovement?.share?.url
  )
    ? groundMovementDetail?.share?.url || selectedGroundMovement?.share?.url
    : null;

  const volcanoOfficialUrl = isSafeExternalUrl(activeVolcanoVar?.share?.url)
    ? activeVolcanoVar.share.url
    : null;

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* Sub-switcher 3 Bencana Setara: Longsor | Gunung Api | Gempa */}
      <div className="px-3 py-2.5 border-b border-zinc-200 bg-zinc-50/90 shrink-0 space-y-2">
        <div className="text-[10px] font-semibold uppercase tracking-[0.08em] text-zinc-500">
          Analisis Geologi PVMBG &amp; Simulasi Keterpaparan (data-maben)
        </div>
        <div className="grid grid-cols-3 gap-1 rounded-md bg-zinc-200/80 p-0.5 text-[11px] font-semibold">
          <button
            type="button"
            onClick={() => onChangeSimHazardType("landslide")}
            className={`inline-flex items-center justify-center gap-1 py-1.5 px-1.5 rounded transition-all cursor-pointer ${
              simHazardType === "landslide"
                ? "bg-amber-700 text-white shadow-sm"
                : "text-zinc-700 hover:text-zinc-950"
            }`}
          >
            <Mountain className="h-3.5 w-3.5 shrink-0" />
            <span>Longsor</span>
          </button>

          <button
            type="button"
            onClick={() => onChangeSimHazardType("volcano")}
            className={`inline-flex items-center justify-center gap-1 py-1.5 px-1.5 rounded transition-all cursor-pointer ${
              simHazardType === "volcano"
                ? "bg-red-700 text-white shadow-sm"
                : "text-zinc-700 hover:text-zinc-950"
            }`}
          >
            <Flame className="h-3.5 w-3.5 shrink-0" />
            <span>Gunung Api</span>
          </button>

          <button
            type="button"
            onClick={() => onChangeSimHazardType("earthquake")}
            className={`inline-flex items-center justify-center gap-1 py-1.5 px-1.5 rounded transition-all cursor-pointer tabular-nums ${
              simHazardType === "earthquake"
                ? "bg-zinc-900 text-white shadow-sm"
                : "text-zinc-700 hover:text-zinc-950"
            }`}
          >
            <Activity className="h-3.5 w-3.5 shrink-0" />
            <span>Gempa ({earthquakeCount})</span>
          </button>
        </div>
      </div>

      {/* Mode Gempa: gunakan LocationDetailPanel penuh (Bagian A + Bagian B) */}
      {simHazardType === "earthquake" ? (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          {earthquakePanelNode}
        </div>
      ) : (
        /* Mode Longsor / Gunung Api: Bagian A (Laporan Resmi PVMBG) + Bagian B (Simulasi data-maben) */
        <div className="flex-1 min-h-0 overflow-y-auto civic-scroll p-4 space-y-3.5 text-xs">
          {/* Pemilih Titik Sumber Bahaya */}
          <div className="space-y-2">
            <div className="text-[11px] font-bold text-zinc-900">
              {isVolcano
                ? "Pilih Gunung Api Perbatasan Kab. Bogor:"
                : "Pilih Hotspot Longsor Tinggi / Laporan PVMBG:"}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(isVolcano ? VOLCANO_SCENARIOS : landslideHotspots).map((item) => {
                const active = simTarget?.id === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectSimTarget(item)}
                    className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold transition-colors cursor-pointer ${
                      active
                        ? isVolcano
                          ? "bg-red-700 text-white border-red-700"
                          : "bg-amber-700 text-white border-amber-700"
                        : "bg-white text-zinc-700 border-zinc-300 hover:bg-zinc-50"
                    }`}
                  >
                    {item.shortLabel || item.name}
                  </button>
                );
              })}
            </div>
          </div>

          {/* BAGIAN A (GUNUNG API): Laporan Aktivitas Gunung Api (VAR) Resmi PVMBG */}
          {isVolcano && activeVolcanoVar && (
            <section
              aria-label="Bagian A: Laporan VAR Resmi PVMBG"
              className="rounded-lg border border-zinc-300 border-l-4 border-l-zinc-900 bg-zinc-50/90 p-3 space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-zinc-200">
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-zinc-900 text-white">
                    Bagian A
                  </span>
                  <ShieldCheck className="h-3.5 w-3.5 text-zinc-800" />
                  <span className="font-bold text-zinc-950">
                    Laporan VAR Resmi PVMBG
                  </span>
                </div>
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded border ${getVolcanoStatusBadge(
                    activeVolcanoVar.gunung_api?.status
                  )}`}
                >
                  {activeVolcanoVar.gunung_api?.status_label}
                </span>
              </div>

              <div className="space-y-1.5 text-[11px]">
                <div className="flex flex-wrap items-center justify-between gap-1 text-zinc-600 tabular-nums">
                  <span>
                    <strong className="text-zinc-950">
                      G. {activeVolcanoVar.gunung_api?.nama}
                    </strong>{" "}
                    ({activeVolcanoVar.gunung_api?.elevation} mdpl)
                  </span>
                  <span>
                    Tgl VAR:{" "}
                    <strong className="text-zinc-900">
                      {activeVolcanoVar.laporan_terakhir?.tanggal || "-"}
                    </strong>
                  </span>
                </div>

                {activeVolcanoVar.laporan_terakhir?.visual_foto &&
                  photoErrorKey !== activeVolcanoVar.laporan_terakhir.visual_foto && (
                    <figure className="rounded-md overflow-hidden border border-zinc-200 bg-zinc-100">
                      <img
                        src={activeVolcanoVar.laporan_terakhir.visual_foto}
                        alt={`Pengamatan visual G. ${activeVolcanoVar.gunung_api?.nama} — PVMBG`}
                        loading="lazy"
                        onError={() =>
                          setPhotoErrorKey(
                            activeVolcanoVar.laporan_terakhir.visual_foto
                          )
                        }
                        className="w-full h-36 object-cover"
                      />
                      <figcaption className="px-2 py-1 text-[10px] text-zinc-500 bg-white border-t border-zinc-200">
                        Foto pengamatan visual resmi PVMBG ({activeVolcanoVar.laporan_terakhir?.tanggal})
                      </figcaption>
                    </figure>
                  )}

                {activeVolcanoVar.laporan_terakhir?.visual_deskripsi && (
                  <div className="rounded bg-white border border-zinc-200 p-2 text-zinc-700 leading-relaxed">
                    <strong className="text-zinc-900">Visual:</strong>{" "}
                    {activeVolcanoVar.laporan_terakhir.visual_deskripsi}
                  </div>
                )}

                {activeVolcanoVar.laporan_terakhir?.gempa_deskripsi?.length > 0 && (
                  <div className="rounded bg-white border border-zinc-200 p-2 text-zinc-700 space-y-0.5">
                    <div className="font-bold text-zinc-900">Kegempaan Vulkanik:</div>
                    <ul className="list-disc pl-4 space-y-0.5">
                      {activeVolcanoVar.laporan_terakhir.gempa_deskripsi
                        .slice(0, 3)
                        .map((g, i) => (
                          <li key={i}>{g}</li>
                        ))}
                    </ul>
                  </div>
                )}

                {activeVolcanoVar.laporan_terakhir?.rekomendasi_text && (
                  <div className="rounded bg-white border border-zinc-200 p-2 text-zinc-700 leading-relaxed whitespace-pre-line">
                    <div className="font-bold text-zinc-950 mb-0.5">
                      Rekomendasi Resmi PVMBG:
                    </div>
                    {activeVolcanoVar.laporan_terakhir.rekomendasi_text}
                  </div>
                )}

                {volcanoOfficialUrl && (
                  <a
                    href={volcanoOfficialUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-1.5 w-full rounded-md border border-zinc-300 bg-white hover:bg-zinc-100 px-3 py-1.5 text-[11px] font-semibold text-zinc-900 transition-colors"
                  >
                    <span>Buka Laporan VAR Resmi di MAGMA Indonesia</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
            </section>
          )}

          {/* BAGIAN A (LONGSOR): Laporan Analisis Geologi Gerakan Tanah Resmi PVMBG */}
          {!isVolcano && selectedGroundMovement && (
            <section
              aria-label="Bagian A: Laporan Penyelidikan Gerakan Tanah Resmi PVMBG"
              className="rounded-lg border border-zinc-300 border-l-4 border-l-zinc-900 bg-zinc-50/90 p-3 space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-zinc-200">
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-zinc-900 text-white">
                    Bagian A
                  </span>
                  <ShieldCheck className="h-3.5 w-3.5 text-zinc-800" />
                  <span className="font-bold text-zinc-950">
                    Analisis Geologi Gerakan Tanah PVMBG
                  </span>
                </div>
                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-white border border-zinc-300 text-zinc-700 tabular-nums">
                  {selectedGroundMovement.local_datetime?.slice(0, 10) || "Resmi"}
                </span>
              </div>

              <div className="space-y-2 text-[11px]">
                <div className="font-bold text-zinc-950 leading-snug">
                  {selectedGroundMovement.judul}
                </div>
                <div className="text-zinc-500">
                  Pelapor:{" "}
                  <strong className="text-zinc-800">
                    {selectedGroundMovement.pelapor || "Tim Tanggap Darurat PVMBG"}
                  </strong>
                  {selectedGroundMovement.kecamatan
                    ? ` · Kec. ${selectedGroundMovement.kecamatan}`
                    : ""}
                </div>

                {!groundMovementDetailLoading &&
                  (() => {
                    const gmPhoto =
                      groundMovementDetail?.laporan?.foto_kejadian?.[0] ||
                      selectedGroundMovement?.thumbnail ||
                      null;
                    if (!gmPhoto || photoErrorKey === gmPhoto) return null;
                    return (
                      <figure className="rounded-md overflow-hidden border border-zinc-200 bg-zinc-100">
                        <img
                          src={gmPhoto}
                          alt={`Dokumentasi lapangan ${selectedGroundMovement.judul}`}
                          loading="lazy"
                          onError={() => setPhotoErrorKey(gmPhoto)}
                          className="w-full h-36 object-cover"
                        />
                        <figcaption className="px-2 py-1 text-[10px] text-zinc-500 bg-white border-t border-zinc-200">
                          Dokumentasi lapangan resmi PVMBG
                        </figcaption>
                      </figure>
                    );
                  })()}

                {groundMovementDetailLoading ? (
                  <div className="flex items-center gap-1.5 text-zinc-600 py-1">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Memuat narasi geologi &amp; rekomendasi resmi PVMBG...</span>
                  </div>
                ) : (
                  <>
                    <div className="rounded bg-white border border-zinc-200 p-2.5 text-zinc-700 leading-relaxed space-y-1">
                      <div className="font-bold text-zinc-900 flex items-center gap-1">
                        <FileText className="h-3.5 w-3.5 text-zinc-500" />
                        <span>Ringkasan Kajian Lapangan PVMBG</span>
                      </div>
                      <p className={expandGmText ? "whitespace-pre-line" : "line-clamp-4"}>
                        {groundMovementDetail?.deskripsi_text ||
                          selectedGroundMovement.deskripsi ||
                          "Laporan tanggapan gerakan tanah resmi PVMBG."}
                      </p>
                      {(groundMovementDetail?.deskripsi_text?.length || 0) > 260 && (
                        <button
                          type="button"
                          onClick={() => setExpandGmText((v) => !v)}
                          className="text-[11px] font-semibold text-zinc-900 underline cursor-pointer"
                        >
                          {expandGmText ? "Tampilkan lebih ringkas" : "Baca analisis geologi lengkap"}
                        </button>
                      )}
                    </div>

                    {groundMovementDetail?.rekomendasi_text && (
                      <div className="rounded bg-white border border-zinc-200 p-2.5 text-zinc-700 leading-relaxed space-y-1">
                        <div className="font-bold text-zinc-950">
                          Kesimpulan &amp; Rekomendasi Teknis PVMBG
                        </div>
                        <p className="line-clamp-6 whitespace-pre-line">
                          {groundMovementDetail.rekomendasi_text}
                        </p>
                      </div>
                    )}
                  </>
                )}

                {gmOfficialUrl && (
                  <a
                    href={gmOfficialUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-1.5 w-full rounded-md border border-zinc-300 bg-white hover:bg-zinc-100 px-3 py-1.5 text-[11px] font-semibold text-zinc-900 transition-colors"
                  >
                    <span>Buka Laporan Penyelidikan di MAGMA Indonesia</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
            </section>
          )}

          {/* BAGIAN B: Simulasi Keterpaparan Radius Kab. Bogor (data-maben) */}
          <div
            className="rounded-lg border border-zinc-200 border-l-4 bg-white p-3 space-y-2.5"
            style={{ borderLeftColor: accentColor }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-zinc-100">
              <div className="inline-flex items-center gap-1.5 font-bold text-zinc-950">
                <span
                  className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded text-white"
                  style={{ backgroundColor: accentColor }}
                >
                  Bagian B
                </span>
                <Radar className="h-3.5 w-3.5" style={{ color: accentColor }} />
                <span>Keterpaparan Kab. Bogor (data-maben)</span>
              </div>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-zinc-100 text-zinc-800 border border-zinc-200 tabular-nums">
                Radius {simRadiusKm} km
              </span>
            </div>

            {simTarget && (
              <div className="text-[11px] text-zinc-600 tabular-nums">
                Pusat simulasi: <strong className="text-zinc-900">{simTarget.name}</strong>{" "}
                ({Number(simTarget.lat).toFixed(4)}, {Number(simTarget.lon).toFixed(4)})
              </div>
            )}

            <div className="flex flex-wrap items-center gap-1 text-[11px]">
              <span className="text-zinc-500 font-medium mr-1">Ubah radius:</span>
              {radii.map((r) => {
                const active = Math.round(Number(simRadiusKm)) === r;
                return (
                  <button
                    key={r}
                    type="button"
                    disabled={simLoading}
                    onClick={() => onChangeSimRadiusKm(r)}
                    className={`px-2 py-0.5 rounded border font-semibold transition-colors cursor-pointer tabular-nums ${
                      active
                        ? isVolcano
                          ? "bg-red-700 text-white border-red-700"
                          : "bg-amber-700 text-white border-amber-700"
                        : "bg-white text-zinc-700 border-zinc-300 hover:bg-zinc-50"
                    }`}
                  >
                    {r} km
                  </button>
                );
              })}
            </div>

            {simLoading && (
              <div className="flex items-center gap-2 text-zinc-600 py-2">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Menghitung keterpaparan penduduk &amp; aset Kab. Bogor...</span>
              </div>
            )}

            {simError && !simLoading && (
              <div className="rounded bg-red-50 border border-red-200 px-2.5 py-2 text-red-800">
                {simError}
              </div>
            )}

            {!simLoading && simExposure?.in_bogor_coverage && (
              <div className="space-y-2.5">
                <div className="grid grid-cols-2 gap-2 text-xs tabular-nums">
                  <div className="rounded-md bg-zinc-50 border border-zinc-200 p-2">
                    <div className="flex items-center gap-1 text-[11px] text-zinc-500">
                      <Users className="h-3 w-3 text-emerald-700" />
                      <span>Penduduk Terpapar</span>
                    </div>
                    <div className="mt-0.5 font-bold text-zinc-950 text-sm">
                      {formatNumber(simExposure.exposed_population)} jiwa
                    </div>
                    <div className="text-[10px] text-zinc-500">
                      {simExposure.population_share_pct}% populasi Kab. Bogor
                    </div>
                  </div>

                  <div className="rounded-md bg-zinc-50 border border-zinc-200 p-2">
                    <div className="flex items-center gap-1 text-[11px] text-zinc-500">
                      <Building2 className="h-3 w-3 text-zinc-600" />
                      <span>Bangunan Terpapar</span>
                    </div>
                    <div className="mt-0.5 font-bold text-zinc-950 text-sm">
                      {formatNumber(simExposure.exposed_buildings)} unit
                    </div>
                    <div className="text-[10px] text-zinc-500">
                      ±{((simExposure.exposed_building_area_m2 || 0) / 1_000_000).toFixed(2)} km²
                    </div>
                  </div>

                  <div className="rounded-md bg-zinc-50 border border-zinc-200 p-2">
                    <div className="flex items-center gap-1 text-[11px] text-zinc-500">
                      <GraduationCap className="h-3 w-3 text-amber-700" />
                      <span>Sekolah</span>
                    </div>
                    <div className="mt-0.5 font-bold text-zinc-950 text-sm">
                      {formatNumber(simExposure.exposed_facilities?.schools)} sekolah
                    </div>
                  </div>

                  <div className="rounded-md bg-zinc-50 border border-zinc-200 p-2">
                    <div className="flex items-center gap-1 text-[11px] text-zinc-500">
                      <Hospital className="h-3 w-3 text-sky-700" />
                      <span>RS &amp; Pemda</span>
                    </div>
                    <div className="mt-0.5 font-bold text-zinc-950 text-sm">
                      {simExposure.exposed_facilities?.hospitals ?? 0} RS ·{" "}
                      {simExposure.exposed_facilities?.governments ?? 0} Pemda
                    </div>
                  </div>
                </div>

                {/* Kecamatan Terdampak Teratas */}
                {simExposure.affected_districts?.length > 0 && (
                  <div className="rounded-md bg-zinc-50 border border-zinc-200 p-2.5 space-y-1.5">
                    <div className="text-[11px] font-bold text-zinc-800">
                      Kecamatan Terdampak Teratas (radius {simExposure.analysis_radius_km} km):
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {simExposure.affected_districts.slice(0, 5).map((d) => (
                        <span
                          key={d.district}
                          className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded bg-white text-zinc-800 border border-zinc-200 tabular-nums"
                        >
                          <strong>{d.district}</strong>
                          <span className="text-zinc-500">
                            ({formatNumber(d.population)} jiwa)
                          </span>
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {/* RS Rujukan Terdekat */}
                {simExposure.nearest_hospitals?.length > 0 && (
                  <div className="rounded-md bg-zinc-50 border border-zinc-200 p-2.5 space-y-1.5">
                    <div className="flex items-center gap-1 text-[11px] font-bold text-sky-900">
                      <Hospital className="h-3.5 w-3.5 text-sky-700" />
                      <span>RS Rujukan Terdekat di Kab. Bogor:</span>
                    </div>
                    <ul className="space-y-1 text-[11px] text-zinc-700 tabular-nums">
                      {simExposure.nearest_hospitals.slice(0, 4).map((h, idx) => (
                        <li
                          key={`${h.name}-${idx}`}
                          className="flex items-center justify-between gap-2"
                        >
                          <span className="truncate">
                            <strong className="text-zinc-900">{h.name}</strong>{" "}
                            <span className="text-zinc-500">({h.district})</span>
                          </span>
                          <span className="font-mono font-semibold text-sky-800 shrink-0">
                            {h.distance_km} km
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Kantor Pemda Koordinasi */}
                {simExposure.nearest_governments?.length > 0 && (
                  <div className="rounded-md bg-zinc-50 border border-zinc-200 p-2.5 space-y-1">
                    <div className="flex items-center gap-1 text-[11px] font-bold text-zinc-800">
                      <Landmark className="h-3.5 w-3.5 text-zinc-600" />
                      <span>Kantor Pemerintahan Terdekat (Koordinasi):</span>
                    </div>
                    <ul className="space-y-0.5 text-[11px] text-zinc-700 tabular-nums">
                      {simExposure.nearest_governments.slice(0, 2).map((g, idx) => (
                        <li
                          key={`${g.name}-${idx}`}
                          className="flex items-center justify-between gap-2"
                        >
                          <span className="truncate">
                            {g.name}{" "}
                            <span className="text-zinc-500">({g.district})</span>
                          </span>
                          <span className="font-mono text-zinc-600 shrink-0">
                            {g.distance_km} km
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}

            {!simLoading && simExposure && !simExposure.in_bogor_coverage && (
              <p className="text-xs text-zinc-700 bg-zinc-50 rounded border border-zinc-200 p-2.5">
                {simExposure.note ||
                  "Tidak ada sel grid Kab. Bogor dalam radius ini. Perbesar radius untuk melihat keterpaparan."}
              </p>
            )}
          </div>

          {/* Checklist Kesiapsiagaan Khusus Bencana */}
          {checklistItems.length > 0 && (
            <div className="rounded-lg border border-emerald-200/80 bg-emerald-50/50 p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-bold text-zinc-900">
                  <CheckSquare className="h-4 w-4 text-emerald-700" />
                  <span>
                    {isVolcano
                      ? "Checklist Kesiapsiagaan Erupsi & Lahar"
                      : "Checklist Kesiapsiagaan Gerakan Tanah"}
                  </span>
                </div>
                {completed > 0 && (
                  <button
                    type="button"
                    onClick={handleReset}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-600 hover:text-zinc-950 cursor-pointer"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>Reset</span>
                  </button>
                )}
              </div>

              <div className="space-y-1 tabular-nums">
                <div className="flex items-center justify-between text-[11px] text-zinc-700">
                  <span>
                    Progres: <strong>{completed}/{checklistItems.length}</strong>
                  </span>
                  <span className="font-bold text-emerald-800">{pct}%</span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-emerald-100 overflow-hidden">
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
                      className={`flex items-start gap-2.5 min-h-[40px] px-2.5 py-2 rounded-md border cursor-pointer select-none transition-colors text-[11px] leading-snug ${
                        isChecked
                          ? "bg-emerald-100/60 border-emerald-300 text-zinc-600"
                          : "bg-white border-zinc-200 hover:border-emerald-400 text-zinc-900"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => handleToggle(text)}
                        className="mt-0.5 h-4 w-4 rounded border-zinc-400 text-emerald-700 focus:ring-emerald-600 shrink-0 cursor-pointer"
                      />
                      <span className={isChecked ? "line-through text-zinc-500" : ""}>
                        {text}
                      </span>
                    </label>
                  );
                })}
              </div>

              <div className="flex items-center gap-1.5 text-[10px] text-emerald-900/90">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700 shrink-0" />
                <span>Tersimpan otomatis di browser Anda.</span>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
