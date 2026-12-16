import * as XLSX from "xlsx";
import { format } from "date-fns";

export type LeaveEntry = {
  rcn: string | null;
  staffName: string;
  start: string;
  end: string;
  leaveType: string;
  note: string | null;
};
export type LeaveParse = { entries: LeaveEntry[]; warnings: string[] };

function toDate(v: unknown): string | null {
  if (v instanceof Date && !isNaN(v.getTime())) return format(v, "yyyy-MM-dd");
  if (typeof v === "string" && v.trim()) {
    const d = new Date(v.trim());
    if (!isNaN(d.getTime())) return format(d, "yyyy-MM-dd");
  }
  return null;
}
function clean(v: unknown): string {
  return String(v ?? "").replace(/\s+/g, " ").trim();
}

// Reads the "Leave Entry" sheet: RCN, Staff Name, Start Date, End Date,
// Leave Type, Note. Skips the example row and rows without a name or dates.
export function parseLeaveEntries(wb: XLSX.WorkBook): LeaveParse {
  const warnings: string[] = [];
  const entries: LeaveEntry[] = [];
  const ws = wb.Sheets["Leave Entry"];
  if (!ws) return { entries, warnings: ['No "Leave Entry" sheet found.'] };

  const rows: any[][] = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: "" }) as any[][];
  const hIdx = rows.findIndex((r) => r.some((c) => clean(c).toLowerCase() === "staff name"));
  if (hIdx < 0) return { entries, warnings: ['Could not find the "Staff Name" header.'] };

  const header = rows[hIdx].map((c) => clean(c).toLowerCase());
  const col = (name: string) => header.indexOf(name);
  const cRcn = col("rcn"), cName = col("staff name"), cStart = col("start date");
  const cEnd = col("end date"), cType = col("leave type"), cNote = col("note");

  for (let r = hIdx + 1; r < rows.length; r++) {
    const row = rows[r];
    const name = clean(row[cName]);
    if (!name || name.toUpperCase().startsWith("EXAMPLE")) continue;
    const start = toDate(row[cStart]);
    const end = toDate(row[cEnd]);
    const type = clean(row[cType]);
    if (!start || !end) {
      warnings.push(`${name}: missing start or end date, skipped.`);
      continue;
    }
    entries.push({
      rcn: clean(row[cRcn]) || null,
      staffName: name,
      start,
      end,
      leaveType: type || "Other",
      note: clean(row[cNote]) || null,
    });
  }
  return { entries, warnings };
}
