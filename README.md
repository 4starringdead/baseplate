# Baseplate

A self-hosted staff dashboard for Roblox groups where every section is a canvas you design. [Leer en español](README.es.md)

The full manual is in [`docs/site`](docs/site/index.html): open it in a browser, or publish that folder as a website.

![The canvas editor](docs/editor.png)

When you create a company, a wizard asks for your group, your look and the sections you want, and then opens each section on a canvas. Drag, resize and overlap blocks, write your own texts, add images. Change it again whenever you like.

- **Sections**: home, wall, activity, quotas, time off, sessions, staff, docs, tasks, training, policies, alliances, recommendations, and any you invent
- **A real editor**: layers, multi-select, align and distribute, an adjustable snap in studs (0 moves freely), zoom, copy style, lock and hide, a phone view with its own order, and earlier versions of every canvas
- **Promotions and sanctions**: requirements for each rank (hours, days, quotas, sessions, forms, no sanctions), a list of who is ready, proposals that someone else decides, and points, limits, suspensions and answers for sanctions
- **Training**: courses with lessons, videos, an exam that corrects itself and a practical part someone signs off, that can be asked for to go up
- **Tasks** on a list or a board, for people or for a whole department, with dates, steps and reminders
- **Departments** that add permissions, with heads who look after their own people
- **Quotas of every kind**: minutes, sessions, or marked by hand by each line manager
- **Small forms, your way**: change the texts, colors, frame, order and options of the everyday windows, put images that stick out of them, and add your own questions
- **Live**: posts, sign-ups and approvals appear at once, with who is here now, reactions, notifications and a warning when two people edit the same canvas
- **Search** with Ctrl K or ⌘K across sections, people and docs
- **Eight complete looks** to start from, and designs you can save to a file and share with another company
- **More than 45 blocks**: polls, goals, countdowns, birthdays, an organization chart, an activity calendar, busiest hours, a time off timeline and many more, with a starter layout for each section
- **Custom lists** with your own fields, as a table, cards or a board
- **Your brand**: logo, every color, your own font files, backgrounds, corners, shadows, light and dark, custom CSS
- **Your menu**: a visual editor for its position, colors, titles, links, pictures and icons
- **Your words**: rewrite any text of the interface, and design the sign-in page
- **Forms** for applications, exams and appeals: conditions, steps, automatic grading, a public page you design, and team review with votes, notes and a rank when accepting
- **A page for each person**: details you choose, their local time, chain of command, twelve weeks of activity, history of notes and rank changes, and time off
- **Permissions** by rank, by department and by person, with an end date, a ceiling for changing ranks, and a way to see the dashboard as someone else
- **Several companies** in one install, in English or Spanish
- One process and one SQLite file. No external services

## Try it

Needs Node 22.18 or newer.

```bash
npm install
npm run demo
```

Open http://localhost:3000. The demo uses made-up data. Your changes stay in `data/demo.db`: delete that file to start again. Everyone who opens it is the owner, so don't put it on the internet.

## Install

```bash
cp .env.example .env    # set PUBLIC_URL to your address
docker compose up -d
docker compose logs     # shows your setup code
```

Open the address and type the setup code and your Roblox username. The first person in becomes the owner.

Without Docker: `npm install && npm run build && npm start`. Export the variables of `.env.example` in your shell or service.

Put a proxy with HTTPS in front (Caddy, Nginx, Cloudflare Tunnel) before inviting anyone, then set `PUBLIC_URL` to the https address and `TRUST_PROXY=1`. Live updates use a long-lived request to `/api/w/…/events`: the proxy must not buffer it (in Nginx, `proxy_buffering off`).

## Connect Roblox

| What | Needs |
| --- | --- |
| You, the owner | The setup code from the log. It also works later, if you ever get locked out |
| Everyone else signing in | An Open Cloud key in Settings > Integrations: people paste a phrase in their profile. Or a Roblox OAuth app, see `.env.example`, limited to 10 people until Roblox reviews it. You can have both |
| Ranks and members | Nothing if your group shows its member list. New groups hide it: make it public in the group settings, or use an Open Cloud key with `group:read` |
| Change ranks from the dashboard | An Open Cloud API key with `group:write`, in Settings > Integrations. It can only give ranks that its creator can give |
| Minutes in game | The script from Settings > Your game, which comes with your address and group filled in. The dashboard has to be on the internet with https. People who do nothing for 5 minutes stop counting (you can change it) |

Ranks are updated from Roblox when someone signs in and every 30 minutes.

## Where the data is

Each company brings its own database: **Supabase** or **MongoDB Atlas**, both with a free plan. Its owner pastes the connection string in the wizard, or later in Settings > Database, and nothing can be changed until there is one. The demo can skip it.

- The dashboard works on a local file, which keeps it fast, and every change is sent to the company's database about a second later. If it doesn't answer, changes wait and are sent when it does.
- The connection string is encrypted (AES-256-GCM) with `data/secret.key` and never leaves the server.
- In Supabase everything goes in a schema called `baseplate`, which its public API doesn't show. In MongoDB, in collections that start with `baseplate_`.
- Lost the server? Install it again and choose "I already have a company saved in a database".
- Changes made by hand in the database are not read back. Don't connect the same company to two servers at once.
- Other Postgres or MongoDB servers need `DATABASE_HOSTS=any`.

## Backups

The local copy of everything is in the `data` folder (the `baseplate` volume in Docker): the database, `secret.key` and the uploaded images. Stop the app and copy the whole folder. Without `secret.key`, the saved keys, webhooks and database addresses can't be read.

## Good to know

- Hiding a section takes it out of the menu. What each rank can read or do is decided in Settings > Permissions.
- Uploaded images have addresses that can't be guessed, but anyone with the address can open them.
- Nobody can give a permission they don't have. Only the owner gives full control, deletes the company or edits custom CSS.
- A permission set to "Never" for a person wins over their rank and teams. Whoever leaves the Roblox group loses everything.
- Birthdays keep only the day and the month. Discord names are typed by each person and not checked.
- The date someone joined the group is read from Roblox when there is an API key that can read the group (`group:read`). Without one, managers write it.
- Forms marked as anonymous don't save who answered.

## Make it yours

```bash
npm run dev         # http://localhost:5173, reloads as you edit
npm run typecheck && npm test
```

| To add | Edit |
| --- | --- |
| A block | A component in `web/src/blocks`, its entry in `blocks/index.tsx` and its name in `shared/types.ts` |
| A section or starter layout | `shared/templates.ts` |
| A language | Copy `web/src/es.json` and register it in `web/src/i18n.ts` and in the language checks of `server/api.ts` |
| A font | `FONTS` in `shared/types.ts` and its import in `web/src/main.tsx` |

## License

MIT. Not affiliated with Roblox.
