import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

// DELETE /api/smart-roster/undo?batchId=xxx -- admin only. Removes exactly
// the RotaEntry rows written by that Apply. Note: if a cell already had a
// duty assigned before Apply overwrote it, undo clears the cell back to
// blank rather than restoring the old value -- Apply doesn't currently
// snapshot what it overwrote.
export async function DELETE(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if ((session.user as any).role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const teamId = (session.user as any).teamId as string;

  const batchId = new URL(req.url).searchParams.get("batchId");
  if (!batchId) {
    return NextResponse.json(
      { error: "batchId query param is required" },
      { status: 400 }
    );
  }

  const result = await prisma.rotaEntry.deleteMany({
    where: { teamId, smartRosterBatchId: batchId },
  });

  return NextResponse.json({ removed: result.count });
}
