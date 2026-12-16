import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

// Admin confirms one leave period. Its days go onto the rota.
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if ((session.user as any).role !== "ADMIN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const teamId = (session.user as any).teamId as string;
  const { id } = await params;

  const period = await prisma.leavePeriod.findFirst({ where: { id, teamId } });
  if (!period) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (period.status === "CONFIRMED") return NextResponse.json({ ok: true, alreadyConfirmed: true });

  const days: Date[] = [];
  for (let d = new Date(period.startDate); d <= period.endDate; d = new Date(d.getTime() + 86400000)) {
    days.push(new Date(d));
  }

  await prisma.$transaction([
    ...days.map((date) =>
      prisma.rotaEntry.upsert({
        where: { teamId_staffId_date: { teamId, staffId: period.staffId, date } },
        update: { dutyCodeId: period.dutyCodeId, leavePeriodId: period.id },
        create: { teamId, staffId: period.staffId, date, dutyCodeId: period.dutyCodeId, leavePeriodId: period.id },
      })
    ),
    prisma.leavePeriod.update({ where: { id: period.id }, data: { status: "CONFIRMED" } }),
  ]);

  return NextResponse.json({ ok: true, daysWritten: days.length });
}
