"use client";

import { useRef, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { ImagePlus } from "lucide-react";
import { toast } from "sonner";
import { Panel } from "./page-parts";
import { DriveLinkImport } from "./drive-link-import";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { saveShareImage } from "@/app/admin/actions";
import { uploadProductImage } from "@/lib/product-images";

/** The photo shown when a link to the site is shared (WhatsApp, Facebook…). Saved as soon as it is picked or removed. */
export function ShareImageForm({ imageUrl }: { imageUrl: string | null }) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [url, setUrl] = useState(imageUrl);
  const [busy, setBusy] = useState(false);

  const apply = async (next: string | null) => {
    setBusy(true);
    const res = await saveShareImage(next);
    setBusy(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    setUrl(next);
    toast.success(next ? "התמונה תופיע מעכשיו כששולחים קישור לאתר" : "תמונת השיתוף הוסרה");
    router.refresh();
  };

  const onPick = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    try {
      await apply(await uploadProductImage(file));
    } catch {
      setBusy(false);
      toast.error("התמונה לא הועלתה. נסו תמונה אחרת או בדקו את החיבור.");
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  return (
    <Panel className="space-y-4 p-5 md:p-6">
      <div>
        <h2 className="text-[18px] font-bold">תמונה לשיתוף קישור</h2>
        <p className="text-[14px] text-muted">התמונה שמופיעה כששולחים קישור לאתר בוואטסאפ, בפייסבוק ובמקומות דומים. הכי יפה תמונה לרוחב; היא נחתכת למלבן רחב, כמו בתצוגה כאן. בקישורים שכבר נשלחו התמונה יכולה להתעדכן רק אחרי כמה שעות.</p>
      </div>
      <button
        type="button"
        onClick={() => fileRef.current?.click()}
        disabled={busy}
        aria-label={url ? "החלפת תמונת השיתוף" : "העלאת תמונת שיתוף"}
        className="relative flex aspect-[1200/630] w-full max-w-[480px] items-center justify-center overflow-hidden rounded-[var(--radius-photo)] border-2 border-dashed border-line bg-surface/50 hover:border-brand/40"
      >
        {url ? (
          <Image src={url} alt="" fill sizes="720px" className="object-cover" />
        ) : (
          <span className="flex flex-col items-center gap-2 px-6 py-6 text-center text-muted">
            <ImagePlus className="size-8 text-brand" strokeWidth={1.5} />
            <span className="font-semibold text-ink">הוספת תמונה</span>
          </span>
        )}
        {busy && (
          <span className="absolute inset-0 flex items-center justify-center gap-2 bg-white/80 font-semibold">
            <Spinner className="size-5" /> שומר…
          </span>
        )}
      </button>
      <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => onPick(e.target.files?.[0])} />
      <div className="flex flex-wrap items-center gap-3">
        {url && (
          <>
            <Button type="button" size="sm" variant="secondary" onClick={() => fileRef.current?.click()} disabled={busy}>
              החלפת תמונה
            </Button>
            <Button type="button" size="sm" variant="danger" onClick={() => apply(null)} disabled={busy}>
              הסרה
            </Button>
          </>
        )}
      </div>
      <DriveLinkImport disabled={busy} onImported={(u) => void apply(u)} />
    </Panel>
  );
}
