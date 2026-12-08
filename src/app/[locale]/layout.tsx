import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import { NextIntlClientProvider, hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { QueryProvider } from "@/components/providers";
import { OfflineSync } from "@/components/pwa/offline";
import { ServiceWorkerRegister } from "@/components/pwa/sw-register";
import { AuthProvider } from "@/lib/auth/auth-provider";
import { routing } from "@/i18n/routing";
import { inter, readexPro } from "@/lib/fonts";
import { SITE_URL } from "@/lib/constants";
import { getDirection } from "@/lib/locale";

export const dynamicParams = false;

export const viewport: Viewport = { themeColor: "#0f766e" };

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({
  params,
}: LayoutProps<"/[locale]">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({
    locale: hasLocale(routing.locales, locale) ? locale : routing.defaultLocale,
    namespace: "Metadata",
  });
  return {
    // Makes relative Open Graph image URLs absolute (SPEC 8.1).
    metadataBase: new URL(SITE_URL),
    title: t("title"),
    description: t("description"),
    // One manifest per language, so the installed app opens in that language (SPEC 10).
    manifest: `/manifest-${hasLocale(routing.locales, locale) ? locale : routing.defaultLocale}.webmanifest`,
    appleWebApp: {
      capable: true,
      title: "Em Itabira",
      statusBarStyle: "default",
    },
  };
}

export default async function LocaleLayout({
  children,
  params,
}: LayoutProps<"/[locale]">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);

  return (
    <html
      lang={locale}
      dir={getDirection(locale)}
      className={`${inter.variable} ${readexPro.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">
        <NextIntlClientProvider>
          <QueryProvider>
            <AuthProvider>
              {children}
              <OfflineSync />
            </AuthProvider>
            <ServiceWorkerRegister />
          </QueryProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
