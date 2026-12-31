![Baseplate, the staff dashboard your group designs](docs/images/banner.webp)

<p align="center">
  <img src="https://img.shields.io/badge/license-MIT-0D69AC?style=flat-square" alt="MIT license">
  <img src="https://img.shields.io/badge/Node-22.18%2B-287F47?logo=nodedotjs&logoColor=white&style=flat-square" alt="Node 22.18 or newer">
  <img src="https://img.shields.io/badge/Docker-ready-0D69AC?logo=docker&logoColor=white&style=flat-square" alt="Docker ready">
</p>

<p align="center">
  <a href="#try-it-in-a-minute">Try it</a> &nbsp;&nbsp; <a href="docs/self-hosting.md">Self-hosting</a> &nbsp;&nbsp; <a href="docs/roblox.md">Connect Roblox</a> &nbsp;&nbsp; <a href="docs/developing.md">Make it yours</a> &nbsp;&nbsp; <a href="README.es.md">Español</a>
</p>

Baseplate runs the day-to-day of a Roblox group's staff team: activity, quotas, sessions, time off, promotions, training and documents. You install it on your own server, and you decide how every page looks and what it has.

## Every section is a canvas

Drag, resize and overlap more than 45 blocks, write your own texts and add images. There are layers, alignment, a separate phone view and earlier versions of every page.

<img src="docs/images/editor.webp" alt="The canvas editor">

## It can look like your company

Start from one of eight looks, or change every color, font, corner and menu. The same page, four ways:

<img src="docs/images/looks.webp" alt="The same home page with four different looks">

## What is inside

<table>
<tr>
<td width="50%" valign="top">

<img src="docs/images/promotions.webp" alt="Promotions and sanctions">

**Promotions and sanctions**<br>
What each rank asks for, who is ready, proposals someone else approves, and warnings with points and limits.

</td>
<td width="50%" valign="top">

<img src="docs/images/report.webp" alt="Weekly report">

**Weekly report**<br>
Every Monday: hours, quotas, sessions, rank changes and who stood out. Print it or save it as a PDF.

</td>
</tr>
<tr>
<td width="50%" valign="top">

<img src="docs/images/automations.webp" alt="Automations">

**Automations**<br>
“Misses two quotas, gets a warning.” Write the rule once and it works on its own.

</td>
<td width="50%" valign="top">

<img src="docs/images/person.webp" alt="A page for each person">

**A page for each person**<br>
Their details, local time, chain of command, activity, history and time off.

</td>
</tr>
<tr>
<td width="50%" valign="top">

<img src="docs/images/sessions.webp" alt="Sessions">

**Sessions**<br>
Once or every week, with spots and a waiting list. It marks who came by looking at who was playing.

</td>
<td width="50%" valign="top">

<img src="docs/images/training.webp" alt="Training">

**Training**<br>
Courses with lessons, exams that correct themselves and a practical part someone signs off.

</td>
</tr>
</table>

<details>
<summary><b>Everything else</b></summary>
<br>

| | |
| --- | --- |
| **Tasks** | On a list or a board, for people or a whole department, with dates, steps and reminders |
| **Cases** | Questions, complaints and reports with a private conversation, also without a name |
| **Quotas** | Minutes, sessions, or marked by hand by each line manager |
| **Docs and policies** | Folders with banners, links, signatures, print, PDF and a history you can go back to |
| **Forms** | Applications, exams and appeals, with a public page, automatic grading and team review |
| **Departments** | They add permissions, and their heads look after their own people |
| **Permissions** | By rank, department and person, with an end date, and a way to see the dashboard as someone else |
| **Custom lists** | With your own fields, as a table, cards or a board |
| **Live** | Changes appear at once, with who is here now, reactions and notifications |
| **Search** | Sections, people and docs with Ctrl K or ⌘K |
| **Your words** | Rewrite any text, and design the menu, the everyday windows and the sign-in page |
| **More than one company** | In the same install, in English or Spanish |

</details>

## Try it in a minute

You need [Node](https://nodejs.org) 22.18 or newer.

```bash
git clone https://github.com/Dan9021/baseplate.git
cd baseplate
npm install
npm run demo
```

Open http://localhost:3000. It comes with a made-up team, so you can touch everything. Delete `data/demo.db` to start again. On a Mac you can also double-click `scripts/Open demo.command`.

> [!WARNING]
> In the demo everyone who opens it is the owner. Don't put it on the internet.

## Install it for real

```bash
cp .env.example .env    # set PUBLIC_URL to your address
docker compose up -d
docker compose logs     # shows your setup code
```

Open the address, type the setup code and your Roblox username, and a wizard does the rest. The first person in becomes the owner.

| Guide | What it covers |
| --- | --- |
| [Self-hosting](docs/self-hosting.md) | Docker or Node, HTTPS, where the data is and backups |
| [Connect Roblox](docs/roblox.md) | Signing in, ranks, changing them from here and minutes in game |
| [Make it yours](docs/developing.md) | Add blocks, sections, languages and fonts |
| [The manual](docs/site/index.html) | How to use each part. Download it and open it in a browser |

## Built with

One Node process and one SQLite file, with React and Hono. Each company keeps its own copy of the data in its Supabase or MongoDB Atlas.

## License

[MIT](LICENSE). Not affiliated with Roblox.
