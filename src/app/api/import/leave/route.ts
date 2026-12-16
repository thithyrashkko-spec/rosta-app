import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const bodySchema = z.object({
  entries: z.array(z.object({
    rcn: z.string().nullable(),
    staffName: z.string().min(1),
    start: z.string(),
    end: z.string(),
    leaveType: z.string(),
    note: z.string().nullable(),
  })),
});

const PALETTE = ["#0ea5e9", "#f97316", "#a855f7", "#14b8a6", "#e11d48", "#84cc16", "#eab308", "#6366f1", "#64748b"];

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if ((session.user as any).role !== "ADMIN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const teamId = (session.user as any).teamId as string;

  const parsed = bodySchema.safeParse(await req.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });

  const staff = await prisma.staff.findMany({ where: { teamId }, select: { id: true, name: true, rcNo: true } });
  const byName = new Map(staff.map((s) => [s.name.replace(/\s+/g, " ").trim().toLowerCase(), s.id]));
  const byRcn = new Map(staff.filter((s) => s.rcNo).map((s) => [s.rcNo!.trim().toLowerCase(), s.id]));

  const codes = await prisma.dutyCode.findMany({ where: { teamId } });
  const codeByName = new Map(codes.map((c) => [c.name.toLowerCase(), c]));
  let nextSort = codes.reduce((m, c) => Math.max(m, c.sortOrder), -1) + 1;
  let colorIdx = 0;
  let codesCreated = 0;

  async function codeFor(leaveType: string) {
    const key = leaveType.toLowerCase();
    const found = codeByName.get(key);
    if (found) return found.id;
    const short = leaveType.slice(0, 8).toUpperCase();
    let candidate = short;
    let n = 1;
    while (codes.some((c) => c.code.toLowerCase() === candidate.toLowerCase())) {
      n++;
      candidate = `${short.slice(0, 6)}${n}`;
    }
    const created = await prisma.dutyCode.create({
      data: {
        teamId, code: candidate, name: leaveType,
        color: PALETTE[colorIdx++ % PALETTE.length],
        category: "Leave", isWorkingDay: false, isLeave: true,
        sortOrder: nextSort++,
      },
    });
    codes.push(created);
    codeByName.set(key, created);
    codesCreated++;
    return created.id;
  }

  let created = 0;
  let skipped = 0;
  const warnings: string[] = [];

  for (const e of parsed.data.entries) {
    const staffId =
      (e.rcn && byRcn.get(e.rcn.trim().toLowerCase())) ||
      byName.get(e.staffName.replace(/\s+/g, " ").trim().toLowerCase());
    if (!staffId) {
      warnings.push(`No staff member matches "${e.staffName}" (${e.start} to ${e.end}). Import the roster first, or check the name.`);
      continue;
    }
    const startDate = new Date(e.start + "T00:00:00.000Z");
    const endDate = new Date(e.end + "T00:00:00.000Z");

    const dup = await prisma.leavePeriod.findFirst({
      where: { teamId, staffId, startDate, endDate, leaveType: e.leaveType },
    });
    if (dup) {
      skipped++;
      continue;
    }

    const dutyCodeId = await codeFor(e.leaveType);
    await prisma.leavePeriod.create({
      data: {
        teamId, staffId, dutyCodeId, startDate, endDate,
        note: e.note, leaveType: e.leaveType, status: "PENDING",
      },
    });
    created++;
  }

  return NextResponse.json({ created, skipped, codesCreated, warnings });
}
