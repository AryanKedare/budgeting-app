# Privacy and compliance notes

The facts behind the public pages in `src/constants/legal.ts`. Check this list before adding a package, a column with
personal data, or a new company. Last gone through on 24 December 2026. This is not legal advice.

## What is stored, and why

| Data | Why it is needed | Until |
| --- | --- | --- |
| Email, password (hashed by Supabase) | signing in | the account is deleted |
| Name, currency | shown to housemates; default for budgets | the account is deleted; the name stays on shared bills |
| `terms` in the account's metadata | proof of which terms were agreed to, and of being old enough | the account is deleted |
| Invite code used to sign up, in the account's metadata | joining that household once the address is confirmed | the account is deleted; the code itself stops working after 7 days |
| Email address the owner invited | letting that person sign up | they sign up, or the owner removes it |
| Expenses, payments, lists, stock, prices, notes | what the app is for | somebody deletes them, or the household goes |
| Ticked-off list items | putting them back | 30 days |
| Own expenses, categories, budgets | the monthly report | the account is deleted |
| Income, money put in savings, a mortgage, investments or own parts, and the plan for them | showing where the month's money goes | removed by the owner, or the account is deleted |
| Own recurring payments, with the time zone of the device that saved them | adding each on the day it is due | stopped by the owner, or the account is deleted |
| Account nicknames | "paid from"; long numbers are refused | removed by the owner; the name stays on shared bills |
| Photos and PDFs of bills | only if attached | removed, or the expense or account goes |
| When a bill was scanned | the limit of 40 a day | cleared at the next scan after a day |
| When a monthly overview was asked for | the limit of 10 a day | cleared at the next one after a day; the overview itself is not kept |
| That an account is being deleted by the app admin | opening its files for ten minutes, so that they can be removed | the account is deleted |
| Push address of a phone | only with notifications on | signing out, or the account is deleted |

Not collected: date of birth, phone number, location, contacts, advertising identifiers, usage statistics, crash reports.
The counts on the admin page are taken from what is stored anyway.

## What the app admin sees

Names, email addresses, when each person joined and last used the app, how many households they are in, the names of
households with an open invite code (not the code), and totals for the whole app. Never expenses, amounts, bills or lists.
The database checks this for every request (`supabase/tests/app-admin.test.ts`).

## Who receives data

| Company | Gets | When |
| --- | --- | --- |
| Supabase | everything stored | always |
| Resend | email address and text of account emails | an account email is sent |
| Resend | email address, and the overview as text and PDF, with the names of housemates in a household's | somebody asks for a monthly overview |
| Vercel | web requests, with internet addresses | on the website |
| Groq | the photo of a bill | somebody scans it; the screen says so above the buttons |
| Groq | totals, categories and budgets of a month, without names of people, titles, shops or accounts | somebody asks for a monthly overview; the text above the button says so |
| Expo, then Google or Apple | push address, text of the notification | notifications are on |
| Expo | internet address, a random id for that copy of the app, its version, and the error if it could not start | the phone app looks for a new version |

## Packages in the app

None are for analytics, advertising, social networks or crash reporting. The built website loads nothing from other
addresses than its own and Supabase's.

| Package | What for | Sends data |
| --- | --- | --- |
| `@supabase/supabase-js` | sign-in, database, files | to Supabase |
| `expo-notifications` | notifications | to Expo, once turned on |
| `expo-updates` | new versions of the phone app | to Expo, when the app opens and when somebody comes back to it after an hour |
| `expo-image-picker`, `expo-document-picker`, `expo-image-manipulator` | bills; the photo is made smaller on the phone | no |
| `expo-sqlite` | keeps the sign-in on the phone | no |
| `expo-localization`, `expo-crypto`, `expo-constants` | time zone and currency; random ids; project id | no |
| `expo-web-browser` | opens an attached bill | no |
| React, React Native, Expo Router, `@expo/ui`, `expo-image`, `expo-symbols` and the rest | the interface | no |

`expo-device` was not used and has been removed. `npm audit` reports three moderate issues, all one flaw in `minimatch`,
which runs while building and is not in the app. Its suggested fix would go back to an old Expo.

## Phone permissions

Camera and photos, when attaching or scanning; notifications, when turned on. The microphone and drawing over other
apps are blocked in `app.json`, because packages would otherwise ask for them.

## Consent

- **Signing up:** two boxes, both empty at first: old enough, and the terms. The privacy policy is linked, not "agreed to".
- **Scanning:** starts only when somebody chooses a photo. Keeping that photo is off unless chosen.
- **Monthly overview:** one is made and emailed only when somebody presses the button, and only to their own address.
- **Notifications:** off until turned on, and "Not now" is not asked again.
- **Storage in the browser:** only the sign-in, when it was last used, and three remembered choices, so
  consent is not needed. The notice says so.
  Anything that is not necessary must wait for a real choice in `src/components/storage-notice.tsx`.
- **Children:** accounts are for 18 and older, so there is no consent by parents to collect. The age is what people say
  it is; it is not checked.

## Emails

Sent through Resend. Keep its open and click tracking off: the privacy policy says that nothing tracks people.

About the account: confirming the address, a new password, and important changes to the terms. Also a monthly overview,
each time somebody asks for one. Neither needs an unsubscribe link. If overviews are ever sent by themselves, they do. If a newsletter or offers are ever added, they need separate consent and an unsubscribe link in each.

## What the website claims

Claims have to be true for everybody. There are no reviews, ratings, user counts or awards, and the household on the
front page is labelled as an example. Two claims were corrected: that everybody hears about the grocery list (only
phones with notifications on) and that the payments suggested are the fewest possible (few, but not proven the fewest).

## Dark patterns

Checked for: boxes ticked beforehand, refusing being harder than agreeing, hidden costs, hurry, guilt, and leaving being
hard. Deleting an account takes one page from the profile, says what happens, and asks for no reason.
