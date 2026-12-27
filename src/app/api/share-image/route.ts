import { getSettings } from "@/lib/catalog";
import { IMAGE_PREFIX, loadImage } from "@/server/images";

/**
 * The photo the owner picked in the admin for link previews (WhatsApp, Facebook…), cut to 1200×630, the size those
 * apps show. The page links it with ?v=<image id>, so a new photo gets a new address and apps fetch it again.
 */
export async function GET() {
  const url = (await getSettings()).share_image_url;
  const image = url?.startsWith(IMAGE_PREFIX) ? await loadImage(url.slice(IMAGE_PREFIX.length)) : null;
  if (!image) return new Response("Not found", { status: 404 });
  let bytes = new Uint8Array(image.bytes);
  let contentType = image.contentType;
  try {
    const sharp = (await import("sharp")).default;
    bytes = new Uint8Array(
      await sharp(image.bytes, { failOn: "none" })
        .rotate()
        .resize({ width: 1200, height: 630, fit: "cover", position: "attention" })
        .flatten({ background: "#ffffff" })
        .jpeg({ quality: 80, mozjpeg: true })
        .toBuffer(),
    );
    contentType = "image/jpeg";
  } catch (e) {
    console.error("share image resize failed, serving the original", e);
  }
  return new Response(new Uint8Array(bytes), { headers: { "Content-Type": contentType, "Cache-Control": "public, max-age=3600, s-maxage=3600" } });
}
