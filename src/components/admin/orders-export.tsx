import { FileSpreadsheet } from "lucide-react";
import { buttonClass } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/field";

/**
 * "Download Excel" on the orders page. A plain GET form to /api/admin/orders-export, so the browser downloads the
 * file itself. Dates filter by pickup / delivery day; leave them empty for every order.
 */
export function OrdersExport() {
  return (
    <details className="group relative">
      <summary className={buttonClass({ variant: "secondary", className: "cursor-pointer list-none [&::-webkit-details-marker]:hidden" })}>
        <FileSpreadsheet className="size-[18px]" />
        הורדת אקסל
      </summary>
      <form
        action="/api/admin/orders-export"
        method="get"
        className="absolute end-0 z-20 mt-2 flex w-[min(20rem,calc(100vw-2rem))] flex-col gap-3 rounded-2xl border border-line bg-white p-4 shadow-lg"
      >
        <p className="text-[14px] text-muted">לפי יום האיסוף או המשלוח. בלי תאריכים יורדות כל ההזמנות.</p>
        <label className="flex flex-col gap-1 text-[15px] font-semibold">
          מתאריך
          <Input type="date" name="from" />
        </label>
        <label className="flex flex-col gap-1 text-[15px] font-semibold">
          עד תאריך
          <Input type="date" name="to" />
        </label>
        <label className="flex flex-col gap-1 text-[15px] font-semibold">
          אילו הזמנות
          <Select name="status" defaultValue="all">
            <option value="all">כולן</option>
            <option value="active">פעילות</option>
            <option value="new">חדשות</option>
            <option value="completed">נמסרו</option>
            <option value="cancelled">בוטלו</option>
          </Select>
        </label>
        <button type="submit" className={buttonClass({ className: "w-full" })}>
          <FileSpreadsheet className="size-[18px]" />
          הורדה
        </button>
      </form>
    </details>
  );
}
