![Baseplate, the staff dashboard your group designs](docs/images/banner.webp)

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-0D69AC?style=flat-square" alt="MIT license"></a>
  <a href="https://github.com/4starringdead/baseplate/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/4starringdead/baseplate/ci.yml?branch=main&label=tests&style=flat-square" alt="Tests"></a>
  <img src="https://img.shields.io/badge/Node-22.18%2B-287F47?logo=nodedotjs&logoColor=white&style=flat-square" alt="Node 22.18 or newer">
  <img src="https://img.shields.io/badge/Docker-ready-0D69AC?logo=docker&logoColor=white&style=flat-square" alt="Docker ready">
</p>

<p align="center">
  <a href="#try-it-in-a-minute">Try it</a> &nbsp;&nbsp; <a href="#install-it-for-real">Install it</a> &nbsp;&nbsp; <a href="docs/roblox.md">Connect Roblox</a> &nbsp;&nbsp; <a href="docs/developing.md">Make it yours</a> &nbsp;&nbsp; <a href="README.es.md">Español</a>
</p>

Baseplate runs the day-to-day of a Roblox group's staff team: time in the game, quotas, sessions, time off, promotions, training and documents. It lives on your own server, it's free, and you decide how every page looks and what it has.

## Try it in a minute

You need [Node](https://nodejs.org) 22.18 or newer.

```bash
git clone https://github.com/4starringdead/baseplate.git
cd baseplate
npm install
npm run demo
```

Open the address it shows, usually http://localhost:3000. You come in as the owner of Cozeu, a company made for trying things, so touch everything.

> [!WARNING]
> In the demo everyone who opens it is the owner. Don't put it on the internet.

<details>
<summary>It doesn't start, or you want to start again</summary>
<br>

- **The folder already exists.** You downloaded it before. Go into it and run `git pull`, then `npm install` and `npm run demo`.
- **You see an old version.** Another copy is still open. Each one has its own address, so look at the one this terminal shows.
- **Start again from the beginning.** Stop it and delete the `data` folder.

On a Mac you can also double-click `scripts/Open demo.command`.

</details>

## Every section is a canvas

Drag, resize and overlap more than 50 blocks, write your own texts and add images. There are layers, alignment, a separate phone view and earlier versions of every page.

<img src="docs/images/editor.webp" alt="The canvas editor, with the home page of a company open">

## It can look like your company

Start from one of eight looks, or change every color, font, corner and menu. The same page, four ways:

<img src="docs/images/looks.webp" alt="The same home page with four different looks">

## What is inside

<table>
<tr>
<td width="50%" valign="top">

<img src="docs/images/time.webp" alt="Time in the game">

**Time in the game**<br>
When each person came in, when they left and how much of it counts for their quota. Time away from the keyboard doesn’t.

</td>
<td width="50%" valign="top">

<img src="docs/images/sessions.webp" alt="Sessions">

**Sessions**<br>
Once or every week, with spots and a waiting list. It marks who came by looking at who was playing.

</td>
</tr>
<tr>
<td width="50%" valign="top">

<img src="docs/images/promotions.webp" alt="Promotions and sanctions">

**Promotions and sanctions**<br>
What each rank asks for, who is ready, proposals someone else approves, and warnings with points and limits.

</td>
<td width="50%" valign="top">

<img src="docs/images/tasks.webp" alt="Tasks">

**Tasks**<br>
On a board or a list, for people or a whole department, with dates, steps and reminders.

</td>
</tr>
<tr>
<td width="50%" valign="top">

<img src="docs/images/automations.webp" alt="Automations">

**Automations**<br>
“Misses two quotas, gets a warning.” Write the rule once and it works on its own.

</td>
<td width="50%" valign="top">

<img src="docs/images/report.webp" alt="Weekly report">

**Weekly report**<br>
Every Monday: hours, quotas, sessions, rank changes and who stood out. Print it or save it as a PDF.

</td>
</tr>
<tr>
<td width="50%" valign="top">

<img src="docs/images/training.webp" alt="Training">

**Training**<br>
Courses with lessons, exams that correct themselves and a practical part someone signs off.

</td>
<td width="50%" valign="top">

<img src="docs/images/person.webp" alt="A page for each person">

**A page for each person**<br>
Their details, local time, chain of command, activity, history and time off.

</td>
</tr>
</table>

<details>
<summary><b>Everything else</b></summary>
<br>

| | |
| --- | --- |
| **Your day** | What is waiting for you from every section, in one place |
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

## On the phone too

Every page has its own phone layout, and you can change it.

<img src="docs/images/phone.webp" alt="The home page, the time in the game and the tasks on a phone">

## Install it for real

You need a server with [Docker](https://docs.docker.com/get-docker/). Download the project there and make your settings file:

```bash
git clone https://github.com/4starringdead/baseplate.git
cd baseplate
cp .env.example .env
```

Open `.env`, write the address of your dashboard in `PUBLIC_URL`, and start it:

```bash
docker compose up -d
docker compose logs
```

The last command shows your setup code. Open the address, type the code and your Roblox username, and a wizard does the rest. The first person in becomes the owner.

| Guide | What it covers |
| --- | --- |
| [Self-hosting](docs/self-hosting.md) | Docker or Node, HTTPS, where the data is and backups |
| [Connect Roblox](docs/roblox.md) | Signing in, ranks, changing them from here and time in the game |
| [Make it yours](docs/developing.md) | Add blocks, sections, languages and fonts |
| [The manual](docs/site/index.html) | How to use each part. Download it and open it in a browser |

## Questions and ideas

[Open an issue](https://github.com/4starringdead/baseplate/issues/new/choose) if something breaks or you miss something. To change the code yourself, start with [CONTRIBUTING.md](CONTRIBUTING.md). For a security problem, read [SECURITY.md](SECURITY.md) first.

It's one Node process and one SQLite file, with React and Hono. Each company keeps its own copy of its data in its Supabase or MongoDB Atlas.

## License

[MIT](LICENSE). Not affiliated with Roblox.
