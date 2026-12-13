import React from "react";
import { BarChart3, ChevronRight, ShieldCheck, Table2, Waves } from "lucide-react";
import { formatEventDatetime } from "../utils/formatters";

export default function EarthquakeTable({
  records,
  selectedLocationId,
  onSelectLocation,
  activeClusterFilter,
}) {
  return (
    <section
      aria-label="Daftar Kejadian Gempa Bumi"
      className="rounded-xl border border-zinc-200/90 bg-white shadow-[0_1px_2px_rgba(9,9,11,0.05)] overflow-hidden"
    >
      <div className="px-4 py-3 border-b border-zinc-200 flex flex-wrap items-center justify-between gap-2 bg-white">
        <div className="flex items-center gap-2">
          <Table2 className="h-4 w-4 text-zinc-700" />
          <h3 className="text-sm font-bold tracking-tight text-zinc-950">
            Daftar Kejadian Gempa Bumi &amp; Pemetaan Profil Kesiapsiagaan
          </h3>
        </div>
        <span className="text-[11px] text-zinc-500 tabular-nums">
          <strong className="font-semibold text-zinc-900">{records.length}</strong>{" "}
          kejadian
          {activeClusterFilter !== null ? " (terfilter klaster)" : ""} · Klik
          baris untuk membuka Bagian A &amp; B
        </span>
      </div>

      <div className="overflow-x-auto civic-scroll">
        <table className="w-full text-left text-xs border-collapse">
          <thead>
            {/* Sub-header pembeda tegas: Data Resmi MAGMA vs Analitik GeoCluster-ID */}
            <tr className="bg-zinc-100/80 border-b border-zinc-200 text-[10px] font-bold uppercase tracking-[0.07em]">
              <th
                colSpan={6}
                className="px-4 py-1.5 text-zinc-700 border-r border-zinc-200"
              >
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="h-3 w-3 text-zinc-700" />
                  <span>Bagian A · Data Resmi MAGMA Indonesia (PVMBG)</span>
                </span>
              </th>
              <th colSpan={2} className="px-4 py-1.5 text-zinc-700 bg-white">
                <span className="inline-flex items-center gap-1.5">
                  <BarChart3 className="h-3 w-3 text-zinc-600" />
                  <span>Bagian B · Analitik ML</span>
                </span>
              </th>
            </tr>
            <tr className="bg-zinc-50 text-zinc-600 border-b border-zinc-200 text-[11px] uppercase tracking-wider">
              <th className="px-4 py-2.5 font-semibold">Judul / Lokasi Kajian</th>
              <th className="px-3.5 py-2.5 font-semibold">Waktu (WIB)</th>
              <th className="px-3.5 py-2.5 font-semibold text-right">Magnitudo</th>
              <th className="px-3.5 py-2.5 font-semibold text-right">Kedalaman</th>
              <th className="px-3.5 py-2.5 font-semibold">Intensitas</th>
              <th className="px-3.5 py-2.5 font-semibold border-r border-zinc-200">
                Potensi Tsunami
              </th>
              <th className="px-3.5 py-2.5 font-semibold bg-white">
                Profil Kesiapsiagaan
              </th>
              <th className="px-3 py-2.5 font-semibold text-right bg-white">
                Detail
              </th>
            </tr>
          </thead>

          <tbody className="divide-y divide-zinc-200/80">
            {records.length === 0 ? (
              <tr>
                <td
                  colSpan={8}
                  className="px-4 py-8 text-center text-zinc-500 text-xs"
                >
                  Tidak ada data kejadian gempa bumi pada rentang tanggal atau
                  filter klaster ini.
                </td>
              </tr>
            ) : (
              records.map((eq) => {
                const analysis = eq.preparedness_analysis;
                const isSelected = eq.id === selectedLocationId;
                const isTsunami = eq.berpotensi_tsunami === true;
                const isAnomaly = Boolean(eq.is_anomaly || analysis?.is_anomaly);
                const intensityText =
                  eq.intensitas && String(eq.intensitas).trim()
                    ? eq.intensitas
                    : "Belum dilaporkan";

                return (
                  <tr
                    key={eq.id}
                    onClick={() => onSelectLocation(eq)}
                    className={`cursor-pointer transition-colors ${
                      isSelected
                        ? "bg-zinc-100/90"
                        : "hover:bg-zinc-50/90 bg-white"
                    }`}
                  >
                    <td
                      className={`px-4 py-3 ${
                        isSelected
                          ? "border-l-[3px] border-l-zinc-900 pl-[13px]"
                          : ""
                      }`}
                    >
                      <div className="flex items-start gap-2">
                        <div className="font-semibold text-zinc-950 leading-snug">
                          {eq.judul || eq.lokasi || "-"}
                        </div>
                        {isAnomaly && (
                          <span className="shrink-0 px-1.5 py-0.5 rounded bg-red-100 text-red-800 border border-red-300 text-[10px] font-bold">
                            Anomali
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-zinc-500 mt-0.5">
                        {eq.kota_terdekat || eq.lokasi || ""}
                      </div>
                    </td>
                    <td className="px-3.5 py-3 text-zinc-700 whitespace-nowrap tabular-nums">
                      {formatEventDatetime(eq.local_datetime, eq.time_zone)}
                    </td>
                    <td className="px-3.5 py-3 text-right font-mono font-bold text-zinc-950 whitespace-nowrap tabular-nums">
                      {eq.magnitude ?? "-"} SR
                    </td>
                    <td className="px-3.5 py-3 text-right font-mono text-zinc-700 whitespace-nowrap tabular-nums">
                      {eq.kedalaman ?? "-"} km
                    </td>
                    <td className="px-3.5 py-3 text-zinc-700 whitespace-nowrap">
                      {intensityText}
                    </td>
                    <td className="px-3.5 py-3 whitespace-nowrap border-r border-zinc-200/80">
                      <span
                        className={`inline-flex items-center gap-1 font-semibold px-2 py-0.5 rounded text-[11px] ${
                          isTsunami
                            ? "bg-red-100 text-red-800 border border-red-300"
                            : "bg-zinc-100 text-zinc-700 border border-zinc-200"
                        }`}
                      >
                        <Waves className="h-3 w-3 shrink-0" />
                        <span>
                          {isTsunami ? "Berpotensi" : "Tidak Berpotensi"}
                        </span>
                      </span>
                    </td>
                    <td className="px-3.5 py-3 whitespace-nowrap">
                      <span
                        className="inline-flex items-center gap-1.5 font-bold px-2 py-0.5 rounded text-[11px]"
                        style={{
                          backgroundColor: `${analysis?.color || "#52525b"}18`,
                          color: analysis?.color || "#18181b",
                          border: `1px solid ${analysis?.color || "#d4d4d8"}55`,
                        }}
                      >
                        <span
                          className="h-2 w-2 rounded-full shrink-0"
                          style={{
                            backgroundColor: analysis?.color || "#52525b",
                          }}
                        />
                        {analysis?.profile_code}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-right text-zinc-400">
                      <ChevronRight className="h-4 w-4 inline-block" />
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
