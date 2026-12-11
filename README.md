# CPL Tournament Desk

CPL serves fixtures, confirmed scores, standings, and player awards from a static browser app. The same API handles local SQLite storage and hosted PostgreSQL storage. Admins sign in through the app to manage rosters, fixtures, match reports, and scoring rules. The public API returns the published tournament view.

## Deploy from the dashboards

1. In the Supabase project, open **SQL Editor → New query**. Paste the entire local `supabase-import.sql` file and select **Run**. The result should show `football-8-13` with 8 teams, 72 players, and 15 fixtures, and `football-open` with 8 teams, 55 players, and 15 fixtures. The import preserves rows with matching IDs if you run it again. The SQL file contains both rosters and is excluded from Git and Vercel uploads.
2. In Supabase, select **Connect → Transaction pooler** and copy the PostgreSQL URI on port `6543`. Replace the password placeholder with your database password, URL-encoding it if it contains URI reserved characters. Use the URI without any `sslmode` or `sslrootcert` parameters. In **Database → Settings**, download the server root certificate for use in Vercel. [Supabase connection setup](https://supabase.com/docs/guides/database/connecting-to-postgres) · [Supabase SSL setup](https://supabase.com/docs/guides/platform/ssl-enforcement)
3. In Vercel, select **Add New → Project** and import the Git repository with the Supabase changes. Choose **Other**, use the repository root, and leave the build command empty. `vercel.json` sets the output directory to `public` and routes API requests to the Node.js function. [Vercel Git import](https://vercel.com/docs/git) · [Vercel build settings](https://vercel.com/docs/builds/configure-a-build)
4. Add these **Production** environment variables and select **Deploy**. [Vercel environment variables](https://vercel.com/docs/environment-variables)

   | Variable | Value |
   |---|---|
   | `DATABASE_URL` | The Supabase transaction pooler URI from step 2 |
   | `DATABASE_SSL_CA` | The full text of the Supabase root certificate, including the `BEGIN CERTIFICATE` and `END CERTIFICATE` lines |
   | `CPL_ADMIN_USERNAME` | The username value from your local `.env.local` |
   | `CPL_ADMIN_PASSWORD_HASH` | The password hash value from `.env.local`, including the colon |

5. Open the deployed site in a private browser window and switch between both tournaments. Check that each Fixtures page lists 15 fixtures. Sign in with your existing CPL credentials, open **Teams & players**, and confirm the squads are visible. Check `/api/tournaments` for the two tournament IDs if either is missing.

## Local development

Use Node.js 22.13 or later. Run `npm ci`, then `npm start` and open `http://127.0.0.1:4173`. The server reads `touchline.sqlite` and `.env.local` at the repository root. `npm test` runs the tests.

To regenerate the dashboard import after local tournament edits, run `node scripts/export-supabase.mjs` in the repository root. It reads `touchline.sqlite` and creates `supabase-import.sql` with tournament data, including any reports and scoring rules. Supabase becomes the source of truth for any later changes made on the deployed site.
