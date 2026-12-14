import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const tripSchema = z.object({
  date: z.string(), shift: z.string(), dispatched: z.string().nullable(), returned: z.string().nullable(),
  serviceCategory: z.string().nullable(), emergency: z.string().nullable(), tripCategory: z.string().nullable(),
  o2: z.boolean(), vehicle: z.string().nullable(), emt1: z.string().nullable(), emt2: z.string().nullable(),
  driverName: z.string().nullable(), assistantName: z.string().nullable(),
});
const sickSchema = z.object({
  date: z.string(), name: z.string(), designation: z.string().nullable(), shift: z.string().nullable(),
  mcNote: z.string().nullable(), replacedBy: z.string().nullable(), remarks: z.string().nullable(),
});
const noteSchema = z.object({
  date: z.string(), shift: z.enum(["MORNING", "EVENING", "NIGHT"]), teams: z.number(), sickLeave: z.number(),
  calledIn: z.number(), tripsDone: z.number(), missedTrips: z.number(),
});
const bodySchema = z.object({
  trips: z.array(tripSchema),
  sickLeave: z.array(sickSchema),
  shiftNotes: z.array(noteSchema),
});

// Replaces only the date range covered by each section of the file, so
// importing December never wipes November.
function rangeOf(dates: string[]) {
  if (dates.length === 0) return null;
  const sorted = [...dates].sort();
  return {
    gte: new Date(sorted[0] + "T00:00:00.000Z"),
    lte: new Date(sorted[sorted.length - 1] + "T00:00:00.000Z"),
  };
}

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if ((session.user as any).role !== "ADMIN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const teamId = (session.user as any).teamId as string;

  const parsed = bodySchema.safeParse(await req.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  const { trips, sickLeave, shiftNotes } = parsed.data;

  let tripsSaved = 0;
  const tripRange = rangeOf(trips.map((t) => t.date));
  if (tripRange) {
    await prisma.trip.deleteMany({ where: { teamId, date: tripRange } });
    const res = await prisma.trip.createMany({
      data: trips.map((t) => ({
        teamId,
        date: new Date(t.date + "T00:00:00.000Z"),
        shift: t.shift,
        dispatched: t.dispatched,
        returned: t.returned,
        serviceCategory: t.serviceCategory,
        emergency: t.emergency,
        tripCategory: t.tripCategory,
        o2: t.o2,
        vehicle: t.vehicle,
        emt1: t.emt1,
        emt2: t.emt2,
        driverName: t.driverName,
        assistantName: t.assistantName,
      })),
    });
    tripsSaved = res.count;
  }

  let sickSaved = 0;
  const sickRange = rangeOf(sickLeave.map((s) => s.date));
  if (sickRange) {
    await prisma.sickLeaveRecord.deleteMany({ where: { teamId, date: sickRange } });
    const res = await prisma.sickLeaveRecord.createMany({
      data: sickLeave.map((s) => ({
        teamId,
        date: new Date(s.date + "T00:00:00.000Z"),
        name: s.name,
        designation: s.designation,
        shift: s.shift,
        mcNote: s.mcNote,
        replacedBy: s.replacedBy,
        remarks: s.remarks,
      })),
    });
    sickSaved = res.count;
  }

  let notesSaved = 0;
  for (const n of shiftNotes) {
    await prisma.dailyShiftNote.upsert({
      where: { teamId_date_shift: { teamId, date: new Date(n.date + "T00:00:00.000Z"), shift: n.shift } },
      update: { teams: n.teams, sickLeave: n.sickLeave, calledIn: n.calledIn, tripsDone: n.tripsDone, missedTrips: n.missedTrips },
      create: {
        teamId, date: new Date(n.date + "T00:00:00.000Z"), shift: n.shift,
        teams: n.teams, sickLeave: n.sickLeave, calledIn: n.calledIn, tripsDone: n.tripsDone, missedTrips: n.missedTrips,
      },
    });
    notesSaved++;
  }

  return NextResponse.json({ tripsSaved, sickSaved, notesSaved });
}
