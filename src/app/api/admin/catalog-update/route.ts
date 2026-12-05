import { NextResponse } from "next/server";
import { UnauthorizedError, requireAdmin } from "@/server/auth";
import { getDb } from "@/server/db";
import { applyPendingCatalogUpdate } from "@/server/seed";

/** The dashboard's "update the site" button (see src/config/catalog-update.ts). Safe to click twice. */
export const maxDuration = 60;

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
