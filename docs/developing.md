# Make it yours

```bash
npm run dev
```

It opens at http://localhost:5173 and reloads as you edit. Before sharing a change, run `npm run typecheck` and `npm test`.

| To add | Edit |
| --- | --- |
| A block | A component in `web/src/blocks`, its entry in `blocks/index.tsx` and its name in `shared/types.ts` |
| A section or starter layout | `shared/templates.ts` |
| A language | Copy `web/src/es.json` and register it in `web/src/i18n.ts` and in the language checks of `server/api.ts` |
| A font | `FONTS` in `shared/types.ts` and its import in `web/src/main.tsx` |

## Your own demo

`npm run demo` shows the company in the `demo` folder, or a made-up one if that folder is not there. To show one of yours instead:

1. Run `npm run demo:new` and create it with the wizard. It comes with a made-up team, that you can change with **People** in the bar at the top, and you write and design the rest.
2. Choose **Save as the demo** in the bar at the top. It goes in the `demo` folder, without keys or accounts.
3. Commit that folder. Whoever downloads the project gets that company, and each person changes only their own copy.

Run it again whenever you want to change it. The dates move forward by themselves, so it never looks old.

## Where things are

| Folder | What it has |
| --- | --- |
| `web/src` | The interface: React, one file for each part and `styles.css` |
| `web/src/blocks` | The blocks people place on their canvases |
| `server` | The API, permissions, Roblox and the database (Hono and SQLite) |
| `shared` | Types and data used by both sides: blocks, templates and looks |
| `roblox` | The scripts that count minutes inside your game |
| `tests` | The tests of the API, the rules and the storage |

Before you send a change, read [CONTRIBUTING.md](../CONTRIBUTING.md).

---

[Back to the README](../README.md)
