"use client";

import { useEffect, useState } from "react";
import { format, startOfMonth, endOfMonth } from "date-fns";

type Note = { date: string; shift: string; teams: number; sickLeave: number; calledIn: number; tripsDone: number; missedTrips: number };
type Sick = { date: string; name: string; designation: string | null; shift: string | null; mcNote: string | null; replacedBy: string | null; remarks: string | null };
type Person = { name: string; role: string; total: number; byDate: Record<string, number> };

const SHIFTS = ["NIGHT", "MORNING", "EVENING"];

export function RecordsView() {
  const [month, setMonth] = useState(() => format(new Date(), "yyyy-MM"));
  const [data, setData] = useState<{ shiftNotes: Note[]; sickLeave: Sick[]; people: Person[] } | null>(null);

  useEffect(() => {
    const first = startOfMonth(new Date(month + "-01T00:00:00"));
    const last = endOfMonth(first);
    fetch(`/api/records?start=${format(first, "yyyy-MM-dd")}&end=${format(last, "yyyy-MM-dd")}`)
      .then((r) => r.json())
      .then(setData);
  }, [month]);

  const dates = Array.from(new Set((data?.shiftNotes ?? []).map((n) => n.date))).sort();
  const todayStr = format(new Date(), "yyyy-MM-dd");
  const noteFor = (date: string, shift: string) =>
    data?.shiftNotes.find((n) => n.date === date && n.shift === shift);

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <label className="text-sm font-medium">Month</label>
        <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="rounded-md border border-border px-3 py-2 text-sm" />
      </div>

      <section className="overflow-x-auto rounded-xl border border-border bg-white p-4">
        <h2 className="mb-3 text-sm font-semibold">Daily log</h2>
        <table className="min-w-full border-collapse text-xs">
          <thead>
            <tr className="bg-gray-50">
              <th className="border border-border px-2 py-1 text-left">Date</th>
              {SHIFTS.map((s) => (
                <th key={s} colSpan={5} className="border border-border px-2 py-1 text-center">{s}</th>
              ))}
            </tr>
            <tr className="bg-gray-50">
              <th className="border border-border px-2 py-1" />
              {SHIFTS.map((s) =>
                ["Teams", "Sick", "Called in", "Trips done", "Missed"].map((h) => (
                  <th key={`${s}-${h}`} className="border border-border px-2 py-1 font-normal">{h}</th>
                ))
              )}
            </tr>
          </thead>
          <tbody>
            {dates.map((d) => (
              <tr key={d} className={d < todayStr ? "bg-gray-100 text-gray-500" : ""}>
                <td className="border border-border px-2 py-1">{d}{d < todayStr ? " · past" : ""}</td>
                {SHIFTS.map((s) => {
                  const n = noteFor(d, s);
                  return ["teams", "sickLeave", "calledIn", "tripsDone", "missedTrips"].map((k) => (
                    <td key={`${d}-${s}-${k}`} className="border border-border px-2 py-1 text-center">
                      {n ? (n as any)[k] : ""}
                    </td>
                  ));
                })}
              </tr>
            ))}
            {dates.length === 0 && (
              <tr><td colSpan={16} className="py-6 text-center text-gray-400">No daily-log rows for this month yet.</td></tr>
            )}
          </tbody>
        </table>
      </section>

      <section className="rounded-xl border border-border bg-white p-4">
        <h2 className="mb-3 text-sm font-semibold">Trips per person</h2>
        <div className="space-y-1 text-sm">
          {(data?.people ?? []).map((p) => (
            <div key={`${p.role}-${p.name}`} className="flex justify-between border-b border-border py-1">
              <span>{p.name} <span className="text-xs text-gray-400">({p.role})</span></span>
              <span className="font-medium">{p.total}</span>
            </div>
          ))}
          {data && data.people.length === 0 && <p className="text-gray-400">No trips recorded this month.</p>}
        </div>
      </section>

      <section className="overflow-x-auto rounded-xl border border-border bg-white p-4">
        <h2 className="mb-3 text-sm font-semibold">Sick leave</h2>
        <table className="min-w-full border-collapse text-xs">
          <thead>
            <tr className="bg-gray-50">
              {["Date", "Name", "Designation", "Shift", "MC note", "Replaced by", "Remarks"].map((h) => (
                <th key={h} className="border border-border px-2 py-1 text-left">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {(data?.sickLeave ?? []).map((s, i) => (
              <tr key={i}>
                <td className="border border-border px-2 py-1">{s.date}</td>
                <td className="border border-border px-2 py-1">{s.name}</td>
                <td className="border border-border px-2 py-1">{s.designation ?? ""}</td>
                <td className="border border-border px-2 py-1">{s.shift ?? ""}</td>
                <td className="border border-border px-2 py-1">{s.mcNote ?? ""}</td>
                <td className="border border-border px-2 py-1">{s.replacedBy ?? ""}</td>
                <td className="border border-border px-2 py-1">{s.remarks ?? ""}</td>
              </tr>
            ))}
            {data && data.sickLeave.length === 0 && (
              <tr><td colSpan={7} className="py-6 text-center text-gray-400">No sick leave this month.</td></tr>
            )}
          </tbody>
        </table>
      </section>
    </div>
  );
}
