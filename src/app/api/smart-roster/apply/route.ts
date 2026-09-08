import { NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const bodySchema = z.object({
  assignments: z.array(
    z.object({
      staffId: z.string(),
      date: z.string(),
      dutyCodeId: z.string(),
    })
  ),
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
  const userId = (session.user as any).id as string;

  const body = await req.json();
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const batchId = randomUUID();

  for (const a of parsed.data.assignments) {
    const date = new Date(a.date + "T00:00:00.000Z");
    await prisma.rotaEntry.upsert({
      where: {
        teamId_staffId_date: { teamId, staffId: a.staffId, date },
      },
      update: {
        dutyCodeId: a.dutyCodeId,
        leavePeriodId: null,
        smartRosterBatchId: batchId,
        updatedByUserId: userId,
      },
      create: {
        teamId,
        staffId: a.staffId,
        date,
        dutyCodeId: a.dutyCodeId,
        smartRosterBatchId: batchId,
        updatedByUserId: userId,
      },
    });
  }

  return NextResponse.json({ batchId, written: parsed.data.assignments.length });
}
