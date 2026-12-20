import { timingSafeEqual } from "node:crypto";
import { CATALOG_UPDATE_REV } from "@/config/catalog-update";
import { getDb } from "@/server/db";
import { shrinkImage } from "@/server/images";

/**
 * Temporary, preview-only fix for Yael's live store (Dec 20). Never merged to main.
 * GET ?token=<ONE_TIME_FIX_TOKEN>            → JSON report, changes nothing
 * GET ?token=<ONE_TIME_FIX_TOKEN>&apply=1    → applies the fixes below (safe to repeat), then reports
 *  - flavour choice (chocolate / vanilla) on the round and rectangular event cakes, not mousse or cheese cakes
 *  - dairy / parve choice on the mousse cups
 *  - marks the old "update the site" catalog button as done, so it can't add duplicate cakes under old names
 *  - shrinks stored photos over 500 KB to 1600px JPEG, now that photos are served without Vercel resizing
 */
export const maxDuration = 300;

const FLAVOR = [{ id: "flavor", label: "טעם", options: ["שוקולד", "וניל"] }];
const KIND = [{ id: "kind", label: "חלבי או פרווה", options: ["חלבי", "פרווה"] }];
const FLAVOR_CAKES = [
  "עוגת בר מצווה",
  "עוגת בת מצווה",
  "עוגת רוזטות אומברה",
  "ריבועי שוקולד",
  "מלבנית ענקית",
  "חגיגה בקרטון",
  "חגיגה בקרטון משודרגת",
  "סמאש קייק",
  "עוגת עגולה מעוצבת",
];

function tokenOk(given: string | null) {
  const token = process.env.ONE_TIME_FIX_TOKEN;
  if (!token || token.length < 24 || !given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function GET(request: Request) {
  if (process.env.VERCEL_ENV === "production" || !process.env.ONE_TIME_FIX_TOKEN) return new Response("Not found", { status: 404 });
  const url = new URL(request.url);
  if (!tokenOk(url.searchParams.get("token"))) return new Response("Unauthorized", { status: 401 });
  const db = await getDb();
  const done: Record<string, unknown> = {};

  if (url.searchParams.get("apply") === "1") {
    const flavor = await db.query<{ name: string }>(
      `update products p set choices = $1::jsonb from categories c
        where c.id = p.category_id and c.name = 'עוגות לאירועים' and p.name = any($2::text[]) returning p.name`,
      [JSON.stringify(FLAVOR), FLAVOR_CAKES],
    );
    const kind = await db.query<{ name: string }>(
      `update products p set choices = $1::jsonb from categories c
        where c.id = p.category_id and c.name = 'קינוחים ועוגות' and p.name = 'קינוחי כוסות במיגוון טעמים' returning p.name`,
      [JSON.stringify(KIND)],
    );
    await db.query("update business_settings set catalog_rev = $1 where id = 1", [CATALOG_UPDATE_REV]);
    const shrunk: { id: string; before: number; after: number }[] = [];
    const big = await db.query<{ id: string; content_type: string }>(
      "select id::text, content_type from images where octet_length(data) > 500 * 1024 order by octet_length(data) desc",
    );
    for (const img of big) {
      const [row] = await db.query<{ b64: string }>("select encode(data, 'base64') as b64 from images where id = $1", [img.id]);
      const before = Buffer.from(row.b64, "base64");
      const out = await shrinkImage(new Uint8Array(before), img.content_type);
      if (out.bytes.length < before.length) {
        await db.query("update images set data = decode($2, 'base64'), content_type = $3 where id = $1", [
          img.id,
          Buffer.from(out.bytes).toString("base64"),
          out.contentType,
        ]);
        shrunk.push({ id: img.id, before: before.length, after: out.bytes.length });
      }
    }
    Object.assign(done, { flavor: flavor.map((r) => r.name), kind: kind.map((r) => r.name), shrunk: shrunk.length, shrunkDetail: shrunk });
  }

  const [settings] = await db.query<{ catalog_rev: string | null; banner_url: string | null }>(
    "select catalog_rev, banner_url from business_settings where id = 1",
  );
  const withChoices = await db.query<{ name: string; choices: unknown }>(
    "select name, choices from products where jsonb_array_length(choices) > 0 order by name",
  );
  const sizes = await db.query<{ n: number; big: number; total: number; max: number }>(
    `select count(*)::int as n, count(*) filter (where octet_length(data) > 500 * 1024)::int as big,
            coalesce(sum(octet_length(data)), 0)::float8 as total, coalesce(max(octet_length(data)), 0)::int as max from images`,
  );
  const admins = await db.query<{ n: number }>("select count(*)::int as n from admin_users");
  return Response.json(
    { done, catalogRev: settings?.catalog_rev, currentRev: CATALOG_UPDATE_REV, banner: Boolean(settings?.banner_url), withChoices, images: sizes[0], admins: admins[0].n },
    { headers: { "cache-control": "no-store" } },
  );
}
