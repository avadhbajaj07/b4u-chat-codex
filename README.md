# b4u.chat

A WhatsApp workspace built with Next.js, Supabase and the official WhatsApp Cloud API. It includes a shared inbox, contacts, templates, campaigns, flows and integrations.

## Run locally

Use Node.js 22, then run `npm ci`. Copy [.env.local.example](.env.local.example) to `.env.local`, fill in the values for a development Supabase project, and run `npm run dev`.

For production, follow the [b4u.chat launch guide](docs/b4u-launch.md).

The application builds on [wacrm by Arnas Donauskas](https://github.com/ArnasDon/wacrm). See the [MIT license](LICENSE).
