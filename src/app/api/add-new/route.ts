import { timingSafeEqual } from "node:crypto";
import { getDb } from "@/server/db";
import { addMissingFromCatalog, applyCatalogUpdates, readCatalog, renameAndOrderCategories, replaceCatalogImages, syncCatalog } from "@/server/seed";

/**
 * Adds the categories from seed/catalog.json that the live database doesn't have yet, with their products,
 * and fills categories that are still empty (`npm run db:add-new` for hosts where the database URL can't be
 * copied to a laptop). Existing products, prices and orders are never changed. Safe to call twice.
 *
 * POST with `Authorization: Bearer <SETUP_TOKEN>`. 404 unless SETUP_TOKEN is set; remove it afterwards.
 * Optional JSON body `{ "enableDelivery": true, "minLeadHours": 24 }` also sets those two settings
 * (the same fields as in the admin); `{ "renameCategories": { "old": "new" }, "orderCategories": true }`
 * renames categories first and then puts them in the catalog's order; `{ "syncCatalog": true }` applies the
 * catalog's `sync` plan (aligns the listed categories with the printed catalog: prices, options, new items), and
 * `{ "replaceImages": true }` swaps in the photos listed in `sync.images` (once per change), and
 * `{ "applyUpdates": true }` applies `sync.updates` (adds the listed new products, sets customer choices, drops tags).
 */
export const maxDuration = 60;

function tokenMatches(header: string | null, token: string) {
  const given = Buffer.from(header ?? "");
  const expected = Buffer.from(`Bearer ${token}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export async function POST(request: Request) {
  const token = process.env.SETUP_TOKEN;
  if (!token) return new Response("Not found", { status: 404 });
  if (!tokenMatches(request.headers.get("authorization"), token)) return new Response("Unauthorized", { status: 401 });

  const body = (await request.json().catch(() => null)) as {
    enableDelivery?: unknown;
    minLeadHours?: unknown;
    renameCategories?: unknown;
    orderCategories?: unknown;
    syncCatalog?: unknown;
    replaceImages?: unknown;
    applyUpdates?: unknown;
  } | null;
  const db = await getDb();
  const catalog = await readCatalog();
  const renames =
    body?.renameCategories && typeof body.renameCategories === "object"
      ? Object.fromEntries(Object.entries(body.renameCategories).filter((e): e is [string, string] => typeof e[1] === "string"))
      : {};
  // Rename before adding, so a renamed category isn't created a second time under its new name.
  const categories = Object.keys(renames).length || body?.orderCategories === true ? await renameAndOrderCategories(db, catalog, renames) : null;
  const added = await addMissingFromCatalog(db, catalog);
  // New categories go to the end when added; order once more so they land in their place.
  if (categories) categories.order = (await renameAndOrderCategories(db, catalog, {})).order;
  const synced = body?.syncCatalog === true ? await syncCatalog(db, catalog) : null;
  const imagesReplaced = body?.replaceImages === true ? await replaceCatalogImages(db, catalog) : null;
  const updates = body?.applyUpdates === true ? await applyCatalogUpdates(db, catalog) : null;
  if (body?.enableDelivery === true) await db.query("update business_settings set delivery_enabled = true where id = 1");
  const hours = body?.minLeadHours;
  if (typeof hours === "number" && Number.isInteger(hours) && hours >= 0 && hours <= 336) {
    await db.query("update business_settings set min_lead_hours = $1 where id = 1", [hours]);
  }
  const [s] = await db.query<{ delivery_enabled: boolean; min_lead_hours: number }>(
    "select delivery_enabled, min_lead_hours from business_settings where id = 1",
  );
  return Response.json({ ok: true, ...added, categoryChanges: categories, catalogSync: synced, imagesReplaced, updates, deliveryEnabled: s.delivery_enabled, minLeadHours: s.min_lead_hours });
}
