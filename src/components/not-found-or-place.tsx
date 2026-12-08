"use client";

import { NextIntlClientProvider } from "next-intl";
import { useEffect } from "react";
import { QueryProvider } from "@/components/providers";
import { EditPlaceScreen } from "@/components/places/edit-place-screen";
import { PlaceDetailView } from "@/components/places/place-detail-view";
import { usePlaceFromLocation } from "@/components/places/place-from-location";
import { routing, type Locale } from "@/i18n/routing";
import { AuthProvider } from "@/lib/auth/auth-provider";
import en from "../../messages/en.json";
import fr from "../../messages/fr.json";
import ptBR from "../../messages/pt-BR.json";
import tr from "../../messages/tr.json";

const messages = { "pt-BR": ptBR, fr, tr, en } as const;

function NotFoundMessage() {
  return (
    // Hidden by globals.css while a place URL is loading (see app/not-found.tsx).
    <main className="not-found-message flex flex-1 flex-col items-center justify-center gap-6 p-6">
      {routing.locales.map((locale) => (
        <section key={locale} lang={locale} className="text-center">
          <h1 className="text-2xl font-semibold">
            {messages[locale].NotFound.title}
          </h1>
          <a
            className="inline-flex min-h-11 items-center text-primary underline underline-offset-4"
            href={`/${locale}`}
          >
            {messages[locale].NotFound.back}
          </a>
        </section>
      ))}
    </main>
  );
}

/** Shows a place page if the URL looks like one, otherwise a 3-language 404. */
export function NotFoundOrPlace() {
  const match = usePlaceFromLocation();
  const locale = match?.locale as Locale | undefined;

  useEffect(() => {
    if (locale) document.documentElement.lang = locale;
  }, [locale]);

  if (!match || !locale) return <NotFoundMessage />;

  return (
    <NextIntlClientProvider
      locale={locale}
      messages={messages[locale]}
      timeZone="America/Sao_Paulo"
    >
      <QueryProvider>
        <AuthProvider>
          {match.view === "edit" ? (
            <EditPlaceScreen id={match.id} />
          ) : (
            <PlaceDetailView id={match.id} />
          )}
        </AuthProvider>
      </QueryProvider>
    </NextIntlClientProvider>
  );
}
