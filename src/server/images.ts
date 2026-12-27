import "server-only";
import { query, queryOne } from "./db";

export const IMAGE_PREFIX = "/api/images/";
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

/** Longest side of a stored photo. Photos are served as they are (no Vercel resizing), so keep them light. */
const MAX_SIDE = 1600;

/**
 * Shrinks a photo over 500 KB to at most MAX_SIDE px as JPEG (quality 82), when that saves at least a fifth.
 * Falls back to the original bytes if sharp is unavailable or the image can't be read.
 */
export async function shrinkImage(bytes: Uint8Array, contentType: string): Promise<{ bytes: Uint8Array; contentType: string }> {
  if (bytes.length < 500 * 1024) return { bytes, contentType };
  try {
    const sharp = (await import("sharp")).default;
    const out = await sharp(bytes, { failOn: "none" })
      .rotate()
      .resize({ width: MAX_SIDE, height: MAX_SIDE, fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#ffffff" })
      .jpeg({ quality: 82, mozjpeg: true })
      .toBuffer();
    return out.length < bytes.length * 0.8 ? { bytes: new Uint8Array(out), contentType: "image/jpeg" } : { bytes, contentType };
  } catch (e) {
    console.error("shrinkImage failed, keeping the original", e);
    return { bytes, contentType };
  }
}

export async function saveImage(original: Uint8Array, originalType: string) {
  const { bytes, contentType } = await shrinkImage(original, originalType);
  const row = await queryOne<{ id: string }>(
    "insert into images (content_type, data) values ($1, decode($2, 'base64')) returning id::text",
    [contentType, Buffer.from(bytes).toString("base64")],
  );
  return `${IMAGE_PREFIX}${row!.id}`;
}

export async function loadImage(id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const row = await queryOne<{ content_type: string; b64: string }>(
    "select content_type, encode(data, 'base64') as b64 from images where id = $1",
    [id],
  );
  return row ? { contentType: row.content_type, bytes: Buffer.from(row.b64, "base64") } : null;
}

/** Removes a stored image once no product, category, the site banner or the share photo points at it. Static /public paths are ignored. */
export async function deleteImageIfUnused(url: string) {
  if (!url.startsWith(IMAGE_PREFIX)) return;
  const id = url.slice(IMAGE_PREFIX.length);
  if (!/^[0-9a-f-]{36}$/i.test(id)) return;
  await query(
    `delete from images where id = $1
       and not exists (select 1 from products where image_url = $2)
       and not exists (select 1 from categories where image_url = $2)
       and not exists (select 1 from business_settings where banner_url = $2 or share_image_url = $2)`,
    [id, url],
  );
}

/** The file id in a Google Drive share link (…/file/d/ID/view, …open?id=ID, …uc?id=ID). */
export function driveFileId(link: string) {
  const s = link.trim();
  const m = s.match(/\/(?:file\/)?d\/([\w-]{20,})/) ?? s.match(/[?&]id=([\w-]{20,})/);
  if (m) return m[1];
  return /^[\w-]{25,}$/.test(s) ? s : null;
}

const GOOGLE_HOST = /(^|\.)(google\.com|googleusercontent\.com)$/;

/**
 * Copies a photo from a Google Drive share link into the database, at most 1600px wide.
 * Works only when the file is shared as "anyone with the link"; otherwise Google answers with a
 * sign-in page and this returns "PRIVATE".
 */
export async function importDriveImage(link: string): Promise<{ url: string } | { error: "BAD_LINK" | "PRIVATE" | "NOT_IMAGE" | "TOO_LARGE" }> {
  const id = driveFileId(link);
  if (!id) return { error: "BAD_LINK" };
  for (const src of [`https://drive.google.com/thumbnail?id=${id}&sz=w1600`, `https://drive.google.com/uc?export=download&id=${id}`]) {
    const res = await fetch(src, { redirect: "follow", cache: "no-store", signal: AbortSignal.timeout(15000) }).catch(() => null);
    if (!res?.ok || !GOOGLE_HOST.test(new URL(res.url).hostname)) continue;
    const type = (res.headers.get("content-type") ?? "").split(";")[0].trim();
    if (!IMAGE_TYPES.includes(type)) continue;
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.length > MAX_IMAGE_BYTES) return { error: "TOO_LARGE" };
    return { url: await saveImage(bytes, type) };
  }
  return { error: "PRIVATE" };
}
