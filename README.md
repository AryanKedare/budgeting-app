# Household

Shared home management for Android, iPhone and the web. See [docs/plan.md](docs/plan.md) for decisions and phases.

## Set up Supabase (once)

1. Create a project at [database.new](https://database.new).
2. Copy `.env.example` to `.env.local`. Fill in the project URL and the **publishable** key from the
   project's API settings. Never use a secret key here.
3. Create the database tables and access rules. You sign in and type the database password yourself:

   ```bash
   npx supabase login
   npx supabase link
   npx supabase db push --remote
   ```

   Without `--remote` it looks for a database on your own computer.

   After an update that adds files to `supabase/migrations`, run `npx supabase db push --remote` again. If one changes
   `supabase/functions`, deploy the function again too, as below.

4. In the dashboard's authentication settings, set the **Site URL** to where the web app runs
   (`http://localhost:8081` for now, your Vercel address later). The links in emails lead there, both for confirming
   an address and for choosing a new password. Set the minimum password length to 8.
5. Supabase's own email service is only meant for trying things out and sends very few emails, only to members of
   your Supabase team. Before others sign up, add an email provider under the authentication settings (**SMTP**).

## Who can sign up

Only people who were invited. The database refuses every other account, also when somebody goes around the app.

- **To join a household or trip:** an admin sends a code from its **Invite people** card. Whoever signs up with it is a
  member once they have confirmed their email address. Codes last 7 days.
- **To start their own household:** on the [Admin page](#the-admin-page), invite their email address, or make a code.
- **For the very first account:** run this in Supabase's SQL editor, then sign up with that address and no code. It works
  once.

  ```sql
  insert into private.invited_emails values ('name@example.com');
  ```

This does not touch accounts that already exist. See and delete them on the Admin page. **Add user** and **Send
invitation** in Supabase only work for an address you added as above.

## The Admin page

For whoever runs the app: how many people use it, storage, invitations, reset links and deleting accounts. It never shows
what anybody spends. This is not the same as the admin of a household. Make yourself one in Supabase's SQL editor:

```sql
update auth.users set raw_app_meta_data = coalesce(raw_app_meta_data, '{}') || '{"app_admin": true}'
where email = 'name@example.com';
```

Then sign out of the app and in again, and **Admin** appears in the tabs and the sidebar. To take it away, run the same with
`false`: the database refuses from that moment, and the tab goes at the next sign-in. Nobody can do either from the app.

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
40 bills a day; a bill whose items do not come to its total is sent to Groq a second time.
Groq's free plan allows about two readings a minute and 100 a day for this model, shared by everybody who uses the app
([limits](https://console.groq.com/docs/rate-limits)). The scanner waits when it has to; a paid plan allows far more. Groq does not keep photos by default, but may log requests for up to 30 days to look into
faults or abuse; you can opt out in its [data controls](https://console.groq.com/settings/data-controls).

## Turn on monthly overviews by email (optional)

**Email me** on the pages Your money, a household and Admin makes a PDF of a month, with a short text written by AI, and sends
it to the address of whoever pressed it. Without this step, the button says it is not set up.

1. In [Resend](https://resend.com/api-keys), create an API key with **Sending access** for your domain.
2. In the Supabase dashboard, open **Edge Functions > Secrets** and add:
   - `RESEND_API_KEY`: that key. Never put it in `.env.local` or the code.
   - `REPORT_FROM`: who it comes from, at a domain you verified in Resend, such as `Household <overview@example.com>`.
3. The text uses the same `GROQ_API_KEY` as scanning. Without it, or when Groq is busy, the PDF only has the numbers.
4. Put the function online:

   ```bash
   npx supabase functions deploy send-report
   ```

Each person can ask for 10 overviews a day. Amounts are added up in the database. Any sentence from the AI with a number that
is not in the report is left out. The PDF uses a font that every reader has, which only covers western European letters:
others lose their accents or become "?".

## Turn on notifications (optional)

Phones hear about new items on the grocery list and about bills that are due. Without these steps the list and the
settings still work, and the app says notifications are not set up. Android comes first; the iPhone also needs a paid
Apple Developer account. Browsers do not get notifications.

`npx supabase db push --remote` already starts the job that sends them: the database looks once a minute who is due a message.
The messages pass through Expo's push service and then Google's or Apple's, so those companies handle the names of
the items and bills in them.

1. Create an [Expo](https://expo.dev) account, then link the app to it. This writes a project id into `app.json`:

   ```bash
   npx eas-cli@latest login
   npx eas-cli@latest init
   ```

2. The Android app is called `live.aryanprojects.household` (`android.package` in `app.json`). It cannot change once the
   app is in the Play Store.
3. In the [Firebase console](https://console.firebase.google.com), create a project and add an Android app with that
   name. Download `google-services.json`, put it beside `app.json`, and add
   `"googleServicesFile": "./google-services.json"` to the `android` part of `app.json`. This file is not secret.
4. In Firebase, open **Settings > Service accounts**, generate a private key, and give it to Expo with
   `npx eas-cli@latest credentials` (Android > Google Service Account > push notifications, FCM V1). This file **is**
   secret: keep it out of this folder and delete it afterwards.
5. The app is built on Expo's computers, which do not see `.env.local`. Copy its two values to the `preview` environment:

   ```bash
   npx eas-cli@latest env:push preview
   ```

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
npm test            # bill splitting, amounts, scanning, due dates, notification times, monthly reports and their PDF, trips and colours, plus access rules, the Admin page and account deletion run against the real migrations in an in-memory Postgres
npm run typecheck
npm run lint
```

## Release

Do these in order. The website comes first, because the apps' emails link to it.

### 1. Fill in who runs it

Fill in every line of `src/constants/business.ts`. Until then the privacy, terms and contact pages say that they are
drafts. All of it is public, on the website and in this repository. Then read the pages in `src/constants/legal.ts`, and
have somebody who knows the law where you live check them. [docs/privacy.md](docs/privacy.md) has the facts behind them.

### 2. Put the website online

Import the repository in Vercel and add the two variables from `.env.local`. `vercel.json` has the build settings.
Then set Supabase's **Site URL** to the address Vercel gives you.

### 3. Android

Follow [Turn on notifications](#turn-on-notifications-optional) up to the build. Without notifications, steps 1, 2, 5
and 6 are enough. The link it gives installs the app on any Android phone.

**Later changes** reach installed apps without a new APK. Commit them, then publish:

```bash
npx eas-cli@latest update --channel preview --environment preview --platform android --message "What changed"
```

The app downloads it the next time it opens, and offers to restart. To take a bad update back, run
`npx eas-cli@latest update:rollback`.

An update can change pages, texts and pictures, but not what is built into the app: Expo packages, permissions, the icon
and the rest of `app.json`. For those, raise `version` in `app.json`, build a new APK, and have people install it.
`npm test` fails if the version was forgotten. An update only goes to apps with the same version.

### 4. iPhone

Choose a name as for Android, and add it to `app.json` as `ios.bundleIdentifier`. It cannot change later either.

- To see the app in a simulator on a Mac, without paying Apple:

  ```bash
  npx eas-cli@latest build --platform ios --profile simulator
  ```

- To install it on real iPhones you need a paid Apple Developer account. Register each phone, then build:

  ```bash
  npx eas-cli@latest device:create
  ```

  ```bash
  npx eas-cli@latest build --platform ios --profile preview
  ```

### 5. Try it on real phones

- Sign up with an invite code, open the link in the email, sign in, and find yourself in that household. Without a code
  it is refused.
- Ask for a new password on the phone, choose it in the browser, and sign in with it.
- Photograph a bill, scan it, and attach it.
- Add to the grocery list on one phone and get the notification on another.
- Go through every section with the phone set to light and to dark (the app stays light), and with the phone's largest text.
- Turn on TalkBack or VoiceOver and add an expense.
- Delete a test account, and check that the others in its household still see the shared bills.

### 6. The stores (optional)

Add the two variables to the `production` environment on expo.dev, then build with `--profile production`. Both stores
ask for the privacy policy (`/legal/privacy`) and what data is collected, which is in [docs/privacy.md](docs/privacy.md).
Google also asks for a page about deleting accounts: `/legal/delete-data`.
