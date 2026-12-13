import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getDepartmentScope, staffDepartmentWhere } from "@/lib/department-scope";
import { SheetView } from "./sheet-view";

export default async function RotaSheetPage() {
  const session = await auth();
  const teamId = (session?.user as any)?.teamId as string;
  const role = (session?.user as any)?.role as string;
  const staffId = (session?.user as any)?.staffId as string | null;

  const scope = await getDepartmentScope(role, staffId);

  if (scope.restricted && !scope.linked) {
    return (
      <div className="rounded-xl border border-border bg-amber-50 p-4 text-sm text-amber-800">
        Your login isn't linked to a staff record yet, so we don't know which
        rota to show you. Ask an admin to link your login on the Users page.
      </div>
    );
  }

  const [staff, dutyCodes, team] = await Promise.all([
    prisma.staff.findMany({
      where: { teamId, isActive: true, ...staffDepartmentWhere(scope) },
      orderBy: { sortOrder: "asc" },
      select: { id: true, name: true, designation: true, department: true, rcNo: true },
    }),
    prisma.dutyCode.findMany({
      where: { teamId, isActive: true },
      orderBy: { sortOrder: "asc" },
      select: { id: true, code: true, name: true, isWorkingDay: true, isLeave: true },
    }),
    prisma.team.findUnique({
      where: { id: teamId },
      select: { name: true, departmentUnit: true },
    }),
  ]);

  return (
    <div>
      <div className="mb-4">
        <h1 className="text-2xl font-semibold">Rota sheet</h1>
        <p className="text-sm text-gray-500">
          Laid out like your Excel week tabs.
        </p>
      </div>
      <SheetView staff={staff} dutyCodes={dutyCodes} team={team} />
    </div>
  );
}
