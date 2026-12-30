# Contributing

```bash
npm install
npm run dev
```

Before opening a pull request, run `npm run typecheck && npm test`.

- Write interface text as `t('English sentence')` and add its Spanish to `web/src/es.json`.
- Check permissions on the server. Hiding a button is not enough. Add a test with someone who should be refused.
- Change the database by adding a migration at the end of the list in `server/db.ts`. Never edit an old one.
- Try your change in light, in dark, on a phone and with the keyboard.
