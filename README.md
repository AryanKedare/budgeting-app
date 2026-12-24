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

   After an update that adds files to `supabase/migrations`, run `npx supabase db push` again. If one changes
   `supabase/functions`, deploy the function again too, as below.

4. In the dashboard's authentication settings, set the **Site URL** to where the web app runs
   (`http://localhost:8081` for now, your Vercel address later). Confirmation emails link there.
   Set the minimum password length to 8.

## Turn on bill scanning (optional)

Scanning reads the items off a photo of a bill with [Groq](https://console.groq.com). Without this step
everything else works, and the scan button says it is not set up.

1. Create an API key at [console.groq.com/keys](https://console.groq.com/keys).
2. In the Supabase dashboard, open **Edge Functions > Secrets** and add it as `GROQ_API_KEY`. Never put it
   in `.env.local` or the code: everything in the app can be read by anybody who has the app.
3. Put the scanning function online:

   ```bash
   npx supabase functions deploy read-bill
   ```

The model is `qwen/qwen3.8-27b`, which Groq calls a preview model and may replace. To switch, add a
`GROQ_MODEL` secret with the new name; it must accept images and strict JSON schemas. Each person can scan
40 bills a day. Groq does not keep photos by default, but may log requests for up to 30 days to look into
faults or abuse; you can opt out in its [data controls](https://console.groq.com/settings/data-controls).

## Run

```bash
npm install
npm run web       # website and web app
npm run android   # needs an emulator or phone
npm run ios       # needs a simulator or phone
```

## Check

```bash
npm test            # bill splitting, amounts, scanning, due dates and colours, plus access rules run against the real migrations in an in-memory Postgres
npm run typecheck
npm run lint
```

## Host the web version

Import the repository in Vercel and add the two variables from `.env.local`. `vercel.json` has the build settings.
