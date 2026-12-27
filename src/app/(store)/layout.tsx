import type { Metadata } from "next";
import { SiteHeader } from "@/components/store/site-header";
import { SiteFooter } from "@/components/store/site-footer";
import { CartDrawer } from "@/components/store/cart-drawer";
import { CookieConsent } from "@/components/store/cookie-consent";
import { ProductDialog } from "@/components/store/product-dialog";
import { StoreToaster } from "@/components/store/store-toaster";
import { WhatsAppFab } from "@/components/store/whatsapp-fab";
import { CartHydrator } from "@/lib/cart-store";
import { getCategories, getProducts, getSettings } from "@/lib/catalog";
import { LangProvider } from "@/i18n/client";
import { localizeProduct, localizeSettings } from "@/i18n/catalog";
import { dirOf } from "@/i18n";
import { getLang } from "@/i18n/server";

export const dynamic = "force-dynamic";

/** Link previews (WhatsApp, Facebook…) show the share photo the owner picked in the admin settings, if she picked one. */
export async function generateMetadata(): Promise<Metadata> {
  const share = (await getSettings()).share_image_url;
  if (!share) return {};
  const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  const image = { url: `/api/share-image?v=${share.split("/").pop()}`, width: 1200, height: 630 };
  return {
    ...(host && { metadataBase: new URL(`https://${host}`) }),
    openGraph: { images: [image] },
    twitter: { card: "summary_large_image", images: [image.url] },
  };
}

export default async function StoreLayout({ children }: { children: React.ReactNode }) {
  const [settings, products, categories, lang] = await Promise.all([getSettings(), getProducts(), getCategories(), getLang()]);
  return (
    // The language and direction live on the store wrapper, so the admin stays Hebrew and right-to-left.
    <div className="store" lang={lang} dir={dirOf(lang)}>
      <LangProvider lang={lang}>
        <a
          href="#main"
          className="sr-only z-[60] rounded-full bg-brand px-4 py-2 text-white focus:not-sr-only focus:fixed focus:start-4 focus:top-4"
        >
          {lang === "en" ? "Skip to content" : "דילוג לתוכן"}
        </a>
        <CartHydrator />
        <SiteHeader />
        <main id="main">{children}</main>
        <SiteFooter settings={settings} lang={lang} />
        <CartDrawer />
        <ProductDialog
          products={products.map((p) => localizeProduct(p, lang))}
          categories={categories}
          settings={localizeSettings(settings, lang)}
        />
        <WhatsAppFab phone={settings.phone} />
        <CookieConsent />
        <StoreToaster />
      </LangProvider>
    </div>
  );
}
