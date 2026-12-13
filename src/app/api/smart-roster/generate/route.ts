import { NextResponse } from "next/server";
import { z } from "zod";
import { addDays, format } from "date-fns";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { generateSmartRosterWeek } from "@/lib/smart-roster";

const generateSchema = z.object({
  weekStart: z.string(), // YYYY-MM-DD, expected Sunday
  department: z.string().optional(),
  designation: z.string().optional(),
});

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
  const parsed = generateSchema.safeParse(body);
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
  const rangeStart = weekStartDate;
  const rangeEnd = addDays(weekStartDate, 6);

  // "General" is the shared bucket for anyone with no department set --
  // matches the same convention used on the Rota page's department tabs.
  const departmentWhere = parsed.data.department
    ? parsed.data.department === "General"
      ? { OR: [{ department: null }, { department: "" }] }
      : { department: parsed.data.department }
    : {};

  // "Staff" is the shared bucket for anyone with no designation set --
  // matches the same convention used elsewhere for unset fields.
  const designationWhere = parsed.data.designation
    ? parsed.data.designation === "Staff"
      ? { OR: [{ designation: null }, { designation: "" }] }
      : { designation: parsed.data.designation }
    : {};

  const [config, allDutyCodes, staffRows, existingEntries] =
    await Promise.all([
      prisma.smartRosterConfig.findUnique({
        where: { teamId },
        include: { shiftRules: true },
      }),
      prisma.dutyCode.findMany({ where: { teamId, isActive: true } }),
      prisma.staff.findMany({
        where: {
          teamId,
          isActive: true,
          rosterSkip: false,
          ...departmentWhere,
          ...designationWhere,
        },
        orderBy: { sortOrder: "asc" },
        select: {
          id: true,
          name: true,
          isSenior: true,
          fixedDutyCodeIds: true,
          fixedWeekdayDutyCodeIds: true,
          sortOrder: true,
        },
      }),
      prisma.rotaEntry.findMany({
        where: { teamId, date: { gte: rangeStart, lte: rangeEnd } },
        include: { dutyCode: true },
      }),
    ]);

  if (!config) {
    return NextResponse.json(
      { error: "Set up your Smart Roster settings first, then save them." },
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

  const offCode = (allDutyCodes as DutyCodeRow[]).find(
    (d) => !d.isWorkingDay && !d.isLeave
  );

  const alreadyOnLeave = new Set<string>(
    existingEntries
      .filter((e: (typeof existingEntries)[number]) => e.dutyCode.isLeave)
      .map(
        (e: (typeof existingEntries)[number]) =>
          `${e.staffId}__${e.date.toISOString().slice(0, 10)}`
      )
  );

  type StaffQueryRow = {
    id: string;
    name: string;
    isSenior: boolean;
    fixedDutyCodeIds: string | null;
    fixedWeekdayDutyCodeIds: string | null;
    sortOrder: number;
  };

  const staffInputs = (staffRows as StaffQueryRow[]).map((s) => {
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
  });

  type ShiftRuleRow = {
    dutyCodeId: string;
    minStaff: number;
    maxStaff: number;
    minSenior: number;
    weeklyFewest: number | null;
    weeklyMost: number | null;
    maxInRow: number | null;
    priority: number;
  };

  const shiftRules = (config.shiftRules as ShiftRuleRow[]).map((r) => ({
    dutyCodeId: r.dutyCodeId,
    dutyCodeName: dutyCodeById.get(r.dutyCodeId)?.name ?? "?",
    minStaff: r.minStaff,
    maxStaff: r.maxStaff,
    minSenior: r.minSenior,
    weeklyFewest: r.weeklyFewest,
    weeklyMost: r.weeklyMost,
    maxInRow: r.maxInRow,
    priority: r.priority,
  }));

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
    noConsecutiveWorkingDays: config.noConsecutiveWorkingDays,
  });

  const staffById = new Map<string, { id: string; name: string }>(
    staffInputs.map((s) => [s.id, { id: s.id, name: s.name }])
  );

  return NextResponse.json({
    weekDates,
    assignments: result.assignments.map((a: (typeof result.assignments)[number]) => ({
      staffId: a.staffId,
      staffName: staffById.get(a.staffId)?.name ?? "?",
      date: a.date,
      dutyCodeId: a.dutyCodeId,
      dutyCodeName: dutyCodeById.get(a.dutyCodeId)?.name ?? "?",
      dutyCodeColor: dutyCodeById.get(a.dutyCodeId)?.color ?? "#999",
    })),
    warnings: result.warnings,
  });
}
