import { PageHeader } from "@/components/admin/page-parts";
import { BannerForm } from "@/components/admin/banner-form";
import { ShareImageForm } from "@/components/admin/share-image-form";
import { BusinessSettingsForm } from "@/components/admin/business-settings-form";
import { PasswordForm } from "@/components/admin/password-form";
import { getSettings } from "@/lib/catalog";

export default async function SettingsPage() {
  const settings = await getSettings();
  return (
    <>
      <PageHeader title="הגדרות" description="הפרטים שמופיעים בחנות ובאישור ההזמנה." />
      <div className="grid gap-6 xl:grid-cols-[1fr_360px] xl:items-start">
        <div className="space-y-6">
          <BannerForm bannerUrl={settings.banner_url} />
          <ShareImageForm imageUrl={settings.share_image_url} />
          <BusinessSettingsForm settings={settings} />
        </div>
        <PasswordForm />
      </div>
    </>
  );
}
