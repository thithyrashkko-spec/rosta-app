"use client";

import { useEffect, useMemo, useState } from "react";
import type { CSSProperties } from "react";
import { addDays, format, startOfWeek } from "date-fns";

type Staff = {
  id: string;
  name: string;
  designation: string | null;
  department: string | null;
  rcNo: string | null;
};
type DutyCode = {
  id: string;
  code: string;
  name: string;
  isWorkingDay: boolean;
  isLeave: boolean;
};

const DAYS = 7; // Sunday to Saturday, like the printed sheet
const TEAL = "#19B3B7";
const GREY = "#A6A6A6";
const GREEN = "#92D050";
const BLUE = "#00B0F0";
const YELLOW = "#FFF2CC";
const RED = "#FF0000";

function ymd(d: Date) {
  return format(d, "yyyy-MM-dd");
}

// Long all-caps names (RELEASE TO GENERAL TRANSPORT, ANNUAL LEAVE) are drawn
// as one bar across the row, like the printed sheet.
function isPhrase(d: DutyCode) {
  const name = d.name.trim();
  return name.includes(" ") && name === name.toUpperCase() && !name.includes("(");
}

function cellStyle(d: DutyCode | null): CSSProperties {
  if (!d) return { background: "#FFFFFF", color: "#000000" };
  if (isPhrase(d)) {
    const bg = d.name.toUpperCase().includes("ANNUAL") ? YELLOW : GREY;
    return { background: bg, color: "#000000", fontWeight: 700 };
  }
  const code = d.code.toUpperCase();
  if (code === "OFF") return { background: "#000000", color: "#FFFFFF", fontWeight: 700 };
  let background = "#FFFFFF";
  if (code === "N" || code.startsWith("N(")) background = GREEN;
  else if (code.includes("(BS)")) background = BLUE;
  else if (code.includes("(VA)")) background = YELLOW;
  const color = code.includes("(VC)") ? RED : "#000000";
  return { background, color, fontWeight: 700 };
}

function cellText(d: DutyCode) {
  return isPhrase(d) ? d.name : d.code;
}

// Banner text as on the printed sheet: "AMBULANCE DRIVERS", "AMBULANCE ATTENDANTS".
function sectionTitle(dept: string | null, designation: string | null) {
  const des = (designation ?? "").toLowerCase();
  const label = des.includes("vehicle assistant")
    ? "ATTENDANTS"
    : des.includes("driver")
    ? "DRIVERS"
    : (designation ?? "STAFF").toUpperCase();
  return `${dept ? dept.toUpperCase() + " " : ""}${label}`;
}

