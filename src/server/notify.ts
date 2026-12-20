import "server-only";
import { brand } from "@/config/brand";
import { getOrder } from "@/lib/admin-data";
import { formatPhone } from "@/lib/format";
import { dayPartOf } from "@/lib/pickup";
import { messages } from "@/i18n/messages";

/**
 * Emails the owner as soon as an order comes in, through Resend's HTTP API (free plan: 3,000 emails a month,
 * no package needed). Turned on by two Vercel environment variables, and does nothing while either is missing:
 *  - RESEND_API_KEY      the key from resend.com → API Keys
 *  - ORDER_NOTIFY_EMAIL  where to send (with Resend's shared sender, it must be the email the Resend account uses)
 * Optional: ORDER_NOTIFY_FROM, once a domain is verified in Resend (e.g. "הזמנות <orders@example.com>").
 * The order is already saved, so a failure here is only logged.
 */
export async function notifyNewOrder(orderId: string) {
  const key = process.env.RESEND_API_KEY;
  const to = process.env.ORDER_NOTIFY_EMAIL;
  if (!key || !to) return;
  const order = await getOrder(orderId);
  if (!order) return;

  const site = process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "";
  const [y, m, d] = order.pickup_date.split("-");
  const when = `${d}/${m}/${y}, ${messages.he.checkout.parts[dayPartOf(order.pickup_time)]}`;
  const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const items = (order.order_items ?? [])
    .map((i) => `<li>${esc(i.product_name)}${i.variant_label ? ` (${esc(i.variant_label)})` : ""} × ${i.quantity}: ₪${i.line_total}</li>`)
    .join("");
  const rows: [string, string][] = [
    ["שם", order.customer_name],
    ["טלפון", formatPhone(order.phone)],
    [order.fulfillment_type === "delivery" ? "משלוח" : "איסוף", when],
    ...(order.delivery_address ? ([["כתובת", order.delivery_address]] as [string, string][]) : []),
    ["סה״כ", `₪${order.total}`],
  ];
  const html = `<div dir="rtl" style="font-family:Arial,sans-serif;font-size:16px;line-height:1.6">
<h2 style="margin:0 0 8px">הזמנה חדשה #${order.order_number}</h2>
${rows.map(([k, v]) => `<div><b>${k}:</b> ${esc(v)}</div>`).join("")}
<ul>${items}</ul>
${order.notes ? `<div style="white-space:pre-line"><b>הערות:</b> ${esc(order.notes)}</div>` : ""}
${site ? `<p><a href="${site}/admin/orders/${order.id}">לפתוח את ההזמנה בניהול</a></p>` : ""}
</div>`;

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: process.env.ORDER_NOTIFY_FROM || `${brand.name} <onboarding@resend.dev>`,
      to: [to],
      subject: `הזמנה חדשה #${order.order_number} – ${order.customer_name}, ${when}`,
      html,
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) console.error("order email failed", res.status, (await res.text()).slice(0, 300));
}
