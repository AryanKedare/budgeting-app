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

## Turn on notifications (optional)

Phones hear about new items on the grocery list and about bills that are due. Without these steps the list and the
settings still work, and the app says notifications are not set up. Android comes first; the iPhone also needs a paid
Apple Developer account. Browsers do not get notifications.

`npx supabase db push` already starts the job that sends them: the database looks once a minute who is due a message.
The messages pass through Expo's push service and then Google's or Apple's, so those companies handle the names of
the items and bills in them.

1. Create an [Expo](https://expo.dev) account, then link the app to it. This writes a project id into `app.json`:

   ```bash
   npx eas-cli@latest login
   npx eas-cli@latest init
   npx eas-cli@latest build:configure
   ```

2. Choose a name for the Android app, such as `com.example.household`, and add it to `app.json` as `android.package`.
   It cannot change once the app is in the Play Store.
3. In the [Firebase console](https://console.firebase.google.com), create a project and add an Android app with that
   name. Download `google-services.json`, put it beside `app.json`, and add
   `"googleServicesFile": "./google-services.json"` to the `android` part of `app.json`. This file is not secret.
4. In Firebase, open **Settings > Service accounts**, generate a private key, and give it to Expo with
   `npx eas-cli@latest credentials` (Android > Google Service Account > push notifications, FCM V1). This file **is**
   secret: keep it out of this folder and delete it afterwards.
5. The app is built on Expo's computers, which do not see `.env.local`. Add its two values in the project's
   **Environment variables** on expo.dev, for the `preview` environment.
6. Build the app, then open the link it gives you on your phone. Expo Go cannot receive notifications on Android.

   ```bash
   npx eas-cli@latest build --platform android --profile preview
   ```

7. Open **Groceries** in the app and tap **Turn on notifications**.

If nothing arrives, run these in Supabase's SQL editor. The first shows whether the job runs, the second what Expo
answered. Refused messages are also in the database's log, as "Notification not delivered".

```sql
select status, return_message, start_time from cron.job_run_details order by start_time desc limit 5;
select status_code, content, error_msg from net._http_response order by created desc limit 5;
```

## Run

```bash
npm install
npm run web       # website and web app
npm run android   # needs an emulator or phone
npm run ios       # needs a simulator or phone
```

## Check

```bash
npm test            # bill splitting, amounts, scanning, due dates, notification times, monthly reports, trips and colours, plus access rules run against the real migrations in an in-memory Postgres
npm run typecheck
npm run lint
```

## Host the web version

Import the repository in Vercel and add the two variables from `.env.local`. `vercel.json` has the build settings.
