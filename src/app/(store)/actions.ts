"use server";

import { z } from "zod";
import { query, queryOne } from "@/server/db";
import { choiceLabelsFor } from "@/lib/choices";
import { getProductsByIds } from "@/lib/catalog";
import { localizeProduct } from "@/i18n/catalog";
import { getLang } from "@/i18n/server";
import { deliveryNoteLine, findDeliveryArea } from "@/config/delivery";
import { dayPartOf } from "@/lib/pickup";
import { messages } from "@/i18n/messages";
import type { ActionResult, Product } from "@/lib/types";
import { notifyNewOrder } from "@/server/notify";

const orderInput = z.object({
  name: z.string().trim().min(2).max(80),
  phone: z.string().max(20),
  /** Optional. Saved with the order for the owner; place_order() doesn't take it. */
  email: z.union([z.literal(""), z.string().trim().toLowerCase().max(120).email()]).default(""),
  /** Text for a greeting card that goes with the order. */
  greeting: z.string().trim().max(250).default(""),
  notes: z.string().max(300),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  time: z.string().regex(/^\d{2}:\d{2}$/),
  fulfillment: z.enum(["pickup", "delivery"]),
  address: z.string().trim().max(200),
  /** Delivery area id from src/config/delivery.ts (the list of the shopper's language). */
  area: z.string().max(40).nullable(),
  /** The customer ticked the terms and privacy box. Required by the checkout. */
  accepted_terms: z.literal(true),
  items: z
    .array(
      z.object({
        product_id: z.string().uuid(),
        variant_id: z.string().max(40).nullable(),
        /** Picked option per choice group of the product (index), e.g. [1] for "פרווה". */
        choices: z.array(z.number().int().min(0).max(30)).max(6).default([]),
        quantity: z.number().int().min(1).max(50),
      }),
    )
    .min(1)
    .max(40),
});

/**
 * Error codes come from the place_order() database function (see db/schema.sql)
 * (plus INVALID_AREA from here) and are turned into customer text by lib/order-errors.ts on the client.
 */
export async function placeOrder(input: z.input<typeof orderInput>): Promise<ActionResult<{ id: string }>> {
  const parsed = orderInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: "INVALID_INPUT" };
  const o = parsed.data;
  const lang = await getLang();

  // Delivery: the area goes in front of the street address, and the fee the customer saw goes first in the
  // notes, both in Hebrew, so the owner reads them in the admin as part of the order.
  let address: string | null = null;
  const lines: string[] = [];
  if (o.fulfillment === "delivery") {
    const area = findDeliveryArea(lang, o.area);
    if (!area) return { ok: false, error: "INVALID_AREA" };
    address = `${area.he}, ${o.address}`;
    lines.push(deliveryNoteLine(area, lang === "en"));
  } else if (lang === "en") {
    lines.push("הזמנה מהאתר באנגלית");
  }
  // Customers choose morning / midday / evening; the time sent is that part's first open slot.
  lines.push(`זמן: ${messages.he.checkout.parts[dayPartOf(o.time)]}`);
  if (o.greeting) lines.push(`ברכה למשלוח: ${o.greeting}`);
  const notes = [...lines, o.notes].filter(Boolean).join("\n");

  // Choices (dairy/parve, flavour…) don't change the price, so place_order() doesn't know them: check them here,
  // in Hebrew from the database, and write them next to the size on the order lines once the order is in.
  const products = new Map((await getProductsByIds(o.items.map((i) => i.product_id))).map((p) => [p.id, p]));
  const picked: { productId: string; variantId: string | null; quantity: number; labels: string[] }[] = [];
  for (const item of o.items) {
    const product = products.get(item.product_id);
    if (!product) continue; // place_order reports it
    const labels = choiceLabelsFor(product.choices, item.choices);
    if (!labels) return { ok: false, error: `VARIANT_REQUIRED:${product.name}` };
    if (labels.length) picked.push({ productId: product.id, variantId: item.variant_id, quantity: item.quantity, labels });
  }

  try {
    const row = await queryOne<{ r: { id: string } }>(
      "select place_order($1, $2, $3, $4::date, $5::time, $6::jsonb, $7, $8) as r",
      [o.name, o.phone, notes, o.date, o.time, JSON.stringify(o.items), o.fulfillment, address],
    );
    const orderId = row!.r.id;
    if (o.email) await query("update orders set email = $1 where id = $2", [o.email, orderId]).catch((e) => console.error("saving email failed", e));
    if (picked.length) await labelChoices(orderId, picked, products).catch((e) => console.error("labelling choices failed", e));
    // Tells the owner right away (email, when set up in Vercel). Never blocks or fails the order.
    await notifyNewOrder(orderId).catch((e) => console.error("order notification failed", orderId, e));
    return { ok: true, data: { id: orderId } };
  } catch (e) {
    const message = e instanceof Error ? e.message : "";
    // Only pass through our own codes, never raw database errors.
    const code = /^[A-Z_]+(:.*)?$/.test(message) ? message : "UNKNOWN";
    if (code === "UNKNOWN") console.error("placeOrder failed", e);
    return { ok: false, error: code };
  }
}

/**
 * Adds the picked choices to the order lines: "20 כוסיות" becomes "20 כוסיות · פרווה". Lines of the same product,
 * size and quantity are interchangeable apart from their choices, so each one takes the next matching line.
 */
async function labelChoices(
  orderId: string,
  picked: { productId: string; variantId: string | null; quantity: number; labels: string[] }[],
  products: Map<string, Product>,
) {
  const rows = await query<{ id: string; product_id: string; variant_label: string | null; quantity: number }>(
    "select id::text, product_id::text, variant_label, quantity from order_items where order_id = $1",
    [orderId],
  );
  const used = new Set<string>();
  for (const p of picked) {
    const variantLabel = products.get(p.productId)?.variants.find((v) => v.id === p.variantId)?.label ?? null;
    const row = rows.find((r) => !used.has(r.id) && r.product_id === p.productId && r.quantity === p.quantity && r.variant_label === variantLabel);
    if (!row) continue;
    used.add(row.id);
    await query("update order_items set variant_label = $1 where id = $2", [[variantLabel, ...p.labels].filter(Boolean).join(" · "), row.id]);
  }
}

/** Fresh prices/availability for the cart (an owner may have changed them since it was filled), in the shopper's language. */
export async function fetchCartProducts(ids: string[]): Promise<Product[]> {
  const [products, lang] = await Promise.all([getProductsByIds(ids.slice(0, 60)), getLang()]);
  return products.map((p) => localizeProduct(p, lang));
}
