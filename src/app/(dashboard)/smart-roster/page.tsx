import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { SmartRosterView } from "./smart-roster-view";

export default async function SmartRosterPage() {
  const session = await auth();
  const teamId = (session?.user as any)?.teamId as string;
  const isAdmin = (session?.user as any)?.role === "ADMIN";

  if (!isAdmin) {
    redirect("/rota");
  }

  const [staff, dutyCodes] = await Promise.all([
    prisma.staff.findMany({
      where: { teamId, isActive: true },
      orderBy: { sortOrder: "asc" },
      select: {
        id: true,
        name: true,
        department: true,
        designation: true,
        isSenior: true,
        rosterSkip: true,
        fixedDutyCodeIds: true,
        fixedWeekdayDutyCodeIds: true,
      },
    }),
    prisma.dutyCode.findMany({
      where: { teamId, isActive: true, isWorkingDay: true },
      orderBy: { sortOrder: "asc" },
      select: { id: true, name: true, color: true },
    }),
  ]);

  return (
    <div className="max-w-4xl">
      <div className="mb-6 flex items-center gap-2">
        <h1 className="text-2xl font-semibold">Smart Roster</h1>
        <span className="rounded bg-amber-100 px-2 py-0.5 text-xs font-semibold uppercase tracking-wide text-amber-700">
          Beta
        </span>
      </div>

      <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
        Generates one week at a time. It covers every shift first, then
        shares the shift types out evenly so nobody ends up with a whole
        week of afternoons. Nothing is written to your rota until you press
        Apply. This feature is in beta — it works well for most wards, but
        check the result before applying, and use Undo if anything looks
        wrong.
      </div>

      <SmartRosterView
        staff={staff.map((s: (typeof staff)[number]) => {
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
            department: s.department,
            designation: s.designation,
            isSenior: s.isSenior,
            skip: s.rosterSkip,
            fixedDutyCodeIds: s.fixedDutyCodeIds
              ? s.fixedDutyCodeIds.split(",").filter(Boolean)
              : [],
            fixedWeekdayDutyCodeIds,
          };
        })}
        dutyCodes={dutyCodes}
      />
    </div>
  );
}
