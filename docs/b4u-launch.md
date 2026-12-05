# Launch b4u.chat

Use a new private GitHub repository, a new Hostinger Node.js web app, a fresh Supabase project, and Resend for account emails. Start with an empty workspace. The application uses direct Meta billing for WhatsApp messages.

## Supabase setup

1. In your own [Supabase dashboard](https://supabase.com/dashboard), create a project named **b4u-chat** in the organization that should own production. Save the generated database password in your password manager. Keep the Data API enabled and leave automatic table exposure off. The repository includes the grants the app needs. [Supabase Data API changes](https://supabase.com/changelog/45329-breaking-change-tables-not-exposed-to-data-and-graphql-api-automatically)
2. Share only the new project reference or dashboard link with Codex. Use the repository's migration chain for a fresh schema. The account that runs this must have access to the new project. Verify the project reference before confirming the push.

   ```sh
   supabase login
   supabase link --project-ref YOUR_NEW_PROJECT_REF
   supabase db push --linked --dry-run
   supabase db push --linked
   ```

   Run from the root of this repository. Enter the database password only if prompted by the CLI. The migrations set up the tables, policies, RPCs, and Storage buckets. They do not require importing the old database. Run `supabase/ci/verify-schema.sql` in the new project's SQL Editor after migration. [Supabase migration guide](https://supabase.com/docs/guides/local-development/database-migrations)
3. In **Authentication → URL Configuration**, set **Site URL** to `https://b4u.chat`. Add `https://b4u.chat/auth/callback` and `https://b4u.chat/auth/callback?next=**` as redirect URLs. The path handles Facebook sign-in, confirmation, reset and workspace invitation flows. Keep the Email provider and confirmation enabled. If Facebook sign-in is needed, enable Facebook in Supabase using the new Meta app and copy the Supabase callback URL shown in the provider settings into that app. [Supabase redirect settings](https://supabase.com/docs/guides/auth/redirect-urls)
4. Supabase's **Connect** or **API Keys** settings provide the project URL and publishable key. Set them in Hostinger as `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`. The latter accepts the modern publishable key despite its historical variable name. Set the new project's server-side secret key as `SUPABASE_SERVICE_ROLE_KEY` in Hostinger only. Keep it out of Git and public environment variables.
5. After HTTPS and SMTP are working, sign up from b4u.chat with the owner's real email and complete confirmation. The account bootstrap creates a new workspace through the existing Auth trigger. Verify signing in, signing out, resetting a password, and accepting an invitation. Verify that a user in a second workspace cannot see the first workspace's contacts or messages.

## Resend account emails

1. In [Resend](https://resend.com/domains), add the sending domain `mail.b4u.chat`. Add the exact DNS records Resend gives you and wait for verification. Keep existing MX and verification records. Provision or confirm a monitored `support@b4u.chat` inbox or forwarding address before publishing the legal pages.
2. Create a sending key for the verified Resend domain. In Supabase **Authentication → SMTP Settings**, enable custom SMTP and enter sender name **b4u.chat**, sender address `accounts@mail.b4u.chat`, host `smtp.resend.com`, port `465`, username `resend`, and the Resend sending key in the password field. Disable email link tracking for these messages. The Resend key stays in Supabase for Auth delivery. [Resend SMTP](https://resend.com/changelog/smtp-service) · [Supabase SMTP](https://supabase.com/docs/guides/auth/auth-smtp)

## GitHub and Hostinger

1. Sign in to the GitHub account that should own the code. Create an empty private repository named `b4u-chat` under that account or its organization. Push this clean repository to its `main` branch and check that the build and migration workflows pass.
2. In Hostinger, create a **Node.js web app** using the **Next.js** preset and **Node.js 22**. Connect the new private GitHub repository and select `main`. Set the Supabase variables from step 4 and `NEXT_PUBLIC_SITE_URL=https://b4u.chat` in the build settings. Generate a fresh `ENCRYPTION_KEY` with `openssl rand -hex 32` and store it in the deployment's secret settings.
3. Deploy on the Hostinger preview URL, then attach `b4u.chat` and verify HTTPS. Set the canonical site URL to whichever domain is under test and rebuild after changing any `NEXT_PUBLIC_*` value. Preserve mail DNS records through the domain cutover. [Hostinger Node.js deployments](https://www.hostinger.com/support/how-to-deploy-a-nodejs-website-in-hostinger/)
4. Configure the scheduler after the deployment is verified. The endpoints `/api/cron/broadcasts`, `/api/cron/templates-sync`, `/api/automations/cron` and `/api/flows/cron` require an `x-cron-secret` header matching `AUTOMATION_CRON_SECRET` in the app. Store the value in the scheduler's secret settings.

## Meta and first live verification

Connect only the new brand's approved Meta account and WhatsApp number. Add `META_APP_SECRET` and a new `WHATSAPP_VERIFY_TOKEN` in Hostinger. Use `https://b4u.chat/api/whatsapp/webhook` for the Meta callback and subscribe to messages. For Embedded Signup, also provide the new app IDs and configuration ID shown in the environment example. Use manual connection if Embedded Signup has not been approved.

Verify one real inbound and one authorized outbound test, including delivery status. Keep `WHATSAPP_INBOUND_AUTOMATIONS_ENABLED=false` until then. After testing, the deployment can set it to `true` to process configured active flows, automations and agent auto-replies.

The initial launch covers account email through Resend. Store-triggered checkout recovery, booking reminders, and marketing email steps still require provider integration and verification.
