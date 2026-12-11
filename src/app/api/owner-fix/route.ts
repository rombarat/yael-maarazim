import { readFile } from "node:fs/promises";
import path from "node:path";
import { timingSafeEqual } from "node:crypto";
import { getDb } from "@/server/db";
import { hashPassword } from "@/server/passwords";
import { applyPendingCatalogUpdate } from "@/server/seed";

/**
 * GET ?token=<CATALOG_TOKEN>: a small Hebrew page for the site owner, no login needed, that shows how many
 * products each category has and the admin emails, with two forms (posted back here with the token; outside /api/admin so the login middleware lets it through):
 *  - update the menu from the printed catalog (safe to repeat)
 *  - set an admin's password, creating that admin if missing (for a lost login)
 * 404 unless CATALOG_TOKEN (24+ chars) is set. Delete the variable once done.
 */
export const maxDuration = 60;

function tokenOk(given: string | null | undefined) {
  const token = process.env.CATALOG_TOKEN;
  if (!token || token.length < 24 || !given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function status() {
  const db = await getDb();
  await db.exec(await readFile(path.join(process.cwd(), "db", "schema.sql"), "utf8")); // idempotent; a fresh database has no tables
  const [admins, cats, missing] = await Promise.all([
    db.query<{ email: string }>("select email from admin_users order by created_at"),
    db.query<{ name: string; n: number }>(
      `select c.name, count(p.id)::int as n from categories c left join products p on p.category_id = c.id
        group by c.name, c.sort_order order by c.sort_order`,
    ),
    db.query<{ name: string }>("select name from products where image_url is null or image_url = '' order by name"),
  ]);
  return { admins: admins.map((a) => a.email), categories: cats, noImage: missing.map((m) => m.name) };
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

async function page(token: string, message = "") {
  const s = await status();
  const html = `<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>תיקון האתר</title>
<style>body{font-family:system-ui,sans-serif;max-width:560px;margin:24px auto;padding:0 16px;line-height:1.6;color:#222}
h1{font-size:22px}h2{font-size:17px;margin-top:28px}table{border-collapse:collapse;width:100%}
td{border-bottom:1px solid #eee;padding:4px 0}td:last-child{text-align:left}
.msg{background:#e8f6ec;border:1px solid #9bd3ab;padding:10px 12px;border-radius:8px;white-space:pre-line}
input{font:inherit;padding:8px;width:100%;box-sizing:border-box;margin:4px 0 10px;border:1px solid #bbb;border-radius:6px}
button{font:inherit;padding:10px 18px;border:0;border-radius:8px;background:#b5487a;color:#fff;cursor:pointer}
small{color:#666}</style></head><body>
<h1>תיקון האתר</h1>
${message ? `<p class="msg">${esc(message)}</p>` : ""}
<h2>מוצרים בכל קטגוריה</h2>
<table>${s.categories.map((c) => `<tr><td>${esc(c.name)}</td><td>${c.n}</td></tr>`).join("")}</table>
${s.noImage.length ? `<p><small>בלי תמונה: ${s.noImage.map(esc).join(", ")}</small></p>` : ""}
<h2>1. עדכון התפריט לפי הקטלוג</h2>
<p>מוסיף את כל עיצובי הפירות, הסדנאות, המחירים, השמות והתמונות. אפשר ללחוץ שוב בלי נזק.</p>
<form method="post"><input type="hidden" name="token" value="${esc(token)}"><input type="hidden" name="action" value="catalog">
<button>עדכן את התפריט</button></form>
<h2>2. סיסמת כניסה לניהול</h2>
<p>משתמשי ניהול קיימים: ${s.admins.length ? s.admins.map(esc).join(", ") : "אין"}</p>
<form method="post"><input type="hidden" name="token" value="${esc(token)}"><input type="hidden" name="action" value="password">
<label>אימייל<input name="email" type="email" required value="${esc(s.admins[0] ?? "")}"></label>
<label>סיסמה חדשה (8 תווים לפחות)<input name="password" type="text" minlength="8" required autocomplete="off"></label>
<button>קבע סיסמה</button></form>
<p><small>בסיום מחקו את המשתנה CATALOG_TOKEN ב-Vercel, והדף הזה ייסגר.</small></p>
</body></html>`;
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
}

export async function GET(request: Request) {
  if (!process.env.CATALOG_TOKEN) return new Response("Not found", { status: 404 });
  const token = new URL(request.url).searchParams.get("token");
  if (!tokenOk(token)) return new Response("Unauthorized", { status: 401 });
  return page(token!);
}

async function ownerForm(form: FormData) {
  const token = String(form.get("token") ?? "");
  if (!process.env.CATALOG_TOKEN) return new Response("Not found", { status: 404 });
  if (!tokenOk(token)) return new Response("Unauthorized", { status: 401 });
  const db = await getDb();
  try {
    if (form.get("action") === "catalog") {
      const r = await applyPendingCatalogUpdate(db, { force: true });
      return page(token, r.alreadyApplied ? "התפריט כבר מעודכן." : "התפריט עודכן ✓");
    }
    if (form.get("action") === "password") {
      const email = String(form.get("email") ?? "").trim().toLowerCase();
      const password = String(form.get("password") ?? "");
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 8) {
        return page(token, "צריך אימייל תקין וסיסמה של 8 תווים לפחות.");
      }
      const hash = await hashPassword(password);
      const updated = await db.query("update admin_users set password_hash = $1 where lower(email) = $2 returning id", [hash, email]);
      if (updated.length === 0) await db.query("insert into admin_users (email, password_hash) values ($1, $2)", [email, hash]);
      return page(token, `הסיסמה נקבעה ✓\nכניסה לניהול: /admin עם ${email}`);
    }
    return page(token);
  } catch (e) {
    console.error("owner fix failed", e);
    return page(token, `משהו נכשל: ${e instanceof Error ? e.message : String(e)}`);
  }
}

export async function POST(request: Request) {
  const form = await request.formData().catch(() => null);
  if (!form) return new Response("Bad request", { status: 400 });
  return ownerForm(form);
}
