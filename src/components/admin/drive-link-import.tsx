"use client";

import { useState } from "react";
import { importImageFromLink } from "@/app/admin/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";

/**
 * "Paste a Google Drive link" under a photo picker. The server copies the photo into the store, so it
 * keeps working even if the file is later moved or deleted in Drive.
 */
export function DriveLinkImport({ onImported, disabled }: { onImported: (url: string) => void; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        disabled={disabled}
        className="mt-2 block text-[14px] font-semibold text-brand-dark underline-offset-2 hover:underline disabled:opacity-50"
      >
        או הדבקת קישור לתמונה מגוגל דרייב
      </button>
    );
  }

  const submit = async () => {
    if (!link.trim()) return;
    setBusy(true);
    setError(null);
    const res = await importImageFromLink(link.trim());
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    onImported(res.data);
    setLink("");
    setOpen(false);
  };

  return (
    <div className="mt-3 space-y-2">
      <label htmlFor="drive-link" className="block text-[14px] font-semibold">
        קישור לתמונה בגוגל דרייב
      </label>
      <Input
        id="drive-link"
        dir="ltr"
        value={link}
        onChange={(e) => setLink(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            void submit();
          }
        }}
        placeholder="https://drive.google.com/file/d/..."
        invalid={!!error}
        autoFocus
      />
      <p className="text-[13px] text-muted">בדרייב: שלוש נקודות ליד התמונה ← שיתוף ← ״כל מי שיש לו את הקישור״ ← העתקת קישור.</p>
      {error && (
        <p className="text-[14px] text-alert" role="alert">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="button" size="sm" loading={busy} onClick={submit}>
          הוספת התמונה
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)} disabled={busy}>
          ביטול
        </Button>
      </div>
    </div>
  );
}
