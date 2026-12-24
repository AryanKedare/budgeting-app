# Household app plan

One Expo codebase for Android, iPhone and the web (public website and web app).
Supabase provides login, database, bill photos and scheduled jobs. Vercel hosts the web version.

## Decisions

- **Admin:** whoever creates a household is its admin, with every power inside it, including editing
  any shared entry. There can be several admins, and never none. Admins cannot see personal expenses.
- **Several households:** a person can belong to many, with a separate role in each.
- **Trips** are households with a first and a last day, for sharing costs for a while. A trip has its own people, admins,
  currency and categories. It has no recurring bills.
  - The last day still counts, by the clock where the trip was created. After it nothing can be added or changed and
    nobody can join. People can still settle up and attach bills.
  - Nothing is deleted by itself. An admin can move the last day to open the trip again, or delete the trip.
  - Your part of a trip is in your monthly report, like any shared bill.
- **Exact prices:** prices and quantities are stored as exact decimals (`numeric`, never floating
  point), as typed. They are never rounded.
  - A total that cannot be divided into equal cents is split so the shares still add up exactly:
    10.00 between three people is 3.33 + 3.33 + 3.34. The app shows who takes the extra cent.
  - Per-unit prices are compared exactly. One that never ends (7.00 for 3 kg) shows the real pack
    price beside an approximate per-kg figure marked "≈".
- **Currency:** each person picks their own, for personal budgets. Each household has one shared
  currency for its bills, chosen by an admin and locked once it has expenses. No conversion, because
  exchange rates would make amounts inexact.
- **Reports** count a person's share of a bill, not what they paid. Cash paid is shown separately.
- **Private expenses** belong to one person. Nobody else can read them, household admins included, and their bills are
  stored apart from the household's. They are one amount, with an optional category, account, note and bill.
- **Your month** adds your own expenses to your part of household bills. Repayments between housemates are cash, not
  spending. It stays the same after you move out, for bills you were part of.
  - Your categories have one level. A household category with the same name counts as the same thing, so Groceries covers both.
  - Each currency has its own report. Nothing is converted or added across currencies.
- **Budgets** are per month, for everything together or one category, in your own currency. A change counts from the
  current month on, so earlier months keep the budget they had.
- **Income and parts:** a month's income is spent, put in a part, or left over, and each amount counts once. Parts start
  as Savings, Mortgage and Investments, and people add their own. Money put in a part is not spending. The plan says how
  much you expect to receive and to put in each part, and like budgets it never rewrites earlier months. It only records
  what the person types: no advice, and no money is moved.
- **Your own recurring payments** (salary, insurance, a mobile bill, savings) add themselves on the day they are due,
  where you are, unlike household bills, which somebody always confirms. Each date is added once; deleting that entry
  keeps it deleted. A first date in the past adds the ones since then, up to a year back.
- **Accounts** are nicknames ("HDFC card"), never account numbers. By default the people you live with
  can pick your account when they record something you paid for; you can make an account private. Its
  name always shows on shared expenses it was used for.
- **The books outlive membership:** expenses point at a person in the household's books
  (`household_people`), not at a login. Balances stay correct after someone leaves or deletes their
  account, and someone who comes back is the same person.
- **Who can change an expense:** whoever added it, and admins. If two people edit at once, the second
  save is refused rather than overwriting the first.
- **Scanning a bill** fills in the form from a photo; nothing is saved until the person has checked it.
  Groq reads the photo, called from a Supabase function so its key never reaches the app. Amounts are
  copied as text. One that is unclear is left empty, never guessed, and the items are checked against the
  total printed on the bill.
- **Categories** have two levels, such as Home bills > Wi-Fi. Every household starts with the same set.
  Anybody can add one; admins rename and remove them. Removing one never removes an expense.
- **Recurring bills** remind and fill in the form, but a person always confirms the payment: nothing is
  recorded by itself. The amount can be the same every time or vary, like electricity. If two people
  record the same bill, the second is told it is already done. A date can also be skipped.
