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

// Your Excel week tabs start two days before the Sunday (Friday and Saturday
// carry over from the previous week), so the sheet shows 9 days.
const DAYS_BEFORE = 2;
const WINDOW_DAYS = 9;

const TEAL = "#19B3B7";
const GREY = "#A6A6A6";
const GREEN = "#92D050";
const BLUE = "#00B0F0";
const YELLOW = "#FFF2CC";
const RED = "#FF0000";

function ymd(d: Date) {
  return format(d, "yyyy-MM-dd");
}

// Long, all-caps duty names (RELEASE TO GENERAL TRANSPORT, ANNUAL LEAVE)
// are shown as one grey bar across the row, like the Excel sheet.
function isPhrase(d: DutyCode) {
  const name = d.name.trim();
  return name.includes(" ") && name === name.toUpperCase() && !name.includes("(");
}

function cellStyle(d: DutyCode | null): CSSProperties {
  if (!d) return { background: "#FFFFFF", color: "#000000" };
  if (isPhrase(d)) {
    return { background: GREY, color: "#000000", fontWeight: 700, fontStyle: "italic" };
  }
  const code = d.code.toUpperCase();
  if (code === "OFF") {
    return { background: "#000000", color: "#FFFFFF", fontWeight: 700 };
  }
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

export function SheetView({
  staff,
  dutyCodes,
  team,
}: {
  staff: Staff[];
  dutyCodes: DutyCode[];
  team: { name: string; departmentUnit: string | null } | null;
}) {
  const [weekStart, setWeekStart] = useState(() =>
    startOfWeek(new Date(), { weekStartsOn: 0 })
  );
  const [entries, setEntries] = useState<Record<string, string | null>>({});
  const [loading, setLoading] = useState(false);

  const days = useMemo(
    () =>
      Array.from({ length: WINDOW_DAYS }, (_, i) =>
        addDays(weekStart, i - DAYS_BEFORE)
      ),
    [weekStart]
  );
  const mainDays = days.slice(DAYS_BEFORE); // the 7 Sunday-Saturday days

  const dutyById = useMemo(
    () => new Map(dutyCodes.map((d) => [d.id, d])),
    [dutyCodes]
  );

  useEffect(() => {
    setLoading(true);
    fetch(`/api/rota?start=${ymd(days[0])}&end=${ymd(days[days.length - 1])}`)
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

  // Sections as they appear on the sheet: one teal banner per role.
  const sections = useMemo(() => {
    const map = new Map<string, { title: string; members: Staff[] }>();
    for (const s of staff) {
      const title = `${s.department ? s.department + " " : ""}${s.designation || "Staff"}`.toUpperCase();
      if (!map.has(title)) map.set(title, { title, members: [] });
      map.get(title)!.members.push(s);
    }
    return Array.from(map.values());
  }, [staff]);

  const COLS = 4 + WINDOW_DAYS + 5; // SNO, designation, name, RC, days, M, A, N, OFF, total

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <button
          onClick={() => setWeekStart(addDays(weekStart, -7))}
          className="rounded-md border border-border bg-white px-2.5 py-1.5 text-sm hover:bg-gray-50"
        >
          ← Prev week
        </button>
        <button
          onClick={() => setWeekStart(startOfWeek(new Date(), { weekStartsOn: 0 }))}
          className="rounded-md border border-border bg-white px-2.5 py-1.5 text-sm hover:bg-gray-50"
        >
          This week
        </button>
        <button
          onClick={() => setWeekStart(addDays(weekStart, 7))}
          className="rounded-md border border-border bg-white px-2.5 py-1.5 text-sm hover:bg-gray-50"
        >
          Next week →
        </button>
        <button
          onClick={() => window.print()}
          className="ml-auto rounded-md border border-border bg-white px-2.5 py-1.5 text-sm hover:bg-gray-50"
        >
          Print / PDF
        </button>
        {loading && <span className="text-xs text-gray-400">Loading…</span>}
      </div>

      <div className="overflow-x-auto bg-white p-4 print:p-0" style={{ fontFamily: "Calibri, Arial, sans-serif" }}>
        {/* Letterhead block, like the top of each Excel tab */}
        <div className="mb-3 flex items-start justify-between gap-6 text-sm">
          <div>
            <div style={{ fontFamily: "Times New Roman, serif", fontWeight: 700, fontSize: 14 }}>
              {team?.name || "Male' Republic of Maldives"}
            </div>
            <div style={{ fontFamily: "Times New Roman, serif" }}>Reg. No.:</div>
          </div>
          <div className="text-right">
            <div>
              <span className="font-bold">Department / Unit:</span>{" "}
              {team?.departmentUnit || ""}
            </div>
            <div>
              <span className="font-bold">From:</span>{" "}
              {format(mainDays[0], "d-MMMM-yyyy")}{" "}
              <span className="font-bold">TO</span>{" "}
              {format(mainDays[6], "d-MMMM-yyyy")}
            </div>
          </div>
        </div>

        <table className="border-collapse text-[11px]" style={{ minWidth: 900 }}>
          <thead>
            <tr>
              <th rowSpan={2} className="border border-black px-1 py-0.5 text-center">SNO</th>
              <th rowSpan={2} className="border border-black px-1 py-0.5 text-left">Designation</th>
              <th rowSpan={2} className="border border-black px-1 py-0.5 text-left">Name</th>
              <th rowSpan={2} className="border border-black px-1 py-0.5 text-center">RC. No</th>
              {days.map((d) => (
                <th
                  key={`dn-${ymd(d)}`}
                  className="border border-black px-1 py-0.5 text-center"
                  style={{ fontStyle: "italic", fontWeight: 700 }}
                >
                  {format(d, "EEEE")}
                </th>
              ))}
              <th className="border border-black px-1 py-0.5 text-center" colSpan={5}>
                Totals
              </th>
            </tr>
            <tr>
              {days.map((d) => (
                <th key={`dt-${ymd(d)}`} className="border border-black px-1 py-0.5 text-center font-bold">
                  {format(d, "dd-MMM-yy")}
                </th>
              ))}
              {["M", "A", "N", "OFF", "Total"].map((h) => (
                <th key={h} className="border border-black px-1 py-0.5 text-center font-bold">
                  {h}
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
                mainDays={mainDays}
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
  mainDays,
  dutyOn,
  cols,
}: {
  title: string;
  members: Staff[];
  days: Date[];
  mainDays: Date[];
  dutyOn: (staffId: string, date: Date) => DutyCode | null;
  cols: number;
}) {
  return (
    <>
      <tr>
        <td
          colSpan={cols}
          className="border border-black px-2 py-1 text-center text-white"
          style={{ background: TEAL, fontWeight: 700, fontSize: 12, letterSpacing: "0.2em" }}
        >
          {title}
        </td>
      </tr>
      {members.map((s, i) => {
        const cells = days.map((d) => dutyOn(s.id, d));

        // Totals count only the 7 Sunday-Saturday days, like the Excel sheet.
        const main = mainDays.map((d) => dutyOn(s.id, d));
        let m = 0, a = 0, n = 0, off = 0;
        for (const d of main) {
          if (!d || isPhrase(d)) continue;
          const c = d.code.toUpperCase();
          if (c === "OFF") off++;
          else if (c.startsWith("M")) m++;
          else if (c.startsWith("A")) a++;
          else if (c.startsWith("N")) n++;
        }

        // A full row of the same long status (e.g. RELEASE TO GENERAL TRANSPORT)
        // is drawn as one merged grey bar, like the Excel sheet.
        const first = cells[0];
        const fullPhrase =
          first && isPhrase(first) && cells.every((c) => c && c.id === first.id);

        return (
          <tr key={s.id}>
            <td className="border border-black px-1 text-center" style={{ background: "#FFFFFF" }}>
              {i + 1}
            </td>
            <td className="border border-black px-1">{s.designation || ""}</td>
            <td className="border border-black px-1 font-bold">{s.name}</td>
            <td className="border border-black px-1 text-center">{s.rcNo || ""}</td>
            {fullPhrase ? (
              <td
                colSpan={WINDOW_DAYS}
                className="border border-black px-1 text-center"
                style={cellStyle(first)}
              >
                {cellText(first)}
              </td>
            ) : (
              cells.map((d, idx) => (
                <td
                  key={idx}
                  className="border border-black px-1 text-center"
                  style={cellStyle(d)}
                >
                  {d ? cellText(d) : ""}
                </td>
              ))
            )}
            <td className="border border-black px-1 text-center">{fullPhrase ? "" : m}</td>
            <td className="border border-black px-1 text-center">{fullPhrase ? "" : a}</td>
            <td className="border border-black px-1 text-center">{fullPhrase ? "" : n}</td>
            <td className="border border-black px-1 text-center">{fullPhrase ? "" : off}</td>
            <td className="border border-black px-1 text-center">{fullPhrase ? "" : m + a + n + off}</td>
          </tr>
        );
      })}
    </>
  );
}
