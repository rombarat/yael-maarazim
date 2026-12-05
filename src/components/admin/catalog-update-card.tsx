"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

/** Shown on the dashboard while a catalog update is waiting. One click applies it to the live store. */
export function CatalogUpdateCard({ items }: { items: string[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  const apply = async () => {
    setBusy(true);
    const res = await fetch("/api/admin/catalog-update", { method: "POST" }).catch(() => null);
    setBusy(false);
    if (!res?.ok) {
      toast.error(res?.status === 401 ? "פג תוקף ההתחברות. התחברו מחדש." : "העדכון לא הצליח. נסו שוב בעוד דקה.");
      return;
    }
    toast.success("האתר עודכן! השינויים כבר מופיעים בחנות");
    router.refresh();
  };

  return (
    <div className="mb-6 rounded-[var(--radius-panel)] border-2 border-brand bg-rose-soft p-5 md:p-6">
      <div className="flex items-start gap-3">
        <Sparkles className="mt-1 size-6 shrink-0 text-brand" strokeWidth={1.75} aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <h2 className="text-[19px] font-bold">יש עדכון חדש לאתר</h2>
          <ul className="mt-2 list-disc space-y-0.5 ps-5 text-[15px]">
            {items.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
          <Button type="button" size="lg" className="mt-4 w-full md:w-auto md:px-10" loading={busy} onClick={apply}>
            עדכון האתר עכשיו
          </Button>
        </div>
      </div>
    </div>
  );
}
