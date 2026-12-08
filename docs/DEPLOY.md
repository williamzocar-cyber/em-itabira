# Going live (production setup)

> **NOTA — Em Itabira (2026-12-08):** este documento ainda descreve o deploy na Cloudflare Pages do projeto original Sabil. O alvo do Em Itabira é a **Vercel** (plano gratuito) e o fuso do build noturno é São Paulo, não Paris. A adaptação completa deste documento está pendente; o essencial (Vercel + Supabase + build noturno) está no plano do projeto.

This guide puts Sabil online at **https://sabil.miraczor.dev** for 0 €.
You do it once. It takes about an hour. Every service below has a free plan.

| Service          | What it does for Sabil                                   |
| ---------------- | -------------------------------------------------------- |
| Supabase         | Database, sign-in, photos (Frankfurt, EU)                |
| Brevo            | Sends the sign-in emails                                 |
| Cloudflare Pages | Hosts the website, HTTPS, security headers               |
| GitHub Actions   | Runs the tests on every push, triggers the nightly build |

You need: the GitHub repository (`Mrczor/sabil`), access to the DNS of
`miraczor.dev`, and the project on your computer with `pnpm install` done.

> Never paste the **service_role** / **secret** key anywhere in this guide except
> where it says so. It must never end up in the website.

---

## 1. Supabase production project

### 1.1 Create the project

1. Go to https://supabase.com/dashboard → **New project**.
2. Name: `sabil`. Database password: click **Generate**, then save it in your
   password manager (you need it in step 1.2).
3. Region: **Central EU (Frankfurt)** — required (SPEC 2, GDPR).
4. Plan: **Free**. Click **Create new project** and wait ~2 minutes.

### 1.2 Send the database schema

In a terminal, in the project folder:

```powershell
pnpm exec supabase login
```

```powershell
pnpm exec supabase link --project-ref YOUR-PROJECT-REF
```

The project ref is the part of the dashboard URL after `/project/`
(e.g. `abcdefghijklmnop`). It asks for the database password from step 1.1.

```powershell
pnpm exec supabase db push
```

This applies every file of `supabase/migrations/` (tables, RLS, functions, daily
jobs). The demo places of `supabase/seed.sql` are **not** sent: production starts
empty. Run the same command again after every phase that adds a migration.

### 1.3 Deploy the photo Edge Function

```powershell
pnpm exec supabase functions deploy photo-review
```

### 1.4 Check the daily jobs

Dashboard → **Integrations → Cron** (or **Database → Cron Jobs**). You should see
`sabil-recompute-trust-levels` and `sabil-mark-stale-places`. If the page asks to
enable the `pg_cron` extension, enable it and run `pnpm exec supabase db push` again.

### 1.5 Sign-in settings

Dashboard → **Authentication**:

1. **URL Configuration**
   - Site URL: `https://sabil.miraczor.dev`
   - Redirect URLs: add `https://sabil.miraczor.dev/**`
2. **Sign In / Providers → Email**: Email enabled, "Confirm email" on.
3. **Emails → Templates**: for **Magic Link** and **Confirm signup**:
   - Subject: `Sabil — connexion · giriş · sign in`
   - Body: open `supabase/templates/magic_link.html`, copy everything, paste it.
4. **Rate limits**: "Emails sent per hour": 30 is enough for the pilot.

### 1.6 Copy the public keys

Dashboard → **Project Settings → API Keys** (and **Data API** for the URL). Note:

- **Project URL**, e.g. `https://abcdefghijklmnop.supabase.co`
- **Publishable key** (starts with `sb_publishable_`)

These two are public (they are protected by RLS). You paste them in Cloudflare in step 3.

### 1.7 Make yourself admin

1. After step 3, open the live site and sign in once with your email.
2. Supabase dashboard → **SQL Editor** → run (with your email):

   ```sql
   update public.profiles set role = 'admin'
   where id = (select id from auth.users where email = 'your-email@example.com');
   ```

3. Reload the site. The side menu now shows **Administration**: there you make
   moderators (they must have signed in once). See `docs/MODERATION.md`.

---

## 2. Brevo (sign-in emails)

Supabase's built-in email sends only a few emails per hour and only to team
members: real users need SMTP.

1. Create a free account at https://www.brevo.com (300 emails/day).
2. **Senders, Domains & Dedicated IPs → Domains → Add a domain**: `miraczor.dev`.
   Brevo shows DNS records (TXT for "brevo-code", DKIM, DMARC). Add them where
   your domain's DNS lives (Cloudflare if `miraczor.dev` is there), then click
   **Verify**. This makes emails land in the inbox, not spam.
3. **Senders → Add a sender**: name `Sabil`, email `no-reply@miraczor.dev`.
4. **SMTP & API → SMTP** tab → **Generate a new SMTP key**. Note the
   **SMTP server** (`smtp-relay.brevo.com`), **port** (`587`), **login** and the key.
