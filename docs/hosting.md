# Hosting and security

The plan is to use free plans: Vercel for the website, Render for the checking service and Neon for the database.

## Steps

1. **Neon:** create a PostgreSQL database and copy its connection address. It should include `sslmode=require`.
2. Make a long random `SITE_KEY`:

   ```
   python -c "import secrets; print(secrets.token_urlsafe(48))"
   ```

3. **Render:** choose New > Blueprint and pick this repository. It reads `render.yaml`. Enter `SITE_KEY`, `DATABASE_URL`, `GROQ_API_KEY` and `TAVILY_API_KEY`.
4. **Vercel:** import this repository and set the root folder to `web`. Add `API_URL` (the Render address) and the same `SITE_KEY`.
5. Run one check on the site. Then open `/api/checks` on the Render address: it should say "Please use the website."

Render's free service sleeps after 15 quiet minutes and takes about a minute to wake.

## What protects the site

| Risk | Protection |
|---|---|
| Someone uses up the free AI limit | 3 checks a day for each visitor and 12 for the whole site |
| Someone calls the checking service directly | Every request needs `SITE_KEY`, which only the website's server knows |
| Floods and huge messages | Limits on requests, message size, queue and open connections |
| Harmful scripts in a page | A Content-Security-Policy that changes on each visit, and only http(s) source links |
| Another website sending checks for a visitor | Requests from other sites are refused |
| Private details made public | Phone numbers and email addresses are refused. Visitor addresses are kept only as scrambled codes, for a day |
| A missing setting | The public service won't start without its key and an encrypted database connection |

These limits are on only when `PUBLIC_SITE=1`.

## Removing a check

The id is the last part of the check's address.

```
python -m hunter.store list
python -m hunter.store remove <id>
```

It can take a minute to leave the Past checks page.

## Testing with PostgreSQL

The PostgreSQL tests are skipped unless `TEST_DATABASE_URL` is set. They empty that database, so never use the real one.
