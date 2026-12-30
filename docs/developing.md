# Make it yours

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
