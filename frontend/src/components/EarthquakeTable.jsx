import React from "react";
import { ChevronRight, Table2, Waves } from "lucide-react";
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
      className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden"
    >
      <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Table2 className="h-4 w-4 text-slate-700" />
          <h2 className="text-sm font-bold text-slate-900">
            Daftar Kejadian Gempa Bumi &amp; Pemetaan Profil Kesiapsiagaan
          </h2>
        </div>
        <span className="text-xs text-slate-600">
          {records.length} kejadian
          {activeClusterFilter !== null ? " (sesuai filter klaster)" : ""} · Klik
          baris untuk membuka detail
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 text-slate-700 border-b border-slate-200">
            <tr>
              <th className="px-4 py-2.5 font-bold">Judul / Lokasi Kajian</th>
              <th className="px-4 py-2.5 font-bold">Waktu Kejadian</th>
              <th className="px-4 py-2.5 font-bold text-right">Magnitudo</th>
              <th className="px-4 py-2.5 font-bold text-right">Kedalaman</th>
              <th className="px-4 py-2.5 font-bold">Intensitas</th>
              <th className="px-4 py-2.5 font-bold">Potensi Tsunami (Resmi)</th>
              <th className="px-4 py-2.5 font-bold">Profil Kesiapsiagaan (ML)</th>
              <th className="px-3 py-2.5 font-bold text-right">Detail</th>
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-200">
            {records.length === 0 ? (
              <tr>
                <td
                  colSpan={8}
                  className="px-4 py-6 text-center text-slate-500"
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
                const intensityText =
                  eq.intensitas && String(eq.intensitas).trim()
                    ? eq.intensitas
                    : "Belum dilaporkan";

                return (
                  <tr
                    key={eq.id}
                    onClick={() => onSelectLocation(eq)}
                    className={`cursor-pointer transition-colors ${
                      isSelected ? "bg-slate-100" : "hover:bg-slate-50"
                    }`}
                  >
                    <td className="px-4 py-3">
                      <div className="font-bold text-slate-900 leading-snug">
                        {eq.judul || eq.lokasi || "-"}
                      </div>
                      <div className="text-[11px] text-slate-600 mt-0.5">
                        {eq.kota_terdekat || eq.lokasi || ""}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                      {formatEventDatetime(eq.local_datetime, eq.time_zone)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                      {eq.magnitude ?? "-"} SR
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-slate-800 whitespace-nowrap">
                      {eq.kedalaman ?? "-"} km
                    </td>
                    <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                      {intensityText}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1 font-semibold px-2 py-0.5 rounded-full text-[11px] ${
                          isTsunami
                            ? "bg-red-100 text-red-800 border border-red-300"
                            : "bg-slate-100 text-slate-700 border border-slate-200"
                        }`}
                      >
                        <Waves className="h-3 w-3 shrink-0" />
                        <span>
                          {isTsunami
                            ? "Berpotensi Tsunami"
                            : "Tidak Berpotensi"}
                        </span>
                      </span>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className="inline-flex items-center gap-1.5 font-bold px-2.5 py-0.5 rounded-full"
                        style={{
                          backgroundColor: `${analysis?.color || "#475569"}18`,
                          color: analysis?.color || "#0f172a",
                          border: `1px solid ${analysis?.color || "#cbd5e1"}55`,
                        }}
                      >
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{
                            backgroundColor: analysis?.color || "#475569",
                          }}
                        />
                        {analysis?.profile_code}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-right text-slate-500">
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
