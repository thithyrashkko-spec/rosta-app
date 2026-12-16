import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { LeaveImportForm } from "./leave-import-form";

export default async function LeaveImportPage() {
  const session = await auth();
  if ((session?.user as any)?.role !== "ADMIN") redirect("/rota");
  return (
    <div className="max-w-2xl">
      <div className="mb-6">
        <h1 className="text-2xl font-semibold">Import leave</h1>
        <p className="text-sm text-gray-500">
          Imports the Leave Entry sheet. Imported leave is pending until you confirm it on the Leave calendar.
        </p>
      </div>
      <LeaveImportForm />
    </div>
  );
}
