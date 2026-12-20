import { NextResponse, type NextRequest } from "next/server";
import { UnauthorizedError, requireAdmin } from "@/server/auth";
import { query, iso } from "@/server/db";
import { buildXlsx, type Cell } from "@/server/xlsx";
import { ACTIVE_STATUSES, STATUS_META } from "@/lib/order-status";
import { dayPartOf } from "@/lib/pickup";
import { formatPhone } from "@/lib/format";
import { messages } from "@/i18n/messages";
import type { Order } from "@/lib/types";

/** The orders page's "download Excel" button: one row per order, filtered by pickup/delivery date and status. */
export const dynamic = "force-dynamic";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(req: NextRequest) {
  try {
    await requireAdmin();
  } catch (e) {
    if (e instanceof UnauthorizedError) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    throw e;
  }

  const sp = req.nextUrl.searchParams;
  const from = DATE.test(sp.get("from") ?? "") ? sp.get("from")! : null;
  const to = DATE.test(sp.get("to") ?? "") ? sp.get("to")! : null;
  const status = sp.get("status") ?? "all";

  const where: string[] = [];
  const params: unknown[] = [];
  if (from) where.push(`o.pickup_date >= $${params.push(from)}::date`);
  if (to) where.push(`o.pickup_date <= $${params.push(to)}::date`);
  if (status === "active") where.push(`o.status = any($${params.push([...ACTIVE_STATUSES])}::text[])`);
  else if (status === "completed" || status === "cancelled" || status === "new") where.push(`o.status = $${params.push(status)}`);

  const orders = await query<Order>(
    `select o.id::text, o.order_number, o.customer_name, o.phone, o.email, o.notes, o.fulfillment_type, o.delivery_address,
            o.pickup_date::text as pickup_date, to_char(o.pickup_time, 'HH24:MI') as pickup_time,
            o.status, o.total::float8 as total, ${iso("o.created_at")} as created_at,
            coalesce((
              select json_agg(json_build_object('product_name', i.product_name, 'variant_label', i.variant_label,
                'quantity', i.quantity) order by i.product_name)
              from order_items i where i.order_id = o.id), '[]'::json) as order_items
       from orders o
      ${where.length ? `where ${where.join(" and ")}` : ""}
      order by o.pickup_date, o.pickup_time, o.order_number
      limit 5000`,
    params,
  );

  const dmy = (d: string) => d.split("-").reverse().join("/");
  const created = (s: string) =>
    new Intl.DateTimeFormat("he-IL", { timeZone: "Asia/Jerusalem", dateStyle: "short", timeStyle: "short" }).format(new Date(s));
  const rows: Cell[][] = orders.map((o) => [
    o.order_number,
    dmy(o.pickup_date),
    messages.he.checkout.parts[dayPartOf(o.pickup_time)],
    o.fulfillment_type === "delivery" ? "משלוח" : "איסוף",
    o.delivery_address ?? "",
    o.customer_name,
    formatPhone(o.phone),
    o.email ?? "",
    (o.order_items ?? []).map((i) => `${i.product_name}${i.variant_label ? ` (${i.variant_label})` : ""} × ${i.quantity}`).join("\n"),
    o.total,
    STATUS_META[o.status]?.label ?? o.status,
    o.notes,
    created(o.created_at),
  ]);

  const file = buildXlsx({
    sheetName: "הזמנות",
    columns: [
      { header: "מספר הזמנה", width: 11 },
      { header: "תאריך", width: 12 },
      { header: "זמן ביום", width: 10 },
      { header: "איסוף/משלוח", width: 12 },
      { header: "כתובת", width: 28, wrap: true },
      { header: "שם", width: 18 },
      { header: "טלפון", width: 13 },
      { header: "מייל", width: 26 },
      { header: "פריטים", width: 45, wrap: true },
      { header: "סה״כ (₪)", width: 10 },
      { header: "סטטוס", width: 13 },
      { header: "הערות", width: 40, wrap: true },
      { header: "נוצרה", width: 17 },
    ],
    rows,
    totalLabel: "סה״כ",
    totalColumn: 9,
  });

  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem" }).format(new Date());
  return new NextResponse(new Uint8Array(file), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="orders-${today}.xlsx"; filename*=UTF-8''${encodeURIComponent(`הזמנות-${today}.xlsx`)}`,
      "Cache-Control": "no-store",
    },
  });
}