5. Supabase dashboard → **Authentication → Emails → SMTP Settings** → enable
   custom SMTP:
   - Sender email: `no-reply@miraczor.dev`, sender name: `Sabil`
   - Host: `smtp-relay.brevo.com`, port: `587`
   - Username: the Brevo login, password: the SMTP key
6. Test: sign in on the live site (after step 3) and check that the email arrives.

**Contact address.** The About and Privacy pages show `contact@miraczor.dev`.
Create it (or a forward to your inbox) with your domain's email provider, or
Cloudflare **Email Routing** (free) if the domain is on Cloudflare.

---

## 3. Cloudflare Pages (the website)

1. https://dash.cloudflare.com → **Workers & Pages → Create → Pages →
   Connect to Git**. Authorize GitHub and choose `Mrczor/sabil`.
2. Build settings:
   - Production branch: `main`
   - Framework preset: **None**
   - Build command: `pnpm build`
   - Build output directory: `out`
3. **Environment variables** (Production), add:

   | Name                                   | Value                                          |
   | -------------------------------------- | ---------------------------------------------- |
   | `NEXT_PUBLIC_SUPABASE_URL`             | Project URL from step 1.6                      |
   | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Publishable key from step 1.6                  |
   | `NEXT_PUBLIC_SITE_URL`                 | `https://sabil.miraczor.dev`                   |
   | `NEXT_PUBLIC_CONTACT_EMAIL`            | `contact@miraczor.dev`                         |
   | `NEXT_PUBLIC_MAP_STYLE_URL`            | `https://tiles.openfreemap.org/styles/liberty` |
   | `NEXT_PUBLIC_AUTH_GOOGLE_ENABLED`      | `false` (until step 5)                         |

   Node.js and pnpm versions come from `.nvmrc` and `package.json`
   (`packageManager`): nothing to set.

4. **Save and Deploy**. The first build takes a few minutes. You get an address
   like `sabil-xyz.pages.dev`: open it to check.
5. **Custom domains → Set up a custom domain** → `sabil.miraczor.dev`. If the domain
   is on Cloudflare, the DNS record is added for you; otherwise add the `CNAME`
   it shows at your DNS provider. HTTPS is automatic.

Security headers (CSP, HSTS…) are in `out/_headers`, written by the build
(`scripts/gen-headers.mjs`). Nothing to configure in Cloudflare.

---

## 4. Nightly build (GitHub Actions)

New places appear on the map immediately. The nightly build adds their pages to
the sitemap and to search engines (SPEC 2.1).

1. Cloudflare → your Pages project → **Settings → Builds → Deploy hooks → Add
   deploy hook**: name `nightly`, branch `main`. Copy the URL.
2. GitHub → repository → **Settings → Secrets and variables → Actions → New
   repository secret**: name `CLOUDFLARE_DEPLOY_HOOK`, value: the URL.
3. GitHub → **Actions → Nightly build → Run workflow** to test it. A new
   deployment appears in Cloudflare within a minute.

It then runs every night at 03:00 (Paris time).

---

## 5. Google sign-in (optional)

Follow `docs/AUTH.md`, with these production values:

- Google Cloud → OAuth client → Authorized redirect URI:
  `https://YOUR-PROJECT-REF.supabase.co/auth/v1/callback`
- OAuth consent screen: add `sabil.miraczor.dev` and the privacy page
  `https://sabil.miraczor.dev/fr/privacy`, then **Publish app**.
- Supabase dashboard → **Authentication → Sign In / Providers → Google**: enable,
  paste the Client ID and secret.
- Cloudflare → environment variable `NEXT_PUBLIC_AUTH_GOOGLE_ENABLED=true` →
  **Deployments → Retry deployment**.

---

## 6. Final checks

- [ ] `https://sabil.miraczor.dev` opens the map in your language.
- [ ] Sign in by email works (the email comes from `no-reply@miraczor.dev`).
- [ ] Add a place: it shows on the map, and its link opens even before the next
      night (the `404.html` fallback, SPEC 2.1).
- [ ] `https://sabil.miraczor.dev/sitemap.xml` and `/robots.txt` open.
- [ ] Chrome → DevTools → **Lighthouse** → Mobile: Performance ≥ 85,
      Accessibility ≥ 95 (SPEC 13).
- [ ] https://securityheaders.com shows the CSP and HSTS headers.
- [ ] Optional: add the site to Google Search Console and submit the sitemap.
- [ ] The privacy policy still matches what the app does (SPEC 12).

## Moving to another domain later (sabil.app)

Change `NEXT_PUBLIC_SITE_URL` in Cloudflare, add the new custom domain, update
Supabase **Site URL / Redirect URLs** and the Google redirect, then redeploy.
