import "server-only";
import { brand } from "@/config/brand";
import { getOrder } from "@/lib/admin-data";
import { formatPhone } from "@/lib/format";
import { dayPartOf } from "@/lib/pickup";
import { messages } from "@/i18n/messages";

/**
 * Tells the owner as soon as an order comes in: posts the ready-made email (subject + HTML) to a Google Apps Script
 * web app, which sends it from the owner's Gmail (see docs/order-email-apps-script.md). Turned on by one Vercel
 * environment variable, ORDER_WEBHOOK_URL (the web app's /exec URL), and does nothing while it is missing.
 * The order is already saved, so a failure here is only logged.
 */
export async function notifyNewOrder(orderId: string) {
  const url = process.env.ORDER_WEBHOOK_URL;
  if (!url) return;
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url)) {
    console.error("ORDER_WEBHOOK_URL must be the Apps Script web app's https://script.google.com/macros/s/…/exec URL");
    return;
  }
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
    ...(order.email ? ([["מייל", order.email]] as [string, string][]) : []),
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

  // Apps Script answers a successful POST with a 302 to its result page (the email is already sent by then).
  // A script error comes back as a 200 HTML error page instead, so anything but a redirect is logged.
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({ subject: `הזמנה חדשה #${order.order_number} – ${order.customer_name}, ${when}`, html, name: brand.name }),
    redirect: "manual",
    signal: AbortSignal.timeout(10000),
  });
  const clip = (t: string) => t.replace(/\s+/g, " ").slice(0, 500);
  if (res.status < 300 || res.status >= 400) {
    console.error("order email failed", order.order_number, res.status, clip(await res.text()));
    return;
  }
  // The redirect leads to what doPost returned ("ok", or "error: …" from the script's own catch). Reading it only
  // fetches that saved answer; it doesn't run the script again.
  const location = res.headers.get("location") ?? "";
  let answer = "(no answer page)";
  if (/^https:\/\/script\.googleusercontent\.com\//.test(location)) {
    answer = clip(await (await fetch(location, { signal: AbortSignal.timeout(8000) })).text()).slice(0, 200);
  }
  if (/^ok\b/i.test(answer)) console.log("order email sent", order.order_number);
  else console.error("order email: Apps Script answered", order.order_number, answer);
}
