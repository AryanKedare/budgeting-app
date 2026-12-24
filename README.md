# Household

Shared home management for Android, iPhone and the web. See [docs/plan.md](docs/plan.md) for decisions and phases.

## Set up Supabase (once)

1. Create a project at [database.new](https://database.new).
2. Copy `.env.example` to `.env.local`. Fill in the project URL and the **publishable** key from the
   project's API settings. Never use a secret key here.
3. Create the database tables and access rules. You sign in and type the database password yourself:

   ```bash
   npx supabase login
   npx supabase init
   npx supabase link
   npx supabase db push
   ```

4. In the dashboard's authentication settings, set the **Site URL** to where the web app runs
   (`http://localhost:8081` for now, your Vercel address later). Confirmation emails link there.
   Set the minimum password length to 8.

## Run

```bash
npm install
npm run web       # website and web app
npm run android   # needs an emulator or phone
npm run ios       # needs a simulator or phone
```

## Check

```bash
npm test            # bill splitting, plus access rules run against the real migrations in an in-memory Postgres
npm run typecheck
npm run lint
```

## Host the web version

Import the repository in Vercel and add the two variables from `.env.local`. `vercel.json` has the build settings.
