import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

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
  shiftRules: z.array(ruleSchema),
});

// GET: settings plus one row per active working duty code, with defaults
// for any code that has no saved rule yet.
export async function GET() {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const teamId = (session.user as any).teamId as string;

  const [config, dutyCodes] = await Promise.all([
    prisma.smartRosterConfig.findUnique({
      where: { teamId },
      include: { shiftRules: true },
    }),
    prisma.dutyCode.findMany({
      where: { teamId, isActive: true, isWorkingDay: true },
      orderBy: { sortOrder: "asc" },
      select: { id: true, name: true, color: true },
    }),
  ]);

  const ruleByCode = new Map(
    (config?.shiftRules ?? []).map((r: { dutyCodeId: string } & Record<string, any>) => [r.dutyCodeId, r])
  );

  const shiftRules = dutyCodes.map((d: { id: string; name: string; color: string }) => {
    const r = ruleByCode.get(d.id) as any;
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
  });

  return NextResponse.json({
    seniorLabel: config?.seniorLabel ?? "Senior",
    seniorLabelPlural: config?.seniorLabelPlural ?? "Seniors",
    totalDutiesFewest: config?.totalDutiesFewest ?? null,
    totalDutiesMost: config?.totalDutiesMost ?? null,
    offWeeklyFewest: config?.offWeeklyFewest ?? null,
    offWeeklyMost: config?.offWeeklyMost ?? null,
    shiftRules,
  });
}

// PATCH: admin only. Saves the settings and replaces each duty code's rule.
export async function PATCH(req: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if ((session.user as any).role !== "ADMIN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const teamId = (session.user as any).teamId as string;

  const parsed = saveSchema.safeParse(await req.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  const d = parsed.data;

  const config = await prisma.smartRosterConfig.upsert({
    where: { teamId },
    update: {
      seniorLabel: d.seniorLabel,
      seniorLabelPlural: d.seniorLabelPlural,
      totalDutiesFewest: d.totalDutiesFewest,
      totalDutiesMost: d.totalDutiesMost,
      offWeeklyFewest: d.offWeeklyFewest,
      offWeeklyMost: d.offWeeklyMost,
    },
    create: {
      teamId,
      seniorLabel: d.seniorLabel,
      seniorLabelPlural: d.seniorLabelPlural,
      totalDutiesFewest: d.totalDutiesFewest,
      totalDutiesMost: d.totalDutiesMost,
      offWeeklyFewest: d.offWeeklyFewest,
      offWeeklyMost: d.offWeeklyMost,
    },
  });

  for (const r of d.shiftRules) {
    const fields = {
      minStaff: r.minStaff,
      maxStaff: r.maxStaff,
      minSenior: r.minSenior,
      weeklyFewest: r.weeklyFewest,
      weeklyMost: r.weeklyMost,
      maxInRow: r.maxInRow,
      priority: r.priority,
    };
    await prisma.dutyShiftRule.upsert({
      where: { configId_dutyCodeId: { configId: config.id, dutyCodeId: r.dutyCodeId } },
      update: fields,
      create: { configId: config.id, dutyCodeId: r.dutyCodeId, ...fields },
    });
  }

  return NextResponse.json({ ok: true });
}