export function SheetView({
  staff,
  dutyCodes,
  team,
}: {
  staff: Staff[];
  dutyCodes: DutyCode[];
  team: { name: string; departmentUnit: string | null } | null;
}) {
  const [weekStart, setWeekStart] = useState(() => startOfWeek(new Date(), { weekStartsOn: 0 }));
  const [entries, setEntries] = useState<Record<string, string | null>>({});
  const [loading, setLoading] = useState(false);

  const days = useMemo(
    () => Array.from({ length: DAYS }, (_, i) => addDays(weekStart, i)),
    [weekStart]
  );
  const dutyById = useMemo(() => new Map(dutyCodes.map((d) => [d.id, d])), [dutyCodes]);

  useEffect(() => {
    setLoading(true);
    fetch(`/api/rota?start=${ymd(days[0])}&end=${ymd(days[DAYS - 1])}`)
      .then((r) => r.json())
      .then((data: { entries: { staffId: string; date: string; dutyCodeId: string | null }[] }) => {
        const map: Record<string, string | null> = {};
        for (const e of data.entries) map[`${e.staffId}__${e.date}`] = e.dutyCodeId;
        setEntries(map);
      })
      .finally(() => setLoading(false));
  }, [days]);

  function dutyOn(staffId: string, date: Date): DutyCode | null {
    const id = entries[`${staffId}__${ymd(date)}`];
    return id ? dutyById.get(id) ?? null : null;
  }

  // Group staff into sections in their saved order (one banner per role).
  const sections = useMemo(() => {
    const map = new Map<string, { title: string; members: Staff[] }>();
    for (const s of staff) {
      const title = sectionTitle(s.department, s.designation);
      if (!map.has(title)) map.set(title, { title, members: [] });
      map.get(title)!.members.push(s);
    }
    return Array.from(map.values());
  }, [staff]);

  const COLS = 4 + DAYS; // SNO, designation, name, RC No, then the days

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <button onClick={() => setWeekStart(addDays(weekStart, -7))} className="rounded-md border border-border bg-white px-2.5 py-1.5 text-sm hover:bg-gray-50">← Prev week</button>
        <button onClick={() => setWeekStart(startOfWeek(new Date(), { weekStartsOn: 0 }))} className="rounded-md border border-border bg-white px-2.5 py-1.5 text-sm hover:bg-gray-50">This week</button>
        <button onClick={() => setWeekStart(addDays(weekStart, 7))} className="rounded-md border border-border bg-white px-2.5 py-1.5 text-sm hover:bg-gray-50">Next week →</button>
        <button onClick={() => window.print()} className="ml-auto rounded-md border border-border bg-white px-2.5 py-1.5 text-sm hover:bg-gray-50">Print / PDF</button>
        {loading && <span className="text-xs text-gray-400">Loading…</span>}
      </div>

      <div className="overflow-x-auto bg-white p-4 print:p-0" style={{ fontFamily: "Calibri, Arial, sans-serif" }}>
        {/* Letterhead block, as at the top of the printed sheet */}
        <div className="mb-2 flex items-start justify-between gap-6 text-sm">
          <div>
            <div style={{ fontFamily: "Times New Roman, serif" }}>{team?.name || "Male' Republic of Maldives"}</div>
            <div style={{ fontFamily: "Times New Roman, serif" }}>Reg. No.:</div>
          </div>
          <div className="text-right">
            <div>
              <span style={{ fontFamily: "Times New Roman, serif" }}>Department / Unit:</span>{" "}
              <span className="font-bold">{team?.departmentUnit || ""}</span>
            </div>
            <div>
              <span style={{ fontFamily: "Times New Roman, serif" }}>From:</span>{" "}
              <span className="font-bold">{format(days[0], "d- MMMM - yyyy")}</span>{" "}
              <span style={{ fontFamily: "Times New Roman, serif" }}>TO</span>{" "}
              <span className="font-bold">{format(days[DAYS - 1], "d- MMMM - yyyy")}</span>
            </div>
          </div>
        </div>

        <table className="border-collapse text-[11px]" style={{ tableLayout: "fixed", width: 1041 }}>
          <colgroup>
            <col style={{ width: 36 }} />
            <col style={{ width: 80 }} />
            <col style={{ width: 190 }} />
            <col style={{ width: 70 }} />
            {days.map((d) => (
              <col key={`c-${ymd(d)}`} style={{ width: 95 }} />
            ))}
          </colgroup>
          <thead>
            <tr>
              <th rowSpan={2} className="border border-black px-1 py-0.5 text-center">SNO</th>
              <th colSpan={2} className="border border-black px-1 py-0.5 text-left">Name and Designation</th>
              <th rowSpan={2} className="border border-black px-1 py-0.5 text-center">RC. No</th>
              {days.map((d) => {
                const weekend = [5, 6].includes(d.getDay());
                return (
                  <th
                    key={`dn-${ymd(d)}`}
                    className="border border-black px-1 py-0.5 text-center"
                    style={{ fontStyle: "italic", fontWeight: 700, background: weekend ? GREY : "#FFFFFF" }}
                  >
                    {format(d, "EEEE")}
                  </th>
                );
              })}
            </tr>
            <tr>
              <th className="border border-black px-1 py-0.5 text-left font-normal" />
              <th className="border border-black px-1 py-0.5 text-left font-normal" />
              {days.map((d) => (
                <th key={`dt-${ymd(d)}`} className="border border-black px-1 py-0.5 text-center font-bold" style={{ fontSize: 10 }}>
                  {format(d, "dd-MMM-yy")}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sections.map((section) => (
              <SectionRows
                key={section.title}
                title={section.title}
                members={section.members}
                days={days}
                dutyOn={dutyOn}
                cols={COLS}
              />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function SectionRows({
  title,
  members,
  days,
  dutyOn,
  cols,
}: {
  title: string;
  members: Staff[];
  days: Date[];
  dutyOn: (staffId: string, date: Date) => DutyCode | null;
  cols: number;
}) {
  return (
    <>
      <tr>
        <td
          colSpan={cols}
          className="border border-black px-2 py-1 text-center text-white"
          style={{ background: TEAL, fontWeight: 700, fontSize: 12, letterSpacing: "0.35em" }}
        >
          {title}
        </td>
      </tr>
      {members.map((s, i) => {
        const cells = days.map((d) => dutyOn(s.id, d));
        const first = cells[0];
        const fullPhrase = !!first && isPhrase(first) && cells.every((c) => c && c.id === first.id);
        return (
          <tr key={s.id}>
            <td className="border border-black px-1 text-center">{i + 1}</td>
            <td className="border border-black px-1">{s.designation || ""}</td>
            <td className="border border-black px-1 whitespace-nowrap overflow-hidden">{s.name}</td>
            <td className="border border-black px-1 text-center">{s.rcNo || ""}</td>
            {fullPhrase ? (
              <td colSpan={DAYS} className="border border-black px-1 text-center" style={cellStyle(first)}>
                {cellText(first!)}
              </td>
            ) : (
              cells.map((d, idx) => (
                <td key={idx} className="border border-black px-1 text-center" style={cellStyle(d)}>
                  {d ? cellText(d) : ""}
                </td>
              ))
            )}
          </tr>
        );
      })}
    </>
  );
}
