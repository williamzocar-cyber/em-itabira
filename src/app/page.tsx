import { RootRedirect } from "@/components/root-redirect";
import { routing } from "@/i18n/routing";
import { inter } from "@/lib/fonts";
import en from "../../messages/en.json";
import fr from "../../messages/fr.json";
import ptBR from "../../messages/pt-BR.json";
import tr from "../../messages/tr.json";

const messages = { "pt-BR": ptBR, fr, tr, en } as const;

// Fallback links stay visible if JavaScript is off; otherwise RootRedirect moves on at once.
export default function RootPage() {
  return (
    <html
      lang={routing.defaultLocale}
      className={`${inter.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col items-center justify-center gap-4 p-6">
        <RootRedirect />
        <ul className="flex flex-col gap-3 text-center">
          {routing.locales.map((locale) => (
            <li key={locale} lang={locale}>
              <a
                className="inline-flex min-h-11 items-center underline underline-offset-4"
                href={`/${locale}`}
              >
                {messages[locale].LocaleSwitcher.names[locale]}
                {" · "}
                {messages[locale].RootRedirect.choose}
              </a>
            </li>
          ))}
        </ul>
      </body>
    </html>
  );
}
