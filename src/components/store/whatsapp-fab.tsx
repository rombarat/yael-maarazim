"use client";

import { usePathname } from "next/navigation";
import clsx from "clsx";
import { WhatsAppIcon } from "@/components/ui/social-icons";
import { whatsappMessageHref } from "@/lib/contact";
import { useT } from "@/i18n/client";

/**
 * Round WhatsApp button pinned to the bottom right of the screen, so a question is one tap away
 * while scrolling. Hidden on checkout (it would sit on the order button), and raised on phones on a
 * product page, where the add-to-cart bar takes the bottom of the screen.
 */
export function WhatsAppFab({ phone }: { phone: string }) {
  const pathname = usePathname();
  const t = useT();
  if (!phone || pathname.startsWith("/checkout")) return null;
  return (
    <a
      href={whatsappMessageHref(phone, t.whatsapp.hello)}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={t.whatsapp.fab}
      title={t.whatsapp.fab}
      className={clsx(
        "fixed right-4 z-40 flex size-14 items-center justify-center rounded-full bg-[#25D366] text-white shadow-[0_8px_24px_-6px_rgba(0,0,0,0.35)] transition-transform hover:scale-105 focus-visible:outline-offset-4 md:right-6 md:bottom-6",
        pathname.startsWith("/product/") ? "bottom-24" : "bottom-[max(1rem,env(safe-area-inset-bottom))]",
      )}
    >
      <WhatsAppIcon className="size-8 fill-white" />
    </a>
  );
}
