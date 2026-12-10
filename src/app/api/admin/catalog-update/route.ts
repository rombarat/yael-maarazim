import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { UnauthorizedError, requireAdmin } from "@/server/auth";
import { getDb } from "@/server/db";
import { applyPendingCatalogUpdate } from "@/server/seed";

/**
 * POST: the dashboard's "update the site" button (see src/config/catalog-update.ts). Safe to click twice.
 * GET ?token=<CATALOG_TOKEN>: the same for the developer without logging in (404 unless CATALOG_TOKEN is set;
 * delete it afterwards). `&run=1` applies the update (`&force=1` repeats it), otherwise it only reports.
 */
export const maxDuration = 60;

function tokenOk(given: string | null) {
  const token = process.env.CATALOG_TOKEN;
  if (!token || token.length < 24 || !given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function status() {
  const db = await getDb();
  const [admins, cats, settings] = await Promise.all([
    db.query<{ email: string }>("select email from admin_users order by created_at"),
    db.query<{ name: string; n: number }>(
      `select c.name, count(p.id)::int as n from categories c left join products p on p.category_id = c.id
        group by c.name, c.sort_order order by c.sort_order`,
    ),
    db.query<{ rev: string | null }>("select catalog_rev as rev from business_settings where id = 1"),
  ]);
  return { admins: admins.map((a) => a.email), categories: cats, catalogRev: settings[0]?.rev ?? null };
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  if (!process.env.CATALOG_TOKEN) return new Response("Not found", { status: 404 });
  if (!tokenOk(url.searchParams.get("token"))) return new Response("Unauthorized", { status: 401 });
  try {
    const result = url.searchParams.get("run") === "1"
      ? await applyPendingCatalogUpdate(await getDb(), { force: url.searchParams.get("force") === "1" })
      : null;
    return NextResponse.json({ ok: true, result, ...(await status()) });
  } catch (e) {
    console.error("catalog update failed", e);
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}

export async function POST() {
  try {
    await requireAdmin();
  } catch (e) {
    if (e instanceof UnauthorizedError) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    throw e;
  }
  try {
    return NextResponse.json({ ok: true, ...(await applyPendingCatalogUpdate(await getDb())) });
  } catch (e) {
    console.error("catalog update failed", e);
    return NextResponse.json({ error: "failed" }, { status: 500 });
  }
}
