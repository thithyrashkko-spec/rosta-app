"use client";

import { useEffect, useMemo, useState } from "react";
import { format, startOfWeek } from "date-fns";

const WEEKDAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

type DutyCode = { id: string; name: string; color: string };
type StaffRow = {
  id: string;
  name: string;
  department: string | null;
  designation: string | null;
  isSenior: boolean;
  skip: boolean;
  fixedDutyCodeIds: string[];
  fixedWeekdayDutyCodeIds: Record<number, string>;
};
type ShiftRule = {
  dutyCodeId: string;
  dutyCodeName: string;
  dutyCodeColor: string;
  minStaff: number;
  maxStaff: number;
  minSenior: number;
  weeklyFewest: number | null;
  weeklyMost: number | null;
  maxInRow: number | null;
  priority: number;
};

export function SmartRosterView({
  staff: initialStaff,
  dutyCodes,
}: {
  staff: StaffRow[];
  dutyCodes: DutyCode[];
}) {
  const [seniorLabel, setSeniorLabel] = useState("Senior");
  const [seniorLabelPlural, setSeniorLabelPlural] = useState("Seniors");
  const [totalFewest, setTotalFewest] = useState<number | "">("");
  const [totalMost, setTotalMost] = useState<number | "">("");
  const [offFewest, setOffFewest] = useState<number | "">("");
  const [offMost, setOffMost] = useState<number | "">("");
  const [noConsecutiveWorkingDays, setNoConsecutiveWorkingDays] = useState(false);
  const [rules, setRules] = useState<ShiftRule[]>([]);
  const [staff, setStaff] = useState<StaffRow[]>(initialStaff);
  const [loaded, setLoaded] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);

  const departments = useMemo(() => {
    const set = new Set<string>();
    for (const s of staff) set.add(s.department?.trim() || "General");
    return Array.from(set);
  }, [staff]);
  const [selectedDepartment, setSelectedDepartment] = useState<string | null>(
    null
  );
  const activeDepartment = selectedDepartment ?? departments[0] ?? "General";
  const filteredStaff = useMemo(
    () =>
      staff.filter(
        (s) => (s.department?.trim() || "General") === activeDepartment
      ),
    [staff, activeDepartment]
  );

  useEffect(() => {
    fetch("/api/smart-roster/settings")
      .then((r) => r.json())
      .then((data) => {
        setSeniorLabel(data.seniorLabel);
        setSeniorLabelPlural(data.seniorLabelPlural);
        setTotalFewest(data.totalDutiesFewest ?? "");
        setTotalMost(data.totalDutiesMost ?? "");
        setOffFewest(data.offWeeklyFewest ?? "");
        setOffMost(data.offWeeklyMost ?? "");
        setNoConsecutiveWorkingDays(data.noConsecutiveWorkingDays ?? false);
        setRules(data.shiftRules);
        setLoaded(true);
      });
  }, []);

  function updateRule(dutyCodeId: string, patch: Partial<ShiftRule>) {
    setRules((prev) =>
      prev.map((r) => (r.dutyCodeId === dutyCodeId ? { ...r, ...patch } : r))
    );
  }

  async function saveSettings() {
    setSavingSettings(true);
    await fetch("/api/smart-roster/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        seniorLabel,
        seniorLabelPlural,
        totalDutiesFewest: totalFewest === "" ? null : Number(totalFewest),
        totalDutiesMost: totalMost === "" ? null : Number(totalMost),
        offWeeklyFewest: offFewest === "" ? null : Number(offFewest),
        offWeeklyMost: offMost === "" ? null : Number(offMost),
        noConsecutiveWorkingDays,
        shiftRules: rules,
      }),
    });
    setSavingSettings(false);
  }

  async function saveStaffField(
    id: string,
    patch: {
      isSenior?: boolean;
      skip?: boolean;
      fixedDutyCodeIds?: string[];
      fixedWeekdayDutyCodeIds?: Record<number, string>;
    }
  ) {
    setStaff((prev) =>
      prev.map((s) => (s.id === id ? { ...s, ...patch } : s))
    );
    const body: any = {};
    if (patch.isSenior !== undefined) body.isSenior = patch.isSenior;
    if (patch.skip !== undefined) body.rosterSkip = patch.skip;
    if (patch.fixedDutyCodeIds !== undefined) {
      body.fixedDutyCodeIds = patch.fixedDutyCodeIds.join(",");
    }
    if (patch.fixedWeekdayDutyCodeIds !== undefined) {
      body.fixedWeekdayDutyCodeIds = JSON.stringify(
        patch.fixedWeekdayDutyCodeIds
      );
    }
    await fetch(`/api/staff/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  if (!loaded) return <p className="text-sm text-gray-400">Loading…</p>;

  return (
    <div className="space-y-6">
      {departments.length > 1 && (
        <div className="flex rounded-md border border-border bg-white p-0.5 text-sm w-fit">
          {departments.map((d) => (
            <button
              key={d}
              onClick={() => setSelectedDepartment(d)}
              className={`rounded px-3 py-1.5 ${
                activeDepartment === d
                  ? "bg-gray-900 text-white"
                  : "text-gray-600"
              }`}
            >
              {d}
            </button>
          ))}
        </div>
      )}

      <div className="rounded-xl border border-border bg-white p-6">
        <h2 className="mb-1 text-sm font-semibold">
          How many staff on each shift
        </h2>
        <p className="mb-4 text-xs text-gray-400">
          Set the minimum to 0 for a shift you don't run. Kept hard — a
          shift is never left below its minimum. The senior column is how
          many of those people must be a {seniorLabel.toLowerCase()} — leave
          it at 0 if it doesn't matter who's on. These rules apply whenever
          you generate, for any department.
        </p>

        <div className="overflow-x-auto">
          <table className="min-w-full border-collapse text-sm">
            <thead>
              <tr className="text-left text-xs uppercase text-gray-500">
                <th className="py-1 pr-2">Shift</th>
                <th className="px-2 py-1">Fewest</th>
                <th className="px-2 py-1">Most</th>
                <th className="px-2 py-1">…of whom {seniorLabelPlural.toLowerCase()}</th>
                <th className="px-2 py-1">Per person / week — fewest</th>
                <th className="px-2 py-1">Per person / week — most</th>
                <th className="px-2 py-1">In a row (max)</th>
                <th className="px-2 py-1">Priority</th>
              </tr>
            </thead>
            <tbody>
              {rules.map((r) => (
                <tr key={r.dutyCodeId} className="border-t border-border">
                  <td className="py-2 pr-2 font-medium">
                    <span
                      className="mr-1.5 inline-block h-2.5 w-2.5 rounded-sm align-middle"
                      style={{ backgroundColor: r.dutyCodeColor }}
                    />
                    {r.dutyCodeName}
                  </td>
                  <NumCell
                    value={r.minStaff}
                    onChange={(v) => updateRule(r.dutyCodeId, { minStaff: v ?? 0 })}
                  />
                  <NumCell
                    value={r.maxStaff}
                    onChange={(v) => updateRule(r.dutyCodeId, { maxStaff: v ?? 0 })}
                  />
                  <NumCell
                    value={r.minSenior}
                    onChange={(v) => updateRule(r.dutyCodeId, { minSenior: v ?? 0 })}
                  />
                  <NumCell
                    value={r.weeklyFewest}
                    allowEmpty
                    onChange={(v) => updateRule(r.dutyCodeId, { weeklyFewest: v })}
                  />
                  <NumCell
                    value={r.weeklyMost}
                    allowEmpty
                    onChange={(v) => updateRule(r.dutyCodeId, { weeklyMost: v })}
                  />
                  <NumCell
                    value={r.maxInRow}
                    allowEmpty
                    onChange={(v) => updateRule(r.dutyCodeId, { maxInRow: v })}
                  />
                  <td className="px-2 py-1">
                    <select
                      value={r.priority}
                      onChange={(e) =>
                        updateRule(r.dutyCodeId, {
                          priority: Number(e.target.value),
                        })
                      }
                      className="w-16 rounded-md border border-border px-1.5 py-1 text-sm"
                    >
                      {[1, 2, 3, 4].map((p) => (
                        <option key={p} value={p}>
                          P{p}
                        </option>
                      ))}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-gray-400">
          Priority decides which limit gives way first when a shift would
          otherwise go uncovered: P4 is sacrificed before P3, P1 protected
          longest. Covering the shift always comes first, and anything given
          up is listed after generating. "Per person / week — fewest" is
          what makes sure everyone gets roughly equal Morning/Afternoon/Night
          — set it to 1 or more on each shift you want spread out evenly.
        </p>

        <div className="mt-4 flex flex-wrap items-end gap-4 border-t border-border pt-4">
          <div className="space-y-1">
            <label className="text-xs font-medium text-gray-500">
              Total duties per week — fewest
            </label>
            <input
              type="number"
              min={0}
              value={totalFewest}
              onChange={(e) =>
                setTotalFewest(e.target.value === "" ? "" : Number(e.target.value))
              }
              className="w-20 rounded-md border border-border px-2 py-1.5 text-sm"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-gray-500">
              Total duties per week — most
            </label>
            <input
              type="number"
              min={0}
              value={totalMost}
              onChange={(e) =>
                setTotalMost(e.target.value === "" ? "" : Number(e.target.value))
              }
              className="w-20 rounded-md border border-border px-2 py-1.5 text-sm"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-gray-500">
              Off days per week — fewest
            </label>
            <input
              type="number"
              min={0}
              value={offFewest}
              onChange={(e) =>
                setOffFewest(e.target.value === "" ? "" : Number(e.target.value))
              }
              className="w-20 rounded-md border border-border px-2 py-1.5 text-sm"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-gray-500">
              Off days per week — most
            </label>
            <input
              type="number"
              min={0}
              value={offMost}
              onChange={(e) =>
                setOffMost(e.target.value === "" ? "" : Number(e.target.value))
              }
              className="w-20 rounded-md border border-border px-2 py-1.5 text-sm"
            />
          </div>
          <div className="space-y-1">
            <label className="flex items-center gap-2 text-xs font-medium text-gray-500 cursor-pointer">
              <input
                type="checkbox"
                checked={noConsecutiveWorkingDays}
                onChange={(e) => setNoConsecutiveWorkingDays(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-border text-gray-900 focus:ring-gray-900"
              />
              No consecutive working days (any shift)
            </label>
            <p className="text-[10px] text-gray-400 ml-5">
              Prevents Afternoon → Night or Night → Morning on back-to-back days
            </p>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-gray-500">
              What this ward calls a senior (singular)
            </label>
            <input
              value={seniorLabel}
              onChange={(e) => setSeniorLabel(e.target.value)}
              className="w-40 rounded-md border border-border px-2 py-1.5 text-sm"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-gray-500">
              …and plural
            </label>
            <input
              value={seniorLabelPlural}
              onChange={(e) => setSeniorLabelPlural(e.target.value)}
              className="w-40 rounded-md border border-border px-2 py-1.5 text-sm"
            />
          </div>
          <button
            onClick={saveSettings}
            disabled={savingSettings}
            className="rounded-md bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-800 disabled:opacity-60"
          >
            {savingSettings ? "Saving…" : "Save settings"}
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-border bg-white p-6">
        <h2 className="mb-1 text-sm font-semibold">
          Staff exceptions {departments.length > 1 && `— ${activeDepartment}`}
        </h2>
        <p className="mb-4 text-xs text-gray-400">
          Tick shifts for anyone who only ever does those — they're left out
          of the fair-share rotation, since they can't rotate. Tick{" "}
          {seniorLabel} for anyone who can take charge of a shift. Tick Skip
          for anyone whose duties you enter by hand. Staff on recorded leave
          are skipped automatically.
        </p>
        <div className="overflow-x-auto">
          <table className="min-w-full border-collapse text-sm">
            <thead>
              <tr className="text-left text-xs uppercase text-gray-500">
                <th className="py-1 pr-2">Name</th>
                <th className="px-2 py-1">{seniorLabel}</th>
                <th className="px-2 py-1">Skip</th>
                {dutyCodes.map((d) => (
                  <th key={d.id} className="px-2 py-1">
                    {d.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filteredStaff.map((s) => (
                <tr key={s.id} className="border-t border-border">
                  <td className="py-2 pr-2 font-medium">{s.name}</td>
                  <td className="px-2 py-1 text-center">
                    <input
                      type="checkbox"
                      checked={s.isSenior}
                      onChange={(e) =>
                        saveStaffField(s.id, { isSenior: e.target.checked })
                      }
                    />
                  </td>
                  <td className="px-2 py-1 text-center">
                    <input
                      type="checkbox"
                      checked={s.skip}
                      onChange={(e) =>
                        saveStaffField(s.id, { skip: e.target.checked })
                      }
                    />
                  </td>
                  {dutyCodes.map((d) => (
                    <td key={d.id} className="px-2 py-1 text-center">
                      <input
                        type="checkbox"
                        checked={s.fixedDutyCodeIds.includes(d.id)}
                        onChange={(e) => {
                          const next = e.target.checked
                            ? [...s.fixedDutyCodeIds, d.id]
                            : s.fixedDutyCodeIds.filter((id) => id !== d.id);
                          saveStaffField(s.id, { fixedDutyCodeIds: next });
                        }}
                      />
                    </td>
                  ))}
                </tr>
              ))}
              {filteredStaff.length === 0 && (
                <tr>
                  <td
                    colSpan={3 + dutyCodes.length}
                    className="py-6 text-center text-gray-400"
                  >
                    No staff yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="rounded-xl border border-border bg-white p-6">
        <h2 className="mb-1 text-sm font-semibold">
          Fixed day assignments {departments.length > 1 && `— ${activeDepartment}`}
        </h2>
        <p className="mb-4 text-xs text-gray-400">
          Pin someone to an exact duty on a specific day of the week, every
          week — e.g. "Ahmed always does Morning on Sundays." This overrides
          everything else, including shift maximums. Leave as "—" for a
          normal rotating day.
        </p>
        <div className="overflow-x-auto">
          <table className="min-w-full border-collapse text-sm">
            <thead>
              <tr className="text-left text-xs uppercase text-gray-500">
                <th className="py-1 pr-2">Name</th>
                {WEEKDAY_NAMES.map((name) => (
                  <th key={name} className="px-2 py-1">
                    {name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filteredStaff.map((s) => (
                <tr key={s.id} className="border-t border-border">
                  <td className="py-2 pr-2 font-medium">{s.name}</td>
                  {WEEKDAY_NAMES.map((_, weekday) => (
                    <td key={weekday} className="px-2 py-1">
                      <select
                        value={s.fixedWeekdayDutyCodeIds[weekday] ?? ""}
                        onChange={(e) => {
                          const next = { ...s.fixedWeekdayDutyCodeIds };
                          if (e.target.value) {
                            next[weekday] = e.target.value;
                          } else {
                            delete next[weekday];
                          }
                          saveStaffField(s.id, {
                            fixedWeekdayDutyCodeIds: next,
                          });
                        }}
                        className="w-24 rounded-md border border-border px-1.5 py-1 text-xs"
                      >
                        <option value="">—</option>
                        {dutyCodes.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.name}
                          </option>
                        ))}
                      </select>
                    </td>
                  ))}
                </tr>
              ))}
              {filteredStaff.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-6 text-center text-gray-400">
                    No staff yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <WeekGenerator
        dutyCodes={dutyCodes}
        department={activeDepartment}
        staffInDepartment={filteredStaff}
      />
    </div>
  );
}

function NumCell({
  value,
  onChange,
  allowEmpty,
}: {
  value: number | null;
  onChange: (v: number | null) => void;
  allowEmpty?: boolean;
}) {
  return (
    <td className="px-2 py-1">
      <input
        type="number"
        min={0}
        value={value ?? ""}
        placeholder={allowEmpty ? "no limit" : undefined}
        onChange={(e) =>
          onChange(e.target.value === "" ? null : Number(e.target.value))
        }
        className="w-16 rounded-md border border-border px-1.5 py-1 text-sm"
      />
    </td>
  );
}

type Assignment = {
  staffId: string;
  staffName: string;
  date: string;
  dutyCodeId: string;
  dutyCodeName: string;
  dutyCodeColor: string;
};

function WeekGenerator({
  dutyCodes,
  department,
  staffInDepartment,
}: {
  dutyCodes: DutyCode[];
  department: string;
  staffInDepartment: StaffRow[];
}) {
  const roles = useMemo(() => {
    const set = new Set<string>();
    for (const s of staffInDepartment) set.add(s.designation?.trim() || "Staff");
    return Array.from(set);
  }, [staffInDepartment]);
  const [selectedRole, setSelectedRole] = useState<string | null>(null);
  const activeRole = selectedRole ?? roles[0] ?? "Staff";

  useEffect(() => {
    setSelectedRole(null);
  }, [department]);

  const [weekStart, setWeekStart] = useState(() =>
    format(startOfWeek(new Date(), { weekStartsOn: 0 }), "yyyy-MM-dd")
  );
  const [generating, setGenerating] = useState(false);
  const [applying, setApplying] = useState(false);
  const [preview, setPreview] = useState<{
    weekDates: string[];
    assignments: Assignment[];
    warnings: string[];
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [appliedBatchId, setAppliedBatchId] = useState<string | null>(null);
  const [undoing, setUndoing] = useState(false);

  async function handleGenerate() {
    setGenerating(true);
    setError(null);
    setAppliedBatchId(null);
    const res = await fetch("/api/smart-roster/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ weekStart, department, designation: activeRole }),
    });
    setGenerating(false);
    if (!res.ok) {
      const data = await res.json().catch(() => null);
      setError(data?.error || "Couldn't generate a roster.");
      setPreview(null);
      return;
    }
    setPreview(await res.json());
  }

  async function handleApply() {
    if (!preview) return;
    setApplying(true);
    const res = await fetch("/api/smart-roster/apply", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ assignments: preview.assignments }),
    });
    setApplying(false);
    if (res.ok) {
      const data = await res.json();
      setAppliedBatchId(data.batchId);
    }
  }

  async function handleUndo() {
    if (!appliedBatchId) return;
    setUndoing(true);
    await fetch(`/api/smart-roster/undo?batchId=${appliedBatchId}`, {
      method: "DELETE",
    });
    setUndoing(false);
    setAppliedBatchId(null);
    setPreview(null);
  }

  const grouped = preview
    ? Array.from(
        preview.assignments.reduce((map, a) => {
          if (!map.has(a.staffId)) map.set(a.staffId, { name: a.staffName, byDate: new Map() });
          map.get(a.staffId)!.byDate.set(a.date, a);
          return map;
        }, new Map<string, { name: string; byDate: Map<string, Assignment> }>())
      )
    : [];

  return (
    <div className="rounded-xl border border-border bg-white p-6">
      <h2 className="mb-3 text-sm font-semibold">
        Generate a week — {department} / {activeRole}
      </h2>

      <div className="flex flex-wrap items-end gap-3">
        {roles.length > 1 && (
          <div className="space-y-1">
            <label className="text-xs font-medium text-gray-500">Role</label>
            <select
              value={activeRole}
              onChange={(e) => setSelectedRole(e.target.value)}
              className="rounded-md border border-border px-3 py-2 text-sm"
            >
              {roles.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>
        )}
        <div className="space-y-1">
          <label className="text-xs font-medium text-gray-500">
            Week beginning (Sunday)
          </label>
          <input
            type="date"
            value={weekStart}
            onChange={(e) => setWeekStart(e.target.value)}
            className="rounded-md border border-border px-3 py-2 text-sm"
          />
        </div>
        <button
          onClick={handleGenerate}
          disabled={generating}
          className="rounded-md bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-800 disabled:opacity-60"
        >
          {generating ? "Generating…" : "Generate"}
        </button>
        {preview && !appliedBatchId && (
          <button
            onClick={handleApply}
            disabled={applying}
            className="rounded-md border border-border bg-white px-4 py-2 text-sm font-medium text-gray-900 hover:bg-gray-50 disabled:opacity-60"
          >
            {applying ? "Applying…" : "Apply to rota"}
          </button>
        )}
        {appliedBatchId && (
          <button
            onClick={handleUndo}
            disabled={undoing}
            className="rounded-md border border-red-200 bg-white px-4 py-2 text-sm font-medium text-red-600 hover:bg-red-50 disabled:opacity-60"
          >
            {undoing ? "Undoing…" : "Undo"}
          </button>
        )}
      </div>

      {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
      {appliedBatchId && (
        <p className="mt-3 text-sm text-green-700">
          Applied to the rota. Go check it on the Rota page, or Undo if
          something looks wrong.
        </p>
      )}

      {preview && (
        <div className="mt-5">
          {preview.warnings.length > 0 && (
            <div className="mb-4 rounded-md bg-amber-50 p-3 text-xs text-amber-800">
              {preview.warnings.map((w, i) => (
                <div key={i}>{w}</div>
              ))}
            </div>
          )}

          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="min-w-full border-collapse text-sm">
              <thead>
                <tr className="bg-gray-50">
                  <th className="border-b border-border px-3 py-2 text-left font-medium text-gray-600">
                    Staff
                  </th>
                  {preview.weekDates.map((d) => (
                    <th
                      key={d}
                      className="border-b border-border px-2 py-2 text-center font-medium text-gray-600"
                    >
                      {format(new Date(d + "T00:00:00.000Z"), "EEE d")}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {grouped.map(([staffId, { name, byDate }]) => (
                  <tr key={staffId}>
                    <td className="border-b border-border px-3 py-2 font-medium">
                      {name}
                    </td>
                    {preview.weekDates.map((d) => {
                      const a = byDate.get(d);
                      return (
                        <td
                          key={d}
                          className="border-b border-border p-1 text-center"
                        >
                          {a ? (
                            <span
                              className="inline-block rounded px-1.5 py-1 text-xs font-semibold text-white"
                              style={{ backgroundColor: a.dutyCodeColor }}
                            >
                              {a.dutyCodeName}
                            </span>
                          ) : (
                            <span className="text-gray-300">—</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
