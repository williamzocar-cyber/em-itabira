# Sign-in setup

Sabil has no passwords. Members sign in with:

1. **Email**: a link and a 6-digit code are sent by email. The code works when the email is opened on another device or in another browser.
2. **Google** (optional, switched off until you follow the steps below).
3. **Apple**: planned for phase 9. It needs a paid Apple Developer account (99 $/year).

## Email in local development

Nothing is really sent. Supabase delivers every email to **Mailpit**: http://127.0.0.1:54324

The email template is in `supabase/templates/magic_link.html` (FR/TR/EN in one email).

For production, Supabase sends through Brevo SMTP. See `docs/DEPLOY.md`.

## Turning on Google sign-in (local)

You need a Google account. Everything is free.

1. Open https://console.cloud.google.com/ and create a project (for example "Sabil").
2. **APIs & Services → OAuth consent screen**:
   - User type: **External**.
   - App name: Sabil. Support email: your address.
   - Scopes: keep the defaults (`email`, `profile`, `openid`).
   - Add your own Google address under **Test users** while the app is in "Testing".
3. **APIs & Services → Credentials → Create credentials → OAuth client ID**:
   - Application type: **Web application**.
   - Authorized redirect URI: `http://127.0.0.1:54321/auth/v1/callback`
   - Copy the **Client ID** and the **Client secret**.
4. In the project, create the file `supabase/.env` (it is git-ignored) with:
   ```
   SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID=paste-the-client-id
   SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET=paste-the-client-secret
   ```
5. In `supabase/config.jsonc`, under `auth.external.google`, set `"enabled": true`.
6. In `.env.local`, set `NEXT_PUBLIC_AUTH_GOOGLE_ENABLED=true`.
7. Restart: `pnpm supabase stop`, then `pnpm supabase start`, then `pnpm dev`.

The "Continue with Google" button then appears on the sign-in page.

For production, the redirect URI becomes `https://<your-project>.supabase.co/auth/v1/callback` (see `docs/DEPLOY.md`).