- **Grocery items** are kept under a short name that fits any brand or store, like Rice. The app remembers what a
  line on a bill turned out to be, and recognises it next time. Items are counted in kilos, litres or pieces; grams
  and millilitres are exact parts of those.
- **Store prices** are read from the bills themselves, so correcting a bill corrects its price. Prices seen on a shelf
  can be added by hand. Stores are compared by their latest price before discounts; past prices show the discount.
- **Stock** goes up when a grocery bill is saved, unless the person says no. Editing a bill only moves the stock by the
  difference, and deleting it takes it back out. Anybody can say what was used or what is left.
- **Stores and items** can be renamed or removed by whoever added them, and by admins. Bills always stay.
- **The grocery list** belongs to everybody: anyone can add, change, tick off and remove. The same thing is on it once.
  Amounts are free text ("2 packets"), because a list is for people. Things ticked off can be put back for a week,
  and are deleted after 30 days.
- **When to notify** about the list: straight away, some time after the first item, at a set time, or never. An admin
  sets it for the household; each person can choose differently. Times follow the household's clock.
  - Items added together come in one message. "Straight away" waits a minute for the next item, five at most, and
    skips whoever added it. The other choices are reminders, so they go to everybody.
  - Whatever somebody has got by then is left out, and nobody hears about the same item twice.
- **Bills due** are announced once, on the day, to the people who share or pay them. 09:00 unless changed.
- **Sending** is done by the database itself, once a minute, through Expo's push service. That needs no secret key and no
  extra server. Phones that no longer have the app are forgotten, and signing out disconnects the phone.
- **Settling up** only records payments people made themselves. The app never moves money.
- **Forgotten passwords** are replaced on the website, also when asked for on a phone: the emailed link opens there.
  Afterwards other devices are signed out.
- **Only a link for a new password signs anybody in.** A link that confirms an address leads to the sign-in page.
- **A browser signs you out after 30 minutes without use**, unless you chose to stay signed in on that device.
- **Signing out clears the device and reloads the website.** The app also asks the server whether its session still
  counts, at the start and when it comes to the front, so signing out everywhere reaches other devices.
- **Deleting your account** is done in the profile, with your password, and takes effect at once. Private data and
  households without anybody else go. Shared books keep your name, and the longest-standing member takes over if you
  were the only admin. The app removes files first; the database refuses to delete an account that still has some.
- **Accounts are for people of 18 and older.** Signing up asks for that and for agreement to the terms, in boxes that
  start empty. `minimumAge` in `src/constants/business.ts` sets the age.
- **Privacy:** what is kept, who gets it and why is in [privacy.md](privacy.md). Nothing tracks people, so the website
  has a notice about storage instead of choices that would do nothing.

## Design

- **Each platform's own look:** Apple's design on iPhone, Material 3 on Android, and a look of our own in browsers.
  `look` in `src/constants/theme.ts` decides, and corners, type and colours follow from it.
  - iPhone: grouped lists, capsule buttons, large titles, the main action as a glass button in the header, and the
    system's date picker.
  - Android: segmented lists, filled text fields, outlined chips, ripples, a floating button, and Material's date picker.
- **Navigation:** a household has five sections: Expenses, Bills, Groceries, Settle up, Household. That is
  the most Android allows, so the grocery list is at the top of Groceries. Phones use the system's own tab bar (Liquid Glass on recent iPhones, Material 3 on Android). In a browser it is a bottom bar on
  small screens and a sidebar on big ones.
- **Outside a household** the tabs are Home, Your money and Profile. The pages inside a household get its id from the tabs
  around them (`src/lib/household-id.tsx`), because a phone's tab bar opens a tab without the household in its address.
- **Home answers "where do I stand?"**: what you owe or are owed, who to pay, bills coming up and this month's
  spending. Currencies are never added together. The balance is the one bold panel in the app.
- **One grid beside the sidebar**: the page's title, its main button, headings and cards share the same edges.
- **Charts** always show the exact amounts as text. The month chart covers 6 months on a phone and 12 on a big screen.
- **Two columns** appear only where there is room for them beside the sidebar.
- **Trips** leave out Bills, and Groceries once they are over. Their last section is called Trip.
- **Light everywhere**, also on devices set to dark. The website has soft colours behind its pages (`Glow` in
  `src/constants/palette.ts`). A dark set of colours exists but is not used.
