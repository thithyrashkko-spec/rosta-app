"use client";

import { useState } from "react";
import * as XLSX from "xlsx";
import { parseRecords, type RecordsParse } from "@/lib/records-parser";

export function RecordsImportForm() {
  const [parsed, setParsed] = useState<RecordsParse | null>(null);
  const [result, setResult] = useState<{ tripsSaved: number; sickSaved: number; notesSaved: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setResult(null);
    try {
      const wb = XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: true });
      setParsed(parseRecords(wb));
    } catch {
      setError("Couldn't read that file. Make sure it's the .xlsx workbook.");
    }
  }

  async function handleImport() {
    if (!parsed) return;
    setBusy(true);
    setError(null);
    const res = await fetch("/api/import/records", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        trips: parsed.trips,
        sickLeave: parsed.sickLeave,
        shiftNotes: parsed.shiftNotes,
      }),
    });
    setBusy(false);
    if (!res.ok) {
      setError("Import failed. Check the file and try again.");
      return;
    }
    setResult(await res.json());
    setParsed(null);
  }

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-border bg-white p-6 space-y-4">
        <div className="space-y-1">
          <label className="text-sm font-medium">Excel workbook</label>
          <input type="file" accept=".xlsx" onChange={handleFile} className="mt-2 block text-sm" />
        </div>
        {error && <p className="text-sm text-red-600">{error}</p>}
      </div>

      {parsed && (
        <div className="rounded-xl border border-border bg-white p-6">
          <h2 className="mb-3 text-sm font-semibold">Preview</h2>
          {parsed.warnings.length > 0 && (
            <div className="mb-4 rounded-md bg-amber-50 p-3 text-sm text-amber-800">
              {parsed.warnings.map((w, i) => <div key={i}>{w}</div>)}
            </div>
          )}
          <ul className="space-y-1 text-sm text-gray-700">
            <li>{parsed.trips.length} trips</li>
            <li>{parsed.sickLeave.length} sick-leave entries</li>
            <li>{parsed.shiftNotes.length} daily-log rows (teams, called in, missed trips)</li>
          </ul>
          <button
            onClick={handleImport}
            disabled={busy}
            className="mt-5 rounded-md bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-800 disabled:opacity-60"
          >
            {busy ? "Importing…" : "Confirm import"}
          </button>
        </div>
      )}

      {result && (
        <div className="rounded-xl border border-border bg-white p-6">
          <h2 className="mb-3 text-sm font-semibold">Import complete</h2>
          <ul className="space-y-1 text-sm text-gray-700">
            <li>{result.tripsSaved} trips saved</li>
            <li>{result.sickSaved} sick-leave entries saved</li>
            <li>{result.notesSaved} daily-log rows saved</li>
          </ul>
        </div>
      )}
    </div>
  );
}
