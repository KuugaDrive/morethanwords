import React from "react";
import { ChevronRight, Table2 } from "lucide-react";

export default function VolcanoTable({
  records,
  selectedLocationId,
  onSelectLocation,
  activeClusterFilter,
}) {
  return (
    <section
      aria-label="Daftar Lokasi Gunung Api"
      className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden"
    >
      <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Table2 className="h-4 w-4 text-slate-700" />
          <h2 className="text-sm font-bold text-slate-900">
            Daftar Lokasi &amp; Pemetaan Profil Kesiapsiagaan
          </h2>
        </div>
        <span className="text-xs text-slate-600">
          {records.length} lokasi
          {activeClusterFilter !== null ? " (sesuai filter klaster)" : ""} · Klik
          baris untuk membuka detail
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 text-slate-700 border-b border-slate-200">
            <tr>
              <th className="px-4 py-2.5 font-bold">Gunung Api</th>
              <th className="px-4 py-2.5 font-bold">Provinsi</th>
              <th className="px-4 py-2.5 font-bold">
                Status Resmi (MAGMA / PVMBG)
              </th>
              <th className="px-4 py-2.5 font-bold text-right">Kejadian (30h)</th>
              <th className="px-4 py-2.5 font-bold text-right">Kolom Maks (m)</th>
              <th className="px-4 py-2.5 font-bold">
                Profil Kesiapsiagaan (ML)
              </th>
              <th className="px-3 py-2.5 font-bold text-right">Detail</th>
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-200">
            {records.length === 0 ? (
              <tr>
                <td
                  colSpan={7}
                  className="px-4 py-6 text-center text-slate-500"
                >
                  Tidak ada lokasi yang cocok dengan filter klaster saat ini.
                </td>
              </tr>
            ) : (
              records.map((volcano) => {
                const analysis = volcano.preparedness_analysis;
                const isSelected = volcano.id === selectedLocationId;

                return (
                  <tr
                    key={volcano.id}
                    onClick={() => onSelectLocation(volcano)}
                    className={`cursor-pointer transition-colors ${
                      isSelected
                        ? "bg-slate-100"
                        : "hover:bg-slate-50"
                    }`}
                  >
                    <td className="px-4 py-3 font-bold text-slate-900 whitespace-nowrap">
                      {volcano.name}
                    </td>
                    <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                      {volcano.province}
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-900 whitespace-nowrap">
                      {volcano.official_status}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-slate-800">
                      {volcano.event_count_30d}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-slate-800">
                      {volcano.max_column_height_m}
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
                          style={{ backgroundColor: analysis?.color || "#475569" }}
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
