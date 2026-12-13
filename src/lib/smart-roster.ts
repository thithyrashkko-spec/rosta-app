// Smart Roster (beta) -- greedy, priority-aware heuristic scheduler.

export type SmartRosterStaffInput = {
  id: string;
  name: string;
  isSenior: boolean;
  fixedDutyCodeIds: string[];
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
  weeklyMost: number | null; // HARD cap -- never exceeded, not even by relaxation
  maxInRow: number | null;
  priority: number;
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
  weekDates: string[];
  staff: SmartRosterStaffInput[];
  shiftRules: SmartRosterShiftRule[];
  offDutyCodeId: string | null;
  offWeeklyFewest: number | null; // minimum off days -- enforced very aggressively
  offWeeklyMost: number | null;   // max off days cap
  alreadyOnLeave: Set<string>;
  totalDutiesFewest: number | null;
  totalDutiesMost: number | null;
  noConsecutiveWorkingDays?: boolean; // if true, no staff works two days in a row (any shift)
}): SmartRosterResult {
  const {
    weekDates, staff, shiftRules, offDutyCodeId,
    offWeeklyFewest, offWeeklyMost, alreadyOnLeave,
    totalDutiesMost,
    noConsecutiveWorkingDays,
  } = params;

  const workingRules = shiftRules.filter((r) => r.maxStaff > 0);
  const rulesByPriority = [...workingRules].sort((a, b) => a.priority - b.priority);
  const assignments: SmartRosterAssignment[] = [];
  const warnings: string[] = [];

  // Per-staff counters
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
  function setCount(staffId: string, dutyCodeId: string, val: number) {
    weeklyCountByDuty.get(staffId)!.set(dutyCodeId, val);
  }
  function bump(staffId: string, dutyCodeId: string) {
    setCount(staffId, dutyCodeId, countFor(staffId, dutyCodeId) + 1);
  }
  function weekdayOf(date: string) {
    return new Date(date + "T00:00:00.000Z").getUTCDay();
  }

  // Check if staff is working on a given date (not Off, not Leave)
  function isWorkingOnDate(staffId: string, date: string) {
    const assignment = assignments.find(
      (a) => a.staffId === staffId && a.date === date
    );
    if (!assignment) return false;
    return workingRules.some((r) => r.dutyCodeId === assignment.dutyCodeId);
  }

  // Check if assigning staff to date would create consecutive working days
  function wouldCreateConsecutiveWorkingDays(staffId: string, date: string) {
    if (!noConsecutiveWorkingDays) return false;
    const dateObj = new Date(date + "T00:00:00.000Z");
    const prevDate = new Date(dateObj.getTime() - 86400000).toISOString().slice(0, 10);
    const nextDate = new Date(dateObj.getTime() + 86400000).toISOString().slice(0, 10);
    return isWorkingOnDate(staffId, prevDate) || isWorkingOnDate(staffId, nextDate);
  }

  const sortedStaff = [...staff].sort((a, b) => a.sortOrder - b.sortOrder);

  // ── PHASE 1: assign duties day by day ───────────────────────────────────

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
      const isWorking = workingRules.some((r) => r.dutyCodeId === dutyCodeId);
      if (isWorking) weeklyTotalDuties.set(staffId, weeklyTotalDuties.get(staffId)! + 1);
      if (streakDuty.get(staffId) === dutyCodeId) {
        streakLen.set(staffId, streakLen.get(staffId)! + 1);
      } else {
        streakDuty.set(staffId, dutyCodeId);
        streakLen.set(staffId, 1);
      }
    }

    // Step 0: weekday-fixed staff (overrides everything)
    for (const s of available) {
      const fixed = s.fixedWeekdayDutyCodeIds[weekday];
      if (fixed) recordAssignment(s.id, fixed);
    }

    // Step 1: fixed-shift staff go to their own shift
    for (const s of available) {
      if (assignedToday.has(s.id) || s.fixedDutyCodeIds.length === 0) continue;
      const targetId = s.fixedDutyCodeIds.find((id) =>
        workingRules.some((r) => r.dutyCodeId === id)
      );
      if (!targetId) continue;
      const rule = workingRules.find((r) => r.dutyCodeId === targetId)!;
      const takenToday = assignments.filter(
        (a) => a.date === date && a.dutyCodeId === rule.dutyCodeId
      ).length;
      if (takenToday < rule.maxStaff) recordAssignment(s.id, rule.dutyCodeId);
    }

    // Step 2: fill rotating shifts by priority
    for (const rule of rulesByPriority) {
      const alreadyToday = assignments.filter(
        (a) => a.date === date && a.dutyCodeId === rule.dutyCodeId
      ).length;
      const need = rule.maxStaff - alreadyToday;
      if (need <= 0) continue;

      const pool = available.filter(
        (s) => !assignedToday.has(s.id) && s.fixedDutyCodeIds.length === 0
      );

      let seniorStillNeeded = rule.minSenior -
        assignments.filter((a) =>
          a.date === date &&
          a.dutyCodeId === rule.dutyCodeId &&
          staff.find((s) => s.id === a.staffId)?.isSenior
        ).length;

      function rank(s: SmartRosterStaffInput, relaxed: boolean) {
        // Hard cap that can never be relaxed: weeklyMost on this rule
        // (this is what makes "max 2 nights" actually stick).
        if (rule.weeklyMost !== null && countFor(s.id, rule.dutyCodeId) >= rule.weeklyMost) {
          return null;
        }

        const overTotalMost =
          totalDutiesMost !== null && weeklyTotalDuties.get(s.id)! >= totalDutiesMost;
        const wouldBreakRun =
          rule.maxInRow !== null &&
          streakDuty.get(s.id) === rule.dutyCodeId &&
          streakLen.get(s.id)! >= rule.maxInRow;
        const wouldCreateConsecutive = wouldCreateConsecutiveWorkingDays(s.id, date);

        if ((overTotalMost || wouldBreakRun || wouldCreateConsecutive) && !relaxed) return null;

        const isSeniorPick = seniorStillNeeded > 0 && s.isSenior;
        return {
          s,
          score:
            (isSeniorPick ? -1000 : 0) +
            countFor(s.id, rule.dutyCodeId) * 10 +
            weeklyTotalDuties.get(s.id)!,
        };
      }

      let candidates = pool
        .map((s) => rank(s, false))
        .filter((r): r is { s: SmartRosterStaffInput; score: number } => r !== null)
        .sort((a, b) => a.score - b.score);

      if (candidates.length < need) {
        const relaxed = pool
          .filter((s) => !candidates.some((c) => c.s.id === s.id))
          .map((s) => rank(s, true))
          .filter((r): r is { s: SmartRosterStaffInput; score: number } => r !== null)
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

      if (alreadyToday + picked.length < rule.minStaff) {
        warnings.push(
          `${rule.dutyCodeName} on ${date}: below the minimum of ${rule.minStaff}.`
        );
      }
    }

    // Step 3: everyone else gets Off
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

  // ── PHASE 2: fairness passes ─────────────────────────────────────────────

  // Staff who had zero assignments all week were on leave every day --
  // skip them from all fairness passes (no days to swap onto).
  const fullyOnLeave = new Set(
    sortedStaff
      .filter((s) => !assignments.some((a) => a.staffId === s.id))
      .map((s) => s.id)
  );

  // Helper: can we safely move staffId off whatever they currently have on
  // `date`? Returns the current assignment record, or null if not safe.
  // "Safe" means: not a weekday-fixed day, and removing doesn't drop the
  // donor shift below its absolute minStaff.
  function findMovableAssignment(staffId: string, date: string, targetDutyCodeId: string) {
    const existing = assignments.find(
      (a) => a.staffId === staffId && a.date === date
    );
    if (!existing || existing.dutyCodeId === targetDutyCodeId) return null;

    // Never move off a weekday-fixed day
    const weekday = weekdayOf(date);
    const s = staff.find((x) => x.id === staffId)!;
    if (s.fixedWeekdayDutyCodeIds[weekday]) return null;

    // If current assignment is Off, check off-days fewest isn't already at minimum
    if (existing.dutyCodeId === offDutyCodeId) {
      if (offWeeklyFewest !== null &&
        countFor(staffId, offDutyCodeId!) - 1 < offWeeklyFewest) {
        return null;
      }
      return existing;
    }

    // If current assignment is a working shift, check minStaff won't be breached
    const donorRule = workingRules.find((r) => r.dutyCodeId === existing.dutyCodeId);
    if (donorRule) {
      const currentCountThatDay = assignments.filter(
        (a) => a.date === date && a.dutyCodeId === existing.dutyCodeId
      ).length;
      if (currentCountThatDay - 1 < donorRule.minStaff) return null;
    }

    return existing;
  }

  function moveAssignment(staffId: string, existing: SmartRosterAssignment, toId: string) {
    const fromIsWorking = workingRules.some((r) => r.dutyCodeId === existing.dutyCodeId);
    const toIsWorking = workingRules.some((r) => r.dutyCodeId === toId);
    setCount(staffId, existing.dutyCodeId, countFor(staffId, existing.dutyCodeId) - 1);
    setCount(staffId, toId, countFor(staffId, toId) + 1);
    if (fromIsWorking && !toIsWorking) {
      weeklyTotalDuties.set(staffId, weeklyTotalDuties.get(staffId)! - 1);
    } else if (!fromIsWorking && toIsWorking) {
      weeklyTotalDuties.set(staffId, weeklyTotalDuties.get(staffId)! + 1);
    }
    existing.dutyCodeId = toId;
  }

  // Pass A: Guarantee off days FIRST (higher priority than shift fairness).
  // Tries hard -- only backs off if taking someone off that shift would drop
  // it below its absolute minStaff (not weeklyFewest, which is a soft goal).
  // Tries the day with the fewest people already off first, so off-days
  // spread across the week instead of everyone landing on the same day.
  function offCountOnDate(date: string) {
    return assignments.filter(
      (a) => a.date === date && a.dutyCodeId === offDutyCodeId
    ).length;
  }

  if (offDutyCodeId && offWeeklyFewest) {
    for (const s of sortedStaff) {
      if (s.fixedDutyCodeIds.length > 0) continue;
      if (fullyOnLeave.has(s.id)) continue;
      let offCount = countFor(s.id, offDutyCodeId);
      if (offCount >= offWeeklyFewest) continue;

      while (offCount < offWeeklyFewest) {
        const orderedDates = [...weekDates].sort(
          (a, b) => offCountOnDate(a) - offCountOnDate(b)
        );

        let moved = false;
        for (const date of orderedDates) {
          const weekday = weekdayOf(date);
          if (s.fixedWeekdayDutyCodeIds[weekday]) continue;

          const existing = assignments.find(
            (a) => a.staffId === s.id && a.date === date
          );
          if (!existing || existing.dutyCodeId === offDutyCodeId) continue;

          const rule = workingRules.find((r) => r.dutyCodeId === existing.dutyCodeId);
          if (rule) {
            const currentCount = assignments.filter(
              (a) => a.date === date && a.dutyCodeId === rule.dutyCodeId
            ).length;
            if (currentCount - 1 < rule.minStaff) continue;
          }

          moveAssignment(s.id, existing, offDutyCodeId);
          offCount++;
          moved = true;
          break;
        }

        if (!moved) break;
      }

      if (offCount < offWeeklyFewest) {
        warnings.push(
          `${s.name}: couldn't reach ${offWeeklyFewest} off day(s) — not enough staff to cover all shifts and give everyone a day off.`
        );
      }
    }
  }

  // Pass B: Equalize shift types (at least weeklyFewest of each per person).
  // Runs after off-days so off-day reservation is already satisfied.
  for (const rule of rulesByPriority) {
    if (!rule.weeklyFewest) continue;
    for (const s of sortedStaff) {
      if (s.fixedDutyCodeIds.length > 0) continue;
      if (fullyOnLeave.has(s.id)) continue;
      let have = countFor(s.id, rule.dutyCodeId);
      if (have >= rule.weeklyFewest) continue;

      for (const date of weekDates) {
        if (have >= rule.weeklyFewest) break;
        // Hard cap: never exceed weeklyMost even in a fairness pass
        if (rule.weeklyMost !== null && countFor(s.id, rule.dutyCodeId) >= rule.weeklyMost) break;

        const movable = findMovableAssignment(s.id, date, rule.dutyCodeId);
        if (!movable) continue;

        const currentCountToday = assignments.filter(
          (a) => a.date === date && a.dutyCodeId === rule.dutyCodeId
        ).length;
        if (currentCountToday >= rule.maxStaff) continue;

        if (rule.maxInRow !== null &&
          streakDuty.get(s.id) === rule.dutyCodeId &&
          streakLen.get(s.id)! >= rule.maxInRow) {
          continue;
        }

        // No consecutive working days (any shift)
        if (noConsecutiveWorkingDays && wouldCreateConsecutiveWorkingDays(s.id, date)) {
          continue;
        }

        moveAssignment(s.id, movable, rule.dutyCodeId);
        have++;
      }

      if (have < rule.weeklyFewest) {
        warnings.push(
          `${s.name}: couldn't reach ${rule.weeklyFewest} ${rule.dutyCodeName} shift(s) this week.`
        );
      }
    }
  }

  // Pass C: Off-days cap (if someone has too many off days, convert one to a shift).
  if (offDutyCodeId && offWeeklyMost !== null) {
    for (const s of sortedStaff) {
      if (s.fixedDutyCodeIds.length > 0) continue;
      if (fullyOnLeave.has(s.id)) continue;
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

        // No consecutive working days when converting Off to a shift
        if (noConsecutiveWorkingDays && wouldCreateConsecutiveWorkingDays(s.id, date)) {
          continue;
        }

        const candidateRules = [...workingRules].sort(
          (a, b) => countFor(s.id, a.dutyCodeId) - countFor(s.id, b.dutyCodeId)
        );

        for (const cRule of candidateRules) {
          // Never exceed the hard cap even here
          if (cRule.weeklyMost !== null && countFor(s.id, cRule.dutyCodeId) >= cRule.weeklyMost) continue;
          const currentCount = assignments.filter(
            (a) => a.date === date && a.dutyCodeId === cRule.dutyCodeId
          ).length;
          if (currentCount >= cRule.maxStaff) continue;
          moveAssignment(s.id, existing, cRule.dutyCodeId);
          offCount--;
          break;
        }
      }

      if (offCount > offWeeklyMost) {
        warnings.push(
          `${s.name}: has ${offCount} off day(s), above the maximum of ${offWeeklyMost} — no shift had room.`
        );
      }
    }
  }

  return { assignments, warnings };
}