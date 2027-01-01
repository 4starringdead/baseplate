# Self-hosting

## With Docker

Make your settings file, and write the address of your dashboard in `PUBLIC_URL`:

```bash
cp .env.example .env
```

Then start it. The last command shows your setup code:

```bash
docker compose up -d
docker compose logs
```

Open the address and type the setup code and your Roblox username. The first person in becomes the owner.

## Without Docker

`npm install && npm run build && npm start`. Export the variables of `.env.example` in your shell or service.

## Put it on the internet

Put a proxy with HTTPS in front (Caddy, Nginx, Cloudflare Tunnel) before inviting anyone, then set `PUBLIC_URL` to the https address and `TRUST_PROXY=1`. Live updates use a long-lived request to `/api/w/…/events`: the proxy must not buffer it (in Nginx, `proxy_buffering off`).

## Your data

Each company brings its own database: **Supabase** or **MongoDB Atlas**, both with a free plan. Its owner pastes the connection string in the wizard, or later in Settings > Database, and nothing can be changed until there is one. The demo can skip it.

- The dashboard works on a local file, which keeps it fast, and every change is sent to the company's database about a second later. If it doesn't answer, changes wait and are sent when it does.
- The connection string is encrypted (AES-256-GCM) with `data/secret.key` and never leaves the server.
- In Supabase everything goes in a schema called `baseplate`, which its public API doesn't show. In MongoDB, in collections that start with `baseplate_`.
- Lost the server? Install it again and choose "I already have a company saved in a database".
- Changes made by hand in the database are not read back. Don't connect the same company to two servers at once.
- Other Postgres or MongoDB servers need `DATABASE_HOSTS=any`.

## Backups

The local copy of everything is in the `data` folder (the `baseplate` volume in Docker): the database, `secret.key` and the uploaded images. Stop the app and copy the whole folder. Without `secret.key`, the saved keys, webhooks and database addresses can't be read.

---

[Back to the README](../README.md)
