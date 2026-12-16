"use client";

import { useEffect, useState } from "react";
import { addMonths, endOfMonth, format, startOfMonth } from "date-fns";

type Period = {
  id: string; staffId: string; staffName: string; start: string; end: string;
  leaveType: string; status: string; note: string | null;
};

export function LeaveCalendarView({ isAdmin }: { isAdmin: boolean }) {
  const [month, setMonth] = useState(() => startOfMonth(new Date()));
  const [periods, setPeriods] = useState<Period[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const first = month;
  const last = endOfMonth(month);
  const days = Array.from({ length: last.getDate() }, (_, i) => new Date(first.getFullYear(), first.getMonth(), i + 1));

  function load() {
    fetch(`/api/leave-calendar?start=${format(first, "yyyy-MM-dd")}&end=${format(last, "yyyy-MM-dd")}`)
      .then((r) => r.json())
      .then((d) => {
        setPeriods(d.periods ?? []);
        setMessage(d.message ?? null);
      });
  }

  useEffect(() => { load(); }, [month]); // eslint-disable-line react-hooks/exhaustive-deps

  async function confirm(id: string) {
    setBusy(id);
    await fetch(`/api/leave-periods/${id}/confirm`, { method: "POST" });
    setBusy(null);
    load();
  }

  const pending = periods.filter((p) => p.status === "PENDING");
  const staffRows = Array.from(new Map(periods.map((p) => [p.staffId, p.staffName])).entries());

  function coverOn(staffId: string, day: Date) {
    const key = format(day, "yyyy-MM-dd");
    return periods.find((p) => p.staffId === staffId && p.start <= key && p.end >= key);
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <button onClick={() => setMonth(addMonths(month, -1))} className="rounded-md border border-border bg-white px-2.5 py-1.5 text-sm hover:bg-gray-50">← Prev</button>
        <span className="min-w-40 text-center text-sm font-medium">{format(month, "MMMM yyyy")}</span>
        <button onClick={() => setMonth(addMonths(month, 1))} className="rounded-md border border-border bg-white px-2.5 py-1.5 text-sm hover:bg-gray-50">Next →</button>
      </div>

      {message && <p className="text-sm text-amber-700">{message}</p>}

      {isAdmin && pending.length > 0 && (
        <section className="rounded-xl border border-amber-200 bg-amber-50 p-4">
          <h2 className="mb-2 text-sm font-semibold text-amber-900">Waiting for confirmation ({pending.length})</h2>
          <div className="space-y-2 text-sm">
            {pending.map((p) => (
              <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-white p-2">
                <span>
                  <span className="font-medium">{p.staffName}</span> · {p.leaveType} · {p.start} to {p.end}
                  {p.note ? <span className="text-gray-400"> · {p.note}</span> : null}
                </span>
                <button
                  onClick={() => confirm(p.id)}
                  disabled={busy === p.id}
                  className="rounded-md bg-gray-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-gray-800 disabled:opacity-60"
                >
                  {busy === p.id ? "Confirming…" : "Confirm"}
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="overflow-x-auto rounded-xl border border-border bg-white p-4">
        <table className="min-w-full border-collapse text-xs">
          <thead>
            <tr className="bg-gray-50">
              <th className="sticky left-0 border border-border bg-gray-50 px-2 py-1 text-left">Staff</th>
              {days.map((d) => (
                <th key={d.toISOString()} className="border border-border px-1 py-1 text-center font-normal">
                  {format(d, "d")}
                  <div className="text-[9px] text-gray-400">{format(d, "EEE")}</div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {staffRows.map(([staffId, name]) => (
              <tr key={staffId}>
                <td className="sticky left-0 border border-border bg-white px-2 py-1 font-medium whitespace-nowrap">{name}</td>
                {days.map((d) => {
                  const p = coverOn(staffId, d);
                  const cls = !p
                    ? ""
                    : p.status === "CONFIRMED"
                    ? "bg-teal-500 text-white"
                    : "border-2 border-dashed border-amber-500 bg-amber-50 text-amber-800";
                  return (
                    <td key={d.toISOString()} className={`border border-border px-1 py-1 text-center ${cls}`} title={p ? `${p.leaveType} (${p.status.toLowerCase()})` : ""}>
                      {p ? p.leaveType.slice(0, 2).toUpperCase() : ""}
                    </td>
                  );
                })}
              </tr>
            ))}
            {staffRows.length === 0 && (
              <tr><td colSpan={days.length + 1} className="py-6 text-center text-gray-400">No leave this month.</td></tr>
            )}
          </tbody>
        </table>
        <div className="mt-3 flex gap-4 text-xs text-gray-500">
          <span><span className="mr-1 inline-block h-3 w-3 bg-teal-500 align-middle" />Confirmed</span>
          <span><span className="mr-1 inline-block h-3 w-3 border-2 border-dashed border-amber-500 align-middle" />Pending</span>
        </div>
      </section>
    </div>
  );
}