- **The welcome page shows instead of tells:** visitors split an example receipt themselves, with the app's own sums, and
  each feature has a small picture made of the app's own parts. People and shops on it are made up; no reviews or numbers
  of users. The drawings are our own (`household-art.tsx`), and the big figures are facts about the app, not results.
- **One look, three platforms:** the drawings, the fanned sheets and the colours per kind of expense are in the apps too.
  What changes is how: iPhones get bold centred titles, rounded figures and empty pages without a card; Android gets
  Material's type, pastel tones and a drawing in a shape of its own colour. Phones open on `welcome.tsx`, browsers on
  `welcome.web.tsx`.
- **Movement follows the finger:** `scroll-motion.tsx` ties it to the scroll position, so it stops and goes back with it.
  Nothing fades in or waits to be readable, and with "reduce motion" on, everything stands still.
- **Signing in has an audience** (`cast.tsx`): the drawings follow the mouse or a finger, read along with the email, shut
  their eyes for a password (the lamp goes out), turn away from one that is shown, and gasp when it is wrong. They only
  know which field is in use and how far along it is, never what is typed. Screen readers skip them.
- **Colour:** one accent. Each person keeps the same
  colour everywhere, by the order they joined, always next to their name. All colours are in
  `src/constants/palette.ts`, one set per platform; `tests/palette.test.ts` checks that text on them is readable.
- **Keyboard:** everything on the website can be reached and used with it. What has the focus gets a ring
  (`src/global.css`), and the first Tab offers to skip the sidebar.
- **Icon:** a house in two halves: one home, shared.

## Phases

1. **Households (built):** login, households, admin and member roles, invites (nobody can sign up without one), personal currency,
   website, big-screen layout.
2. **Expenses and splitting (built):** items, item and bill discounts, tax, tip, several payers,
   paid-from account, bill photos and PDFs, scanning items from a photo, balances, settling up,
   household currency lock.
3. **Restaurant and household bills (built):** item-level restaurant bills, utilities, categories and
   subcategories, recurring bills, and a new design for the whole app.
4. **Groceries (built)**
   - Grocery bills with who bought each item, who shares it, and **which store it came from**.
   - Items and stock at home, for example packets of rice.
   - **Store price list:** each item keeps a price per store, such as rice at 2.50/kg in one store
     and 2.25/kg in another, cheapest first, with the date and past prices. Prices can be added by
     hand, and update when a grocery bill is recorded.
5. **Grocery list and notifications (built; needs the README's setup to reach phones):** anyone adds items; the household is notified straight away,
   after a delay, or at a set time such as 9 am the next day. Set per household; each person can
   mute or change their own. Android first. Recurring bills that are due use the same notifications.
6. **Personal budgets and reports (built):** private expenses, income, recurring payments, budgets, a plan for each part of your money, and a monthly report of personal
   plus household spending. Charts use the space on big screens.
7. **Trips and platform design (built; not yet seen on a real iPhone or Android phone):** shared spaces with a last day,
   Apple's design on iPhone and Material 3 on Android.
8. **Admin page and monthly overviews (built; overviews need the README's setup):**
   - Whoever runs the app is its **app admin**, marked in the database and not from the app. They see how much it is used and
     stored, invite by email address or code, send reset links and delete accounts. They never see what anybody spends.
   - Everybody can have a month emailed to themselves as a PDF: their own money, a household's, or for the app admin the whole
     app. The database does the sums; AI only writes a few sentences, and any with a number that is not in the report is dropped.
9. **Release (partly built):**
   - Built: password reset, account deletion, privacy, terms, refund, cookie and contact pages, sign-up consents, the
     storage notice, the app's own icons, and the settings for Android, iPhone and web builds.
   - Still to do, with your own accounts and the [README](../README.md): business details, Supabase, the web address,
     the Android and iPhone builds, and testing on real phones.
