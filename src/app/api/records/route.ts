import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

// Admin-only. Returns the daily log, the sick-leave list, and trips per person.
export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if ((session.user as any).role !== "ADMIN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const teamId = (session.user as any).teamId as string;

  const url = new URL(req.url);
  const start = url.searchParams.get("start");
  const end = url.searchParams.get("end");
  if (!start || !end) return NextResponse.json({ error: "start and end are required" }, { status: 400 });
  const range = { gte: new Date(start + "T00:00:00.000Z"), lte: new Date(end + "T00:00:00.000Z") };

  const [notes, sick, trips] = await Promise.all([
    prisma.dailyShiftNote.findMany({ where: { teamId, date: range }, orderBy: [{ date: "asc" }] }),
    prisma.sickLeaveRecord.findMany({ where: { teamId, date: range }, orderBy: [{ date: "asc" }] }),
    prisma.trip.findMany({ where: { teamId, date: range }, select: { date: true, driverName: true, assistantName: true } }),
  ]);

  // Trips per person: each trip counts once for the driver and once for the assistant.
  const people = new Map<string, { name: string; role: string; total: number; byDate: Record<string, number> }>();
  const add = (name: string | null, role: string, date: string) => {
    if (!name) return;
    const key = `${role}|${name.toLowerCase()}`;
    if (!people.has(key)) people.set(key, { name, role, total: 0, byDate: {} });
    const p = people.get(key)!;
    p.total++;
    p.byDate[date] = (p.byDate[date] ?? 0) + 1;
  };
  for (const t of trips) {
    const d = t.date.toISOString().slice(0, 10);
    add(t.driverName, "Driver", d);
    add(t.assistantName, "Vehicle Assistant", d);
  }

  return NextResponse.json({
    shiftNotes: notes.map((n: (typeof notes)[number]) => ({
      date: n.date.toISOString().slice(0, 10), shift: n.shift, teams: n.teams, sickLeave: n.sickLeave,
      calledIn: n.calledIn, tripsDone: n.tripsDone, missedTrips: n.missedTrips,
    })),
    sickLeave: sick.map((s: (typeof sick)[number]) => ({
      date: s.date.toISOString().slice(0, 10), name: s.name, designation: s.designation, shift: s.shift,
      mcNote: s.mcNote, replacedBy: s.replacedBy, remarks: s.remarks,
    })),
    people: Array.from(people.values()).sort((a, b) => b.total - a.total),
  });
}
