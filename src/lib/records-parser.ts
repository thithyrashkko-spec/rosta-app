import * as XLSX from "xlsx";
import { format } from "date-fns";

export type TripRow = {
  date: string; shift: string; dispatched: string | null; returned: string | null;
  serviceCategory: string | null; emergency: string | null; tripCategory: string | null;
  o2: boolean; vehicle: string | null; emt1: string | null; emt2: string | null;
  driverName: string | null; assistantName: string | null;
};
export type SickRow = {
  date: string; name: string; designation: string | null; shift: string | null;
  mcNote: string | null; replacedBy: string | null; remarks: string | null;
};
export type ShiftNoteRow = {
  date: string; shift: "MORNING" | "EVENING" | "NIGHT";
  teams: number; sickLeave: number; calledIn: number; tripsDone: number; missedTrips: number;
};
export type RecordsParse = {
  trips: TripRow[]; sickLeave: SickRow[]; shiftNotes: ShiftNoteRow[]; warnings: string[];
};

function toDate(v: unknown): string | null {
  if (v instanceof Date && !isNaN(v.getTime())) return format(v, "yyyy-MM-dd");
  if (typeof v === "string" && v.trim()) {
    const d = new Date(v.trim());
    if (!isNaN(d.getTime())) return format(d, "yyyy-MM-dd");
  }
  return null;
}
function txt(v: unknown): string | null {
  const s = String(v ?? "").replace(/\s+/g, " ").trim();
  return s || null;
}
function num(v: unknown): number {
  const n = Number(v);
  return isNaN(n) ? 0 : n;
}
function normShift(v: unknown): "MORNING" | "EVENING" | "NIGHT" | null {
  const s = String(v ?? "").toLowerCase();
  if (s.includes("morn")) return "MORNING";
  if (s.includes("even") || s.includes("after") || s.includes("afternoon")) return "EVENING";
  if (s.includes("night")) return "NIGHT";
  return null;
}
function rowsOf(ws: XLSX.WorkSheet): any[][] {
  return XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: "" }) as any[][];
}
// Column lookup by header text. Exact match first, then "contains".
// Only the first occurrence of a header counts.
function columnFinder(header: any[]) {
  const names = header.map((h) => String(h ?? "").replace(/\s+/g, " ").trim().toLowerCase());
  return (wanted: string): number => {
    const exact = names.indexOf(wanted);
    if (exact >= 0) return exact;
    return names.findIndex((n) => n.includes(wanted));
  };
}

export function parseRecords(workbook: XLSX.WorkBook): RecordsParse {
  const warnings: string[] = [];
  const trips: TripRow[] = [];
  const sickLeave: SickRow[] = [];
  const shiftNotes: ShiftNoteRow[] = [];

  // ---- TRIPS DATA ----
  const tripsSheet = workbook.Sheets["TRIPS DATA"];
  if (tripsSheet) {
    const rows = rowsOf(tripsSheet);
    const hIdx = rows.findIndex((r) => r.some((c) => String(c).trim().toLowerCase() === "dispatched"));
    if (hIdx < 0) {
      warnings.push("TRIPS DATA: could not find the header row (Dispatched).");
    } else {
      const col = columnFinder(rows[hIdx]);
      const cDate = col("date"), cShift = col("shift"), cDisp = col("dispatched"), cRet = col("returned");
      const cCat = col("service category"), cEmerg = col("emergency"), cTrip = col("trip category");
      const cO2 = col("o2"), cVeh = col("vehicle"), cEmt1 = col("emt/ema 1"), cEmt2 = col("emt/ema 2");
      const cDriver = col("name of driver"), cAssist = col("vehicle assist");
      for (let r = hIdx + 1; r < rows.length; r++) {
        const row = rows[r];
        const date = toDate(row[cDate]);
        if (!date) continue;
        const shift = normShift(row[cShift]) ?? txt(row[cShift]) ?? "UNKNOWN";
        const o2raw = String(row[cO2] ?? "").trim().toLowerCase();
        trips.push({
          date,
          shift,
          dispatched: txt(row[cDisp]),
          returned: txt(row[cRet]),
          serviceCategory: txt(row[cCat]),
          emergency: txt(row[cEmerg]),
          tripCategory: txt(row[cTrip]),
          o2: o2raw === "yes" || o2raw === "y" || o2raw === "true" || o2raw === "1",
          vehicle: txt(row[cVeh]),
          emt1: txt(row[cEmt1]),
          emt2: txt(row[cEmt2]),
          driverName: txt(row[cDriver]),
          assistantName: txt(row[cAssist]),
        });
      }
    }
  }
  if (trips.length === 0) warnings.push("TRIPS DATA: no trips found.");

  // ---- SICK LEAVE (register: columns A-H) ----
  const sickSheet = workbook.Sheets["SICK LEAVE"];
  if (sickSheet) {
    const rows = rowsOf(sickSheet).map((r) => r.slice(0, 8));
    const hIdx = rows.findIndex((r) => r.some((c) => String(c).trim().toLowerCase() === "replaced by (called in"));
    const hdr = hIdx >= 0 ? hIdx : rows.findIndex((r) => r.some((c) => String(c).trim().toLowerCase() === "sno"));
    if (hdr >= 0) {
      const col = columnFinder(rows[hdr]);
      const cDate = col("date"), cName = col("name"), cDes = col("designation"), cShift = col("shift");
      const cMc = col("mc"), cRep = col("replaced by"), cRem = col("remarks");
      for (let r = hdr + 1; r < rows.length; r++) {
        const row = rows[r];
        const name = txt(row[cName]);
        const date = toDate(row[cDate]);
        if (!name || !date) continue;
        sickLeave.push({
          date, name,
          designation: txt(row[cDes]),
          shift: txt(row[cShift]),
          mcNote: txt(row[cMc]),
          replacedBy: txt(row[cRep]),
          remarks: txt(row[cRem]),
        });
      }
    }
  }
  if (sickLeave.length === 0) warnings.push("SICK LEAVE: no sick-leave entries found (the register may be empty).");

  // ---- DAILY LOG & SUMMARY ----
  // Shift blocks start at columns B (NIGHT), H (MORNING), N (EVENING). Each block:
  // Teams, Sick Leave, Called In, Total, TRIPS DONE, Missed Trips.
  const logSheet = workbook.Sheets["DAILY LOG & SUMMARY"];
  if (logSheet) {
    const rows = rowsOf(logSheet);
    const blocks: { start: number; shift: "NIGHT" | "MORNING" | "EVENING" }[] = [
      { start: 1, shift: "NIGHT" },
      { start: 7, shift: "MORNING" },
      { start: 13, shift: "EVENING" },
    ];
    for (let r = 0; r < rows.length; r++) {
      const date = toDate(rows[r][0]);
      if (!date) continue;
      for (const b of blocks) {
        const teams = num(rows[r][b.start]);
        const sick = num(rows[r][b.start + 1]);
        const called = num(rows[r][b.start + 2]);
        const trips = num(rows[r][b.start + 4]);
        const missed = num(rows[r][b.start + 5]);
        if (teams + sick + called + trips + missed === 0) continue;
        shiftNotes.push({
          date, shift: b.shift,
          teams, sickLeave: sick, calledIn: called, tripsDone: trips, missedTrips: missed,
        });
      }
    }
  }
  if (shiftNotes.length === 0) warnings.push("DAILY LOG & SUMMARY: no non-zero rows found.");

  return { trips, sickLeave, shiftNotes, warnings };
}
