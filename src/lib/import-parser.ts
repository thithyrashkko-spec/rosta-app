import * as XLSX from "xlsx";
import { format } from "date-fns";

export type ParsedStaff = { name: string; designation: string; rcNo: string | null };
export type ParsedAssignment = { staffName: string; date: string; code: string };
export type ParsedImport = {
  staff: ParsedStaff[];
  assignments: ParsedAssignment[];
  dateColumns: string[];
  warnings: string[];
};

// Collapse repeated spaces so "MOHAMED  MANIK" matches "MOHAMED MANIK".
function cleanName(v: unknown) {
  return String(v ?? "").replace(/\s+/g, " ").trim();
}

/**
 * Reads one week tab laid out as: SNO, Designation, Name, RC No, then one
 * column per day, with the actual dates in the row directly underneath.
 * Staff rows follow. A row where exactly one day cell holds a multi-word
 * all-caps phrase (e.g. "ANNUAL LEAVE") fills that status across every
 * date in the tab.
 */
export function parseRosterSheet(
  workbook: XLSX.WorkBook,
  sheetName: string
): ParsedImport {
  const warnings: string[] = [];
  const sheet = workbook.Sheets[sheetName];
  if (!sheet) {
    return {
      staff: [],
      assignments: [],
      dateColumns: [],
      warnings: [`Sheet "${sheetName}" not found in the workbook.`],
    };
  }

  const rows: any[][] = XLSX.utils.sheet_to_json(sheet, {
    header: 1,
    raw: true,
    defval: "",
  });

  let headerRowIdx = -1;
  let snoCol = -1;
  for (let r = 0; r < rows.length && headerRowIdx === -1; r++) {
    for (let c = 0; c < (rows[r]?.length ?? 0); c++) {
      const val = String(rows[r][c] ?? "")
        .trim()
        .toLowerCase()
        .replace(/\./g, "")
        .replace(/\s/g, "");
      if (val === "sno") {
        headerRowIdx = r;
        snoCol = c;
        break;
      }
    }
  }

  if (headerRowIdx === -1) {
    return {
      staff: [],
      assignments: [],
      dateColumns: [],
      warnings: [
        'Could not find a header row containing "SNO". Expected: SNO, Designation, Name, RC No, then one column per day.',
      ],
    };
  }

  const designationCol = snoCol + 1;
  const nameCol = snoCol + 2;
  const rcNoCol = snoCol + 3;
  const firstDayCol = snoCol + 4;

  const dateRowIdx = headerRowIdx + 1;
  const dateRow = rows[dateRowIdx] ?? [];
  const headerRow = rows[headerRowIdx] ?? [];
  const lastCol = Math.max(dateRow.length, headerRow.length);

  const dayColumns: { col: number; date: string }[] = [];
  for (let c = firstDayCol; c < lastCol; c++) {
    const raw = dateRow[c];
    let dateStr: string | null = null;
    if (raw instanceof Date && !isNaN(raw.getTime())) {
      dateStr = format(raw, "yyyy-MM-dd");
    } else if (typeof raw === "string" && raw.trim()) {
      const parsed = new Date(raw.trim());
      if (!isNaN(parsed.getTime())) dateStr = format(parsed, "yyyy-MM-dd");
    }
    if (dateStr) dayColumns.push({ col: c, date: dateStr });
  }

  if (dayColumns.length === 0) {
    warnings.push(
      "No dates found in the row directly below the headers (e.g. 23-Aug-26)."
    );
  }

  const staffMap = new Map<string, ParsedStaff>();
  const assignments: ParsedAssignment[] = [];

  let blankStreak = 0;
  for (let r = dateRowIdx + 1; r < rows.length; r++) {
    const row = rows[r] ?? [];
    const designation = cleanName(row[designationCol]);
    const name = cleanName(row[nameCol]);

    const rowIsBlank =
      !designation &&
      !name &&
      dayColumns.every(({ col }) => !String(row[col] ?? "").trim());

    if (rowIsBlank) {
      blankStreak++;
      if (blankStreak >= 3) break;
      continue;
    }
    blankStreak = 0;

    // Only real staff rows have a numeric SNO. Banners, totals, legends and
    // header repeats have no SNO, so they are skipped here.
    const snoRaw = String(row[snoCol] ?? "").trim();
    if (!name || !/^\d+$/.test(snoRaw)) continue;
    // Exclude header-like designations that appear in summary blocks.
    const badDesignation = /^(designation|staff|name|total)/i.test(designation);
    if (badDesignation) continue;

    const key = name.toLowerCase();
    if (!staffMap.has(key)) {
      const rc = String(row[rcNoCol] ?? "").trim();
      staffMap.set(key, {
        name,
        designation: designation || "Staff",
        rcNo: rc || null,
      });
    }

    const filledDayCells = dayColumns
      .map(({ col, date }) => ({ date, text: String(row[col] ?? "").trim() }))
      .filter((c) => c.text);

    const isFullWeekPhrase =
      filledDayCells.length === 1 && filledDayCells[0].text.includes(" ");

    if (isFullWeekPhrase) {
      const code = filledDayCells[0].text;
      for (const { date } of dayColumns) {
        assignments.push({ staffName: name, date, code });
      }
      continue;
    }

    for (const { col, date } of dayColumns) {
      const code = String(row[col] ?? "").trim();
      if (!code) continue;
      assignments.push({ staffName: name, date, code });
    }
  }

  return {
    staff: Array.from(staffMap.values()),
    assignments,
    dateColumns: dayColumns.map((d) => d.date),
    warnings,
  };
}
