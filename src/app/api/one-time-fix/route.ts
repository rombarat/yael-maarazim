import { getDb, query } from "@/server/db";
import { getPickupDays, israelNow } from "@/lib/pickup";
import type { BlockedDate, BusinessSettings } from "@/lib/types";

/**
 * Temporary, preview-only diagnostic for Yael's store (Dec 20): why can't an order be placed for tomorrow?
 * ?apply=lead12 sets the lead time to 12 hours; otherwise read-only. Runs only on a preview build of this branch in Yael's own Vercel project.
 */
function allowed() {
  return (
    process.env.VERCEL_ENV === "preview" &&
    (process.env.VERCEL_GIT_COMMIT_REF ?? "").startsWith("yael-dec20-") &&
    (process.env.VERCEL_PROJECT_PRODUCTION_URL ?? "").endsWith("metukim-beahava.com")
  );
}

export async function GET(request: Request) {
  if (!allowed()) return new Response("Not found", { status: 404 });
  const db = await getDb();
  // Rom asked (Dec 20) to shorten the order lead time: first to 12 hours, then to none (same-day orders).
  const apply = new URL(request.url).searchParams.get("apply");
  if (apply === "lead12" || apply === "lead0") {
    await db.query("update business_settings set min_lead_hours = $1 where id = 1", [apply === "lead0" ? 0 : 12]);
  }
  const [s] = await db.query<BusinessSettings & { db_now: string; db_tz_now: string }>(
    `select weekly_hours, min_lead_hours, max_days_ahead, slot_interval_minutes, accepting_orders, time_zone, delivery_enabled,
            now()::text as db_now, (now() at time zone time_zone)::text as db_tz_now from business_settings where id = 1`,
  );
  const blocked = await db.query<BlockedDate>("select date::text as date, reason from blocked_dates order by date");
  const now = israelNow(new Date(), s.time_zone);
  const days = getPickupDays(s, blocked, now);
  const checks = [];
  for (const d of days.slice(0, 3)) {
    for (const t of [...d.slots.slice(0, 2), ...d.slots.slice(-1)]) {
      const [r] = await db.query<Record<string, unknown>>(
        `select
           exists (select 1 from blocked_dates where date = $1::date) as blocked,
           $1::date > ((now() at time zone s.time_zone)::date + s.max_days_ahead) as too_far,
           s.weekly_hours -> extract(dow from $1::date)::int::text as day,
           ($1::date + $2::time) < (now() at time zone s.time_zone) + make_interval(hours => s.min_lead_hours) as lead_time_fail
         from business_settings s where id = 1`,
        [d.date, t],
      );
      checks.push({ date: d.date, time: t, ...r });
    }
  }
  const emailColumn = await query("select column_name, data_type from information_schema.columns where table_name = 'orders' and column_name = 'email'");
  const orderCount = await query("select count(*)::int as n, count(email)::int as with_email from orders");
  const recentOrders = await query("select order_number, status, to_char(created_at at time zone 'Asia/Jerusalem', 'YYYY-MM-DD HH24:MI') as created_il, fulfillment_type from orders where created_at > now() - interval '7 days' order by created_at desc limit 20");
  return Response.json({ recentOrders, emailColumn, orderCount, settings: s, blocked, now, days: days.slice(0, 4), checks }, { headers: { "cache-control": "no-store" } });
}
