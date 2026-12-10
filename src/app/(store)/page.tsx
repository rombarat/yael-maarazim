import Image from "next/image";
import { Clock, Heart, Minus, Phone, Plus, Store, Truck } from "lucide-react";
import { OpenCategoryFromHash } from "@/components/store/open-category-from-hash";
import { ProductCard } from "@/components/store/product-card";
import { TestimonialsRail } from "@/components/store/testimonials-rail";
import { WhatsAppIcon } from "@/components/ui/social-icons";
import { getCategories, getProducts, getSettings } from "@/lib/catalog";
import { isContactOnly, whatsappMessageHref } from "@/lib/contact";
import { telHref } from "@/lib/format";
import { brand } from "@/config/brand";
import { testimonials } from "@/config/testimonials";
import type { Product } from "@/lib/types";
import { localizeProduct, localizeSettings, tr } from "@/i18n/catalog";
import { messages } from "@/i18n/messages";
import { getLang } from "@/i18n/server";

/** The whole store on one page: a short intro, then every category with all of its products. */
export default async function HomePage() {
  const [categories, products, rawSettings, lang] = await Promise.all([getCategories(), getProducts(), getSettings(), getLang()]);
  const settings = localizeSettings(rawSettings, lang);
  const t = messages[lang];

  // Within a category: the owner's order, sold-out items last (hidden in a seasonal category).
  const seasonal = new Set(categories.filter((c) => brand.seasonalCategories.includes(c.name)).map((c) => c.id));
  const byCategory = (id: string | null) =>
    products
      .filter((p) => p.category_id === id && (p.is_available || !seasonal.has(id ?? "")))
      .sort((a, b) => Number(!a.is_available) - Number(!b.is_available) || a.sort_order - b.sort_order);
  const sections: { id: string; name: string; image: string | null; products: Product[] }[] = categories
    .map((c) => {
      const items = byCategory(c.id);
      return { id: c.id, name: c.name, image: c.image_url ?? items.find((p) => p.image_url)?.image_url ?? null, products: items };
    })
    .filter((s) => s.products.length > 0);
  const uncategorized = byCategory(null);
  if (uncategorized.length > 0) sections.push({ id: "more", name: t.more, image: null, products: uncategorized });

  return (
    <>
      {/* ── Intro ── */}
      <section className="mx-auto max-w-[1200px] px-4 pb-6 pt-6 md:px-8 md:pb-10 md:pt-12">
        {!settings.accepting_orders && (
          <p role="status" className="mb-6 rounded-[var(--radius-panel)] bg-blush px-5 py-4 font-semibold text-brand-dark">
            {settings.closed_message || t.intro.closed}
            {settings.phone && (
              <>
                {" "}{t.intro.orderByPhone}{" "}
                <a href={telHref(settings.phone)} className="underline underline-offset-4" dir="ltr">
                  {settings.phone}
                </a>
              </>
            )}
          </p>
        )}
        <div className="rounded-[22px] bg-rose px-5 py-8 text-center md:px-12 md:py-12">
          <h1 className="mx-auto max-w-[24ch] font-display text-[27px] md:max-w-[30ch] font-semibold leading-[1.2] text-brand md:text-[46px] md:leading-[1.15]">
            {t.intro.title.split(", ").map((part) => (
              <span key={part} className="block">
                {part}
              </span>
            ))}
            <span className="mt-1 block text-[22px] text-brand-dark md:text-[34px]">{t.intro.subtitle}</span>
          </h1>
          <p className="mx-auto mt-3 max-w-[56ch] text-[17px] text-ink/80 md:text-[20px]">{t.intro.line}</p>
          {settings.min_lead_hours > 0 && (
            <p className="mx-auto mt-1 flex max-w-[56ch] items-center justify-center gap-2 text-[17px] text-ink/80 md:text-[20px]">
              <Clock className="size-5 shrink-0 text-forest" strokeWidth={1.75} aria-hidden="true" />
              {t.intro.leadTime(settings.min_lead_hours)}
            </p>
          )}

          <ul className="mt-6 flex flex-col items-center gap-2 text-[16px] md:mt-7 md:flex-row md:flex-wrap md:justify-center md:gap-3 md:text-[17px]">
            <li className="flex items-start gap-2 rounded-2xl bg-white/80 px-4 py-2 text-start">
              {settings.delivery_enabled ? (
                <>
                  <Truck className="mt-0.5 size-5 shrink-0 text-forest" strokeWidth={1.75} aria-hidden="true" />
                  <span>{t.intro.deliveryArea(t.serviceArea)}</span>
                </>
              ) : (
                <>
                  <Store className="mt-0.5 size-5 shrink-0 text-forest" strokeWidth={1.75} aria-hidden="true" />
                  <span>{t.intro.pickupOnly}</span>
                </>
              )}
            </li>
            {settings.phone && (
              <li>
                <a
                  href={telHref(settings.phone)}
                  className="flex items-center gap-2 rounded-2xl bg-white/80 px-4 py-2 font-semibold transition-colors hover:bg-white"
                >
                  <Phone className="size-5 shrink-0 text-forest" strokeWidth={1.75} aria-hidden="true" />
                  <span dir="ltr">{settings.phone}</span>
                </a>
              </li>
            )}
          </ul>
        </div>

        {/* The owner's banner photo (business settings), between the intro and the category bars */}
        {settings.banner_url && (
          <Image
            src={settings.banner_url}
            alt=""
            width={1600}
            height={900}
            sizes="(min-width: 1200px) 1136px, 100vw"
            priority
            className="mt-4 h-auto max-h-[280px] w-full rounded-[22px] object-cover md:mt-6 md:max-h-[420px]"
          />
        )}
      </section>

      {/* ── The catalog: one bar per category, tap to open its products ── */}
      <div className="mx-auto max-w-[1200px] space-y-3 px-4 md:space-y-4 md:px-8">
        <OpenCategoryFromHash />
        {sections.map((section) => {
          const contactSection = brand.contactCategories.includes(section.name);
          return (
            <details
              key={section.id}
              id={`cat-${section.id}`}
              className="group scroll-mt-24 overflow-hidden rounded-[var(--radius-panel)] bg-white open:ring-2 open:ring-brand"
            >
              <summary className="flex min-h-[64px] cursor-pointer list-none items-center gap-3 rounded-[var(--radius-panel)] bg-brand px-3 py-2.5 text-white transition-colors hover:bg-brand-dark group-open:rounded-b-none md:min-h-[72px] md:gap-4 md:px-4 [&::-webkit-details-marker]:hidden">
                <span className="relative size-11 shrink-0 overflow-hidden rounded-full bg-white ring-2 ring-white md:size-13">
                  {section.image && <Image src={section.image} alt="" fill sizes="56px" className="object-cover" />}
                </span>
                <span className="min-w-0 flex-1 font-display text-[20px] font-semibold leading-tight md:text-[25px]">
                  {tr(section.name, lang)}
                </span>
                <Plus className="size-6 shrink-0 group-open:hidden" strokeWidth={2.5} aria-hidden="true" />
                <Minus className="hidden size-6 shrink-0 group-open:block" strokeWidth={2.5} aria-hidden="true" />
              </summary>
              <div className="px-3 pb-6 pt-5 md:px-6 md:pb-8">
                {contactSection && <p className="mb-5 max-w-[56ch] text-[17px] text-muted">{t.contactSectionNote}</p>}
                <div className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 lg:grid-cols-4 lg:gap-x-6 lg:gap-y-10">
                  {section.products.map((p) => (
                    <ProductCard
                      key={p.id}
                      product={localizeProduct(p, lang)}
                      contactOnly={isContactOnly(p, section.name)}
                      phone={settings.phone}
                    />
                  ))}
                </div>
              </div>
            </details>
          );
        })}
      </div>

      {/* ── Good to know ── */}
      <section aria-labelledby="good-title" className="mx-auto mt-16 max-w-[1200px] scroll-mt-40 px-4 md:mt-20 md:px-8">
        <div className="rounded-[var(--radius-panel)] border-2 border-rose px-5 py-6 md:px-10 md:py-8">
          <h2 id="good-title" className="font-display text-[24px] font-semibold text-forest md:text-[28px]">
            {t.goodToKnow.title}
          </h2>
          <ul className="mt-3 grid gap-x-10 gap-y-2 text-[17px] md:grid-cols-2">
            {t.goodToKnow.items.map((item) => (
              <li key={item} className="flex items-start gap-2.5">
                <Heart className="mt-1.5 size-3.5 shrink-0 fill-brand text-brand" aria-hidden="true" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* ── About + contact ── */}
      {brand.story && (
        <section id="about" aria-labelledby="about-title" className="mx-auto mt-20 max-w-[1200px] scroll-mt-28 px-4 md:mt-28 md:px-8">
          <div className="grid items-center gap-8 overflow-hidden rounded-[var(--radius-panel)] bg-rose-soft md:grid-cols-[1.1fr_1fr] md:gap-0">
            {brand.story.image && (
              <div className="relative aspect-[7/4] bg-ink md:order-last md:aspect-auto md:h-full md:min-h-[320px]">
                <Image src={brand.story.image.src} alt={t.story.imageAlt} fill sizes="(min-width: 768px) 560px, 100vw" className="object-cover" />
              </div>
            )}
            <div className="px-5 pb-8 md:px-12 md:py-12">
              <h2 id="about-title" className="font-display text-[30px] font-semibold leading-tight text-forest md:text-[38px]">
                {t.story.title}
              </h2>
              {t.story.paragraphs.map((p, i) => (
                <p key={i} className="mt-3 max-w-[50ch] text-[18px] leading-[1.7]">
                  {p}
                </p>
              ))}
              {settings.phone && (
                <div className="mt-6 flex flex-wrap gap-3">
                  <a
                    href={whatsappMessageHref(settings.phone, t.whatsapp.hello)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-12 items-center gap-2 rounded-full bg-white px-6 text-[17px] font-semibold transition-colors hover:bg-[#25D366]/10"
                  >
                    <WhatsAppIcon className="size-6" />
                    {t.story.whatsapp}
                  </a>
                  <a
                    href={telHref(settings.phone)}
                    className="inline-flex h-12 items-center gap-2 rounded-full bg-white px-6 text-[17px] font-semibold transition-colors hover:bg-white/70"
                  >
                    <Phone className="size-5" strokeWidth={1.75} aria-hidden="true" />
                    <span dir="ltr">{settings.phone}</span>
                  </a>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* ── Testimonials (hidden until there are some) ── */}
      {testimonials[lang].length > 0 && (
        <section aria-labelledby="testimonials-title" className="mx-auto mt-20 max-w-[1200px] px-4 md:mt-24 md:px-8">
          <h2 id="testimonials-title" className="font-display text-[30px] font-semibold leading-tight text-forest md:text-[40px]">
            {t.testimonialsTitle}
            <Flourish />
          </h2>
          <div className="mt-6">
            <TestimonialsRail items={testimonials[lang]} />
          </div>
        </section>
      )}
    </>
  );
}

/** The curl-and-heart from the logo's border, drawn after each category name. */
function Flourish() {
  return (
    <svg viewBox="0 0 120 24" className="ms-3 inline-block h-6 w-[100px] align-middle text-brand md:w-[120px] ltr:-scale-x-100" aria-hidden="true" fill="none">
      <path d="M109 19c-7-4.5-9-10-4.6-12.4 2.2-1.2 4 0 4.6 1.6.6-1.6 2.4-2.8 4.6-1.6C118 9 116 14.5 109 19Z" fill="currentColor" />
      <path
        d="M98 12c-9-6-17 6-25 0s-9-8-14-4 0 9 5 6M58 12c-8 6-15-6-24 0s-16 4-21-1-9 1-11 3"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
    </svg>
  );
}
