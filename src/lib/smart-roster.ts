// Smart Roster (beta) -- a greedy, priority-aware heuristic scheduler.
// This is NOT a full constraint solver: it fills shifts day by day,
// preferring the fairest available candidate, and relaxes weekly-run
// limits (lowest priority first) only when a shift would otherwise go
// uncovered below its hard minimum. Good enough for most wards, always
// meant to be reviewed before Apply, per the feature's own beta framing.

export type SmartRosterStaffInput = {
  id: string;
  name: string;
  isSenior: boolean;
  fixedDutyCodeIds: string[];
  // weekday (0=Sun..6=Sat) -> dutyCodeId this person is ALWAYS on that
  // weekday, overriding everything else including shift maximums.
  fixedWeekdayDutyCodeIds: Record<number, string>;
  sortOrder: number;
};

export type SmartRosterShiftRule = {
  dutyCodeId: string;
  dutyCodeName: string;
  minStaff: number;
  maxStaff: number;
  minSenior: number;
  weeklyFewest: number | null;
  weeklyMost: number | null;
  maxInRow: number | null;
  priority: number; // 1 = protected longest, 4 = relaxed first
};

export type SmartRosterAssignment = {
  staffId: string;
  date: string;
  dutyCodeId: string;
};

export type SmartRosterResult = {
  assignments: SmartRosterAssignment[];
  warnings: string[];
};

