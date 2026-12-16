import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

// Admins see every leave period in the range. Staff see only their own.
export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const user = session.user as any;
  const teamId = user.teamId as string;
  const isAdmin = user.role === "ADMIN";

  const url = new URL(req.url);
  const start = url.searchParams.get("start");
  const end = url.searchParams.get("end");
  if (!start || !end) return NextResponse.json({ error: "start and end are required" }, { status: 400 });

  if (!isAdmin && !user.staffId) {
    return NextResponse.json({ periods: [], message: "Your login isn't linked to a staff record yet." });
  }

  const periods = await prisma.leavePeriod.findMany({
    where: {
      teamId,
      startDate: { lte: new Date(end + "T00:00:00.000Z") },
      endDate: { gte: new Date(start + "T00:00:00.000Z") },
      ...(isAdmin ? {} : { staffId: user.staffId as string }),
    },
    orderBy: { startDate: "asc" },
    select: {
      id: true, staffId: true, startDate: true, endDate: true, leaveType: true, status: true, note: true,
      staff: { select: { name: true } },
    },
  });

  return NextResponse.json({
    isAdmin,
    periods: periods.map((p: (typeof periods)[number]) => ({
      id: p.id,
      staffId: p.staffId,
      staffName: p.staff.name,
      start: p.startDate.toISOString().slice(0, 10),
      end: p.endDate.toISOString().slice(0, 10),
      leaveType: p.leaveType ?? "Leave",
      status: p.status,
      note: p.note,
    })),
  });
}
