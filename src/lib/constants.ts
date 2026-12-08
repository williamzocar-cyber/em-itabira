/** Brand name. Not translated, so it lives in code rather than in messages/*.json. */
export const APP_NAME = "Em Itabira";

/** localStorage key that remembers the language the user picked by hand. */
export const LOCALE_STORAGE_KEY = "em-itabira.locale";

/**
 * Public address of the site, without trailing slash. Kept in one env variable so
 * moving to another domain is a one-line change.
 */
export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL || "https://em-itabira.vercel.app"
).replace(/\/+$/, "");

/**
 * Contact address shown on the About and Privacy pages.
 * TODO: definir o e-mail de contato do projeto (o usuário ainda não informou).
 */
export const CONTACT_EMAIL =
  process.env.NEXT_PUBLIC_CONTACT_EMAIL || "TODO: definir e-mail de contato";

/** Data controller named in the privacy policy: the project owner for now. */
export const DATA_CONTROLLER = "Gentil";

/** AGPL-3.0: users of the hosted app must be able to get the source code. */
export const SOURCE_URL = "https://github.com/williamzocar-cyber/em-itabira";