export function generateSmartRosterWeek(params: {
  weekDates: string[]; // 7 dates, Sun..Sat, yyyy-MM-dd
  staff: SmartRosterStaffInput[];
  shiftRules: SmartRosterShiftRule[];
  offDutyCodeId: string | null;
  offWeeklyFewest: number | null;
  offWeeklyMost: number | null;
  alreadyOnLeave: Set<string>; // `${staffId}__${date}`
  totalDutiesFewest: number | null;
  totalDutiesMost: number | null;
}): SmartRosterResult {
  const {
    weekDates,
    staff,
    shiftRules,
    offDutyCodeId,
    offWeeklyFewest,
    offWeeklyMost,
    alreadyOnLeave,
    totalDutiesMost,
  } = params;

  const workingRules = shiftRules.filter((r) => r.maxStaff > 0);
  const rulesByPriority = [...workingRules].sort(
    (a, b) => a.priority - b.priority
  );

  const assignments: SmartRosterAssignment[] = [];
  const warnings: string[] = [];

  const weeklyCountByDuty = new Map<string, Map<string, number>>();
  const weeklyTotalDuties = new Map<string, number>();
  const streakDuty = new Map<string, string | null>();
  const streakLen = new Map<string, number>();
  for (const s of staff) {
    weeklyCountByDuty.set(s.id, new Map());
    weeklyTotalDuties.set(s.id, 0);
    streakDuty.set(s.id, null);
    streakLen.set(s.id, 0);
  }

  function countFor(staffId: string, dutyCodeId: string) {
    return weeklyCountByDuty.get(staffId)?.get(dutyCodeId) ?? 0;
  }
  function setCount(staffId: string, dutyCodeId: string, value: number) {
    weeklyCountByDuty.get(staffId)!.set(dutyCodeId, value);
  }
  function bump(staffId: string, dutyCodeId: string) {
    setCount(staffId, dutyCodeId, countFor(staffId, dutyCodeId) + 1);
  }

  const sortedStaff = [...staff].sort((a, b) => a.sortOrder - b.sortOrder);

  function weekdayOf(date: string) {
    return new Date(date + "T00:00:00.000Z").getUTCDay();
  }

  for (const date of weekDates) {
    const assignedToday = new Set<string>();
    const weekday = weekdayOf(date);

    const available = sortedStaff.filter(
      (s) => !alreadyOnLeave.has(`${s.id}__${date}`)
    );

    function recordAssignment(staffId: string, dutyCodeId: string) {
      assignments.push({ staffId, date, dutyCodeId });
      assignedToday.add(staffId);
      bump(staffId, dutyCodeId);
      weeklyTotalDuties.set(staffId, weeklyTotalDuties.get(staffId)! + 1);
      if (streakDuty.get(staffId) === dutyCodeId) {
        streakLen.set(staffId, streakLen.get(staffId)! + 1);
      } else {
        streakDuty.set(staffId, dutyCodeId);
        streakLen.set(staffId, 1);
      }
    }

    // 0. Weekday-fixed staff: this weekday always means this duty for them,
    // full stop -- doesn't count against, or get blocked by, shift maximums.
    for (const s of available) {
      const fixedForThisWeekday = s.fixedWeekdayDutyCodeIds[weekday];
      if (fixedForThisWeekday) {
        recordAssignment(s.id, fixedForThisWeekday);
      }
    }

    // 1. Fixed-shift staff go to their own shift first, if it has room.
    for (const s of available) {
      if (assignedToday.has(s.id)) continue;
      if (s.fixedDutyCodeIds.length === 0) continue;
      const targetRuleId = s.fixedDutyCodeIds.find((id) =>
        workingRules.some((r) => r.dutyCodeId === id)
      );
      if (!targetRuleId) continue;
      const rule = workingRules.find((r) => r.dutyCodeId === targetRuleId)!;
      const takenToday = assignments.filter(
        (a) => a.date === date && a.dutyCodeId === rule.dutyCodeId
      ).length;
      if (takenToday < rule.maxStaff) {
        recordAssignment(s.id, rule.dutyCodeId);
      }
    }

    // 2. Fill remaining rotating shifts, highest-protected priority first.
    for (const rule of rulesByPriority) {
      const alreadyToday = assignments.filter(
        (a) => a.date === date && a.dutyCodeId === rule.dutyCodeId
      ).length;
      const need = rule.maxStaff - alreadyToday;
      if (need <= 0) continue;

      const rotatingPool = available.filter(
        (s) => !assignedToday.has(s.id) && s.fixedDutyCodeIds.length === 0
      );

      let seniorStillNeeded =
        rule.minSenior -
        assignments.filter(
          (a) =>
            a.date === date &&
            a.dutyCodeId === rule.dutyCodeId &&
            staff.find((s) => s.id === a.staffId)?.isSenior
        ).length;

      function rank(s: SmartRosterStaffInput, allowRunOverride: boolean) {
        const overWeeklyMost =
          rule.weeklyMost !== null &&
          countFor(s.id, rule.dutyCodeId) >= rule.weeklyMost;
        const overTotalMost =
          totalDutiesMost !== null &&
          weeklyTotalDuties.get(s.id)! >= totalDutiesMost;
        const wouldBreakRun =
          rule.maxInRow !== null &&
          streakDuty.get(s.id) === rule.dutyCodeId &&
          streakLen.get(s.id)! >= rule.maxInRow;
        if ((overWeeklyMost || overTotalMost || wouldBreakRun) && !allowRunOverride) {
          return null;
        }
        const isSeniorPick = seniorStillNeeded > 0 && s.isSenior;
        return {
          s,
          score:
            (isSeniorPick ? -1000 : 0) +
            countFor(s.id, rule.dutyCodeId) * 10 +
            weeklyTotalDuties.get(s.id)!,
        };
      }

      let candidates = rotatingPool
        .map((s) => rank(s, false))
        .filter(
          (r): r is { s: SmartRosterStaffInput; score: number } => r !== null
        )
        .sort((a, b) => a.score - b.score);

      if (candidates.length < need) {
        const relaxed = rotatingPool
          .filter((s) => !candidates.some((c) => c.s.id === s.id))
          .map((s) => rank(s, true))
          .filter(
            (r): r is { s: SmartRosterStaffInput; score: number } => r !== null
          )
          .sort((a, b) => a.score - b.score);
        candidates = [...candidates, ...relaxed];
        if (relaxed.length > 0) {
          warnings.push(
            `${rule.dutyCodeName} on ${date}: relaxed a weekly limit (priority P${rule.priority}) to keep coverage.`
          );
        }
      }

      const picked = candidates.slice(0, need);
      for (const { s } of picked) {
        recordAssignment(s.id, rule.dutyCodeId);
        if (s.isSenior) seniorStillNeeded--;
      }

      if (picked.length < need) {
        warnings.push(
          `${rule.dutyCodeName} on ${date}: needed ${rule.maxStaff}, only ${
            alreadyToday + picked.length
          } available.`
        );
      } else if (alreadyToday + picked.length < rule.minStaff) {
        warnings.push(
          `${rule.dutyCodeName} on ${date}: below the minimum of ${rule.minStaff}.`
        );
      }
    }

    // 3. Everyone else available today gets marked Off, if there's an Off
    // code configured; otherwise their cell is simply left as-is. Off days
    // are tracked (for the fairness passes below) but don't count as duties.
    if (offDutyCodeId) {
      for (const s of available) {
        if (assignedToday.has(s.id)) continue;
        assignments.push({ staffId: s.id, date, dutyCodeId: offDutyCodeId });
        bump(s.id, offDutyCodeId);
        if (streakDuty.get(s.id) === offDutyCodeId) {
          streakLen.set(s.id, streakLen.get(s.id)! + 1);
        } else {
          streakDuty.set(s.id, offDutyCodeId);
          streakLen.set(s.id, 1);
        }
      }
    }
  }

  // Helper used by both fairness passes below: can we move `staffId` off
  // of whatever they currently have on `date` without breaking that
  // shift's minimum, or (if it's an Off day) without dropping them below
  // their own off-days-fewest target? Returns the current assignment
  // record, or null if this date isn't a safe place to take from.
  function findMovableAssignment(
    staffId: string,
    date: string,
    forRuleId: string
  ) {
    const existing = assignments.find(
      (a) => a.staffId === staffId && a.date === date
    );
    if (!existing || existing.dutyCodeId === forRuleId) return null;

    if (existing.dutyCodeId === offDutyCodeId) {
      if (
        offWeeklyFewest !== null &&
        countFor(staffId, offDutyCodeId!) - 1 < offWeeklyFewest
      ) {
        return null;
      }
      return existing;
    }

    const otherRule = workingRules.find(
      (r) => r.dutyCodeId === existing.dutyCodeId
    );
    if (
      otherRule?.weeklyFewest !== null &&
      otherRule?.weeklyFewest !== undefined &&
      countFor(staffId, otherRule.dutyCodeId) - 1 < otherRule.weeklyFewest
    ) {
      return null;
    }
    const currentCountThatDay = assignments.filter(
      (a) => a.date === date && a.dutyCodeId === existing.dutyCodeId
    ).length;
    if (otherRule && currentCountThatDay - 1 < otherRule.minStaff) return null;

    return existing;
  }

  function moveAssignment(
    staffId: string,
    existing: SmartRosterAssignment,
    toRuleId: string
  ) {
    const fromWasOff = existing.dutyCodeId === offDutyCodeId;
    const toIsOff = toRuleId === offDutyCodeId;

    setCount(staffId, existing.dutyCodeId, countFor(staffId, existing.dutyCodeId) - 1);
    setCount(staffId, toRuleId, countFor(staffId, toRuleId) + 1);

    if (fromWasOff && !toIsOff) {
      weeklyTotalDuties.set(staffId, weeklyTotalDuties.get(staffId)! + 1);
    } else if (!fromWasOff && toIsOff) {
      weeklyTotalDuties.set(staffId, weeklyTotalDuties.get(staffId)! - 1);
    }

    existing.dutyCodeId = toRuleId;
  }

  // 4. Per-shift weekly-fewest fairness pass: give everyone at least their
  // target number of each shift type per week (e.g. "at least 1 Morning,
  // 1 Afternoon, 1 Night"), pulling from days they have a *different*
  // shift or an Off day, as long as it doesn't create a new shortfall
  // elsewhere. Skips fixed-shift staff entirely -- they don't rotate.
  for (const rule of rulesByPriority) {
    if (!rule.weeklyFewest) continue;

    for (const s of sortedStaff) {
      if (s.fixedDutyCodeIds.length > 0) continue;
      let have = countFor(s.id, rule.dutyCodeId);
      if (have >= rule.weeklyFewest) continue;

      for (const date of weekDates) {
        if (have >= rule.weeklyFewest) break;
        const weekday = weekdayOf(date);
        if (s.fixedWeekdayDutyCodeIds[weekday]) continue;

        const movable = findMovableAssignment(s.id, date, rule.dutyCodeId);
        if (!movable) continue;

        const currentCountToday = assignments.filter(
          (a) => a.date === date && a.dutyCodeId === rule.dutyCodeId
        ).length;
        if (currentCountToday >= rule.maxStaff) continue;

        if (
          rule.maxInRow !== null &&
          streakDuty.get(s.id) === rule.dutyCodeId &&
          streakLen.get(s.id)! >= rule.maxInRow
        ) {
          continue;
        }

        moveAssignment(s.id, movable, rule.dutyCodeId);
        have++;
      }

      if (have < rule.weeklyFewest) {
        warnings.push(
          `${s.name}: couldn't reach ${rule.weeklyFewest} ${rule.dutyCodeName} shift(s) this week without breaking another limit.`
        );
      }
    }
  }

  // 5. Off-days-per-week fairness pass: anyone below their weekly off-day
  // target gets one of their working days swapped to Off, but only where
  // it wouldn't drop that shift below its hard minimum, and never on a
  // day they're fixed (flat or weekday) to a specific duty.
  if (offDutyCodeId && offWeeklyFewest) {
    for (const s of sortedStaff) {
      if (s.fixedDutyCodeIds.length > 0) continue;
      let offCount = countFor(s.id, offDutyCodeId);
      if (offCount >= offWeeklyFewest) continue;

      for (const date of weekDates) {
        if (offCount >= offWeeklyFewest) break;
        const weekday = weekdayOf(date);
        if (s.fixedWeekdayDutyCodeIds[weekday]) continue;

        const existing = assignments.find(
          (a) => a.staffId === s.id && a.date === date
        );
        if (!existing || existing.dutyCodeId === offDutyCodeId) continue;

        const rule = workingRules.find(
          (r) => r.dutyCodeId === existing.dutyCodeId
        );
        if (!rule) continue;
        if (rule.weeklyFewest && countFor(s.id, rule.dutyCodeId) - 1 < rule.weeklyFewest) {
          continue;
        }

        const currentCount = assignments.filter(
          (a) => a.date === date && a.dutyCodeId === rule.dutyCodeId
        ).length;
        if (currentCount - 1 < rule.minStaff) continue;

        moveAssignment(s.id, existing, offDutyCodeId);
        offCount++;
      }

      if (offCount < offWeeklyFewest) {
        warnings.push(
          `${s.name}: couldn't reach ${offWeeklyFewest} off day(s) this week without breaking a shift's minimum.`
        );
      }
    }
  }

  // 6. Off-days-per-week CAP: anyone over their weekly off-day maximum
  // gets one of their spare Off days converted into a real duty instead,
  // preferring whichever working shift has room under its maximum. Skips
  // fixed-shift staff (they never rotate) and days they're weekday-fixed
  // to a specific duty (already forced, never Off in the first place).
  if (offDutyCodeId && offWeeklyMost !== null) {
    for (const s of sortedStaff) {
      if (s.fixedDutyCodeIds.length > 0) continue;
      let offCount = countFor(s.id, offDutyCodeId);
      if (offCount <= offWeeklyMost) continue;

      for (const date of weekDates) {
        if (offCount <= offWeeklyMost) break;
        const weekday = weekdayOf(date);
        if (s.fixedWeekdayDutyCodeIds[weekday]) continue;

        const existing = assignments.find(
          (a) => a.staffId === s.id && a.date === date
        );
        if (!existing || existing.dutyCodeId !== offDutyCodeId) continue;

        const candidateRules = [...workingRules].sort(
          (a, b) => countFor(s.id, a.dutyCodeId) - countFor(s.id, b.dutyCodeId)
        );

        for (const rule of candidateRules) {
          if (
            rule.weeklyMost !== null &&
            countFor(s.id, rule.dutyCodeId) >= rule.weeklyMost
          ) {
            continue;
          }
          if (
            rule.maxInRow !== null &&
            streakDuty.get(s.id) === rule.dutyCodeId &&
            streakLen.get(s.id)! >= rule.maxInRow
          ) {
            continue;
          }
          const currentCount = assignments.filter(
            (a) => a.date === date && a.dutyCodeId === rule.dutyCodeId
          ).length;
          if (currentCount >= rule.maxStaff) continue;

          moveAssignment(s.id, existing, rule.dutyCodeId);
          offCount--;
          break;
        }
      }

      if (offCount > offWeeklyMost) {
        warnings.push(
          `${s.name}: has ${offCount} off day(s) this week, above the maximum of ${offWeeklyMost} -- no shift had room to absorb the extra day(s).`
        );
      }
    }
  }

  return { assignments, warnings };
}
