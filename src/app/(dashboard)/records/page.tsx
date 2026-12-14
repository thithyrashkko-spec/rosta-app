import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { RecordsView } from "./records-view";

export default async function RecordsPage() {
  const session = await auth();
  if ((session?.user as any)?.role !== "ADMIN") redirect("/rota");
  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-semibold">Records</h1>
        <p className="text-sm text-gray-500">Daily log, sick leave and trips. Admin only.</p>
      </div>
      <RecordsView />
    </div>
  );
}
