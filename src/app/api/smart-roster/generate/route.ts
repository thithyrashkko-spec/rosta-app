import { NextResponse } from "next/server";
import { z } from "zod";
import { addDays, format } from "date-fns";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  generateSmartRosterWeek,
  type SmartRosterStaffInput,
  type SmartRosterShiftRule,
} from "@/lib/smart-roster";

const bodySchema = z.object({ weekStart: z.string() });

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if ((session.user as any).role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const teamId = (session.user as any).teamId as string;

  const body = await req.json();
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const weekStartDate = new Date(parsed.data.weekStart + "T00:00:00.000Z");
  const weekDates = Array.from({ length: 7 }, (_, i) =>
    format(addDays(weekStartDate, i), "yyyy-MM-dd")
  );
  const weekEndDate = addDays(weekStartDate, 6);

  const [config, allDutyCodes, staffRows, existingEntries] = await Promise.all([
    prisma.smartRosterConfig.findUnique({
      where: { teamId },
      include: { shiftRules: true },
    }),
    prisma.dutyCode.findMany({ where: { teamId, isActive: true } }),
    prisma.staff.findMany({
      where: { teamId, isActive: true, rosterSkip: false },
      orderBy: { sortOrder: "asc" },
    }),
    prisma.rotaEntry.findMany({
      where: {
        teamId,
        date: { gte: weekStartDate, lte: weekEndDate },
      },
      include: { dutyCode: true },
    }),
  ]);

  if (!config || config.shiftRules.length === 0) {
    return NextResponse.json(
      { error: "Set up your shift rules first, on this same page." },
      { status: 400 }
    );
  }

  type DutyCodeRow = {
    id: string;
    name: string;
    color: string;
    isWorkingDay: boolean;
    isLeave: boolean;
    sortOrder: number;
  };
  const dutyCodeById = new Map<string, DutyCodeRow>(
    (allDutyCodes as DutyCodeRow[]).map((d) => [d.id, d])
  );

  const shiftRules: SmartRosterShiftRule[] = config.shiftRules
    .filter((r: (typeof config.shiftRules)[number]) => dutyCodeById.has(r.dutyCodeId))
    .map((r: (typeof config.shiftRules)[number]) => ({
      dutyCodeId: r.dutyCodeId,
      dutyCodeName: dutyCodeById.get(r.dutyCodeId)!.name,
      minStaff: r.minStaff,
      maxStaff: r.maxStaff,
      minSenior: r.minSenior,
      weeklyFewest: r.weeklyFewest,
      weeklyMost: r.weeklyMost,
      maxInRow: r.maxInRow,
      priority: r.priority,
    }));

  const offCode = allDutyCodes
    .filter((d: (typeof allDutyCodes)[number]) => !d.isWorkingDay && !d.isLeave)
    .sort((a: (typeof allDutyCodes)[number], b: (typeof allDutyCodes)[number]) => a.sortOrder - b.sortOrder)[0];

  const staffInputs: SmartRosterStaffInput[] = staffRows.map(
    (s: (typeof staffRows)[number]) => {
      let fixedWeekdayDutyCodeIds: Record<number, string> = {};
      if (s.fixedWeekdayDutyCodeIds) {
        try {
          fixedWeekdayDutyCodeIds = JSON.parse(s.fixedWeekdayDutyCodeIds);
        } catch {
          fixedWeekdayDutyCodeIds = {};
        }
      }
      return {
        id: s.id,
        name: s.name,
        isSenior: s.isSenior,
        fixedDutyCodeIds: s.fixedDutyCodeIds
          ? s.fixedDutyCodeIds.split(",").filter(Boolean)
          : [],
        fixedWeekdayDutyCodeIds,
        sortOrder: s.sortOrder,
      };
    }
  );

  const alreadyOnLeave = new Set<string>(
    existingEntries
      .filter((e: (typeof existingEntries)[number]) => e.dutyCode.isLeave)
      .map(
        (e: (typeof existingEntries)[number]) =>
          `${e.staffId}__${e.date.toISOString().slice(0, 10)}`
      )
  );

  const result = generateSmartRosterWeek({
    weekDates,
    staff: staffInputs,
    shiftRules,
    offDutyCodeId: offCode?.id ?? null,
    offWeeklyFewest: config.offWeeklyFewest,
    offWeeklyMost: config.offWeeklyMost,
    alreadyOnLeave,
    totalDutiesFewest: config.totalDutiesFewest,
    totalDutiesMost: config.totalDutiesMost,
  });

  type StaffRow = { id: string; name: string };
  const staffById = new Map<string, StaffRow>(
    (staffRows as StaffRow[]).map((s) => [s.id, s])
  );

  return NextResponse.json({
    weekDates,
    assignments: result.assignments.map((a) => ({
      ...a,
      staffName: staffById.get(a.staffId)?.name ?? "?",
      dutyCodeName: dutyCodeById.get(a.dutyCodeId)?.name ?? "?",
      dutyCodeColor: dutyCodeById.get(a.dutyCodeId)?.color ?? "#999",
    })),
    warnings: result.warnings,
  });
}
