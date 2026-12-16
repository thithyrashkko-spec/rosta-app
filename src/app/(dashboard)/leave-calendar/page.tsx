import { auth } from "@/lib/auth";
import { LeaveCalendarView } from "./leave-calendar-view";

export default async function LeaveCalendarPage() {
  const session = await auth();
  const isAdmin = (session?.user as any)?.role === "ADMIN";
  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-semibold">Leave calendar</h1>
        <p className="text-sm text-gray-500">
          {isAdmin
            ? "Pending leave shows here until you confirm it. Confirmed leave also appears on the rota."
            : "Your leave. Pending leave is waiting for admin confirmation."}
        </p>
      </div>
      <LeaveCalendarView isAdmin={isAdmin} />
    </div>
  );
}
