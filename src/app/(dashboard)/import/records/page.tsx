import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { RecordsImportForm } from "./records-import-form";

export default async function RecordsImportPage() {
  const session = await auth();
  if ((session?.user as any)?.role !== "ADMIN") redirect("/rota");
  return (
    <div className="max-w-2xl">
      <div className="mb-6">
        <h1 className="text-2xl font-semibold">Import records</h1>
        <p className="text-sm text-gray-500">
          Import the DAILY LOG, SICK LEAVE and TRIPS DATA tabs from your monthly workbook.
          Patient names, NID numbers and contact numbers are not stored.
        </p>
      </div>
      <RecordsImportForm />
    </div>
  );
}
