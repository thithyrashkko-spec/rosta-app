import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

// GET /api/smart-roster/settings -- returns the config plus one rule row
// per active working duty code (creating defaults in memory, not in the
// DB, for any code that doesn't have a saved rule yet).
export async function GET() {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const teamId = (session.user as any).teamId as string;

  const [config, dutyCodes] = await Promise.all([
    prisma.smartRosterConfig.findUnique({
      where: { teamId },
      include: { shiftRules: true },
    }),
    prisma.dutyCode.findMany({
      where: { teamId, isActive: true, isWorkingDay: true },
      orderBy: { sortOrder: "asc" },
    }),
  ]);

  type RuleRow = {
    dutyCodeId: string;
    minStaff: number;
    maxStaff: number;
    minSenior: number;
    weeklyFewest: number | null;
    weeklyMost: number | null;
    maxInRow: number | null;
    priority: number;
  };
  const ruleByDutyCode = new Map<string, RuleRow>(
    ((config?.shiftRules ?? []) as RuleRow[]).map((r) => [r.dutyCodeId, r])
  );

  return NextResponse.json({
    seniorLabel: config?.seniorLabel ?? "Senior",
    seniorLabelPlural: config?.seniorLabelPlural ?? "Seniors",
    totalDutiesFewest: config?.totalDutiesFewest ?? null,
    totalDutiesMost: config?.totalDutiesMost ?? null,
    offWeeklyFewest: config?.offWeeklyFewest ?? null,
    offWeeklyMost: config?.offWeeklyMost ?? null,
    noConsecutiveWorkingDays: config?.noConsecutiveWorkingDays ?? false,
    shiftRules: dutyCodes.map((d: (typeof dutyCodes)[number]) => {
      const r = ruleByDutyCode.get(d.id);
      return {
        dutyCodeId: d.id,
        dutyCodeName: d.name,
        dutyCodeColor: d.color,
        minStaff: r?.minStaff ?? 0,
        maxStaff: r?.maxStaff ?? 0,
        minSenior: r?.minSenior ?? 0,
        weeklyFewest: r?.weeklyFewest ?? null,
        weeklyMost: r?.weeklyMost ?? null,
        maxInRow: r?.maxInRow ?? null,
        priority: r?.priority ?? 3,
      };
    }),
  });
}

const ruleSchema = z.object({
  dutyCodeId: z.string(),
  minStaff: z.number().min(0),
  maxStaff: z.number().min(0),
  minSenior: z.number().min(0),
  weeklyFewest: z.number().min(0).nullable(),
  weeklyMost: z.number().min(0).nullable(),
  maxInRow: z.number().min(0).nullable(),
  priority: z.number().min(1).max(4),
});

const saveSchema = z.object({
  seniorLabel: z.string().min(1),
  seniorLabelPlural: z.string().min(1),
  totalDutiesFewest: z.number().min(0).nullable(),
  totalDutiesMost: z.number().min(0).nullable(),
  offWeeklyFewest: z.number().min(0).nullable(),
  offWeeklyMost: z.number().min(0).nullable(),
  noConsecutiveWorkingDays: z.boolean(),
  shiftRules: z.array(ruleSchema),
});

// PATCH /api/smart-roster/settings -- admin only, saves everything at once.
export async function PATCH(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if ((session.user as any).role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const teamId = (session.user as any).teamId as string;

  const body = await req.json();
  const parsed = saveSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const config = await prisma.smartRosterConfig.upsert({
    where: { teamId },
    update: {
      seniorLabel: parsed.data.seniorLabel,
      seniorLabelPlural: parsed.data.seniorLabelPlural,
      totalDutiesFewest: parsed.data.totalDutiesFewest,
      totalDutiesMost: parsed.data.totalDutiesMost,
      offWeeklyFewest: parsed.data.offWeeklyFewest,
      offWeeklyMost: parsed.data.offWeeklyMost,
      noConsecutiveWorkingDays: parsed.data.noConsecutiveWorkingDays,
    },
    create: {
      teamId,
      seniorLabel: parsed.data.seniorLabel,
      seniorLabelPlural: parsed.data.seniorLabelPlural,
      totalDutiesFewest: parsed.data.totalDutiesFewest,
      totalDutiesMost: parsed.data.totalDutiesMost,
      offWeeklyFewest: parsed.data.offWeeklyFewest,
      offWeeklyMost: parsed.data.offWeeklyMost,
      noConsecutiveWorkingDays: parsed.data.noConsecutiveWorkingDays,
    },
  });

  for (const r of parsed.data.shiftRules) {
    await prisma.dutyShiftRule.upsert({
      where: {
        configId_dutyCodeId: { configId: config.id, dutyCodeId: r.dutyCodeId },
      },
      update: {
        minStaff: r.minStaff,
        maxStaff: r.maxStaff,
        minSenior: r.minSenior,
        weeklyFewest: r.weeklyFewest,
        weeklyMost: r.weeklyMost,
        maxInRow: r.maxInRow,
        priority: r.priority,
      },
      create: {
        configId: config.id,
        dutyCodeId: r.dutyCodeId,
        minStaff: r.minStaff,
        maxStaff: r.maxStaff,
        minSenior: r.minSenior,
        weeklyFewest: r.weeklyFewest,
        weeklyMost: r.weeklyMost,
        maxInRow: r.maxInRow,
        priority: r.priority,
      },
    });
  }

  return NextResponse.json({ ok: true });
}
