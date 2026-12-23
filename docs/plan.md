# Household app plan

One Expo codebase for Android, iPhone and the web (public website and web app).
Supabase provides login, database, bill photos and scheduled jobs. Vercel hosts the web version.

## Decisions

- **Admin:** whoever creates a household is its admin, with every power inside it, including editing
  any shared entry. There can be several admins, and never none. Admins cannot see personal expenses.
- **Several households:** a person can belong to many, with a separate role in each.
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
- **Accounts** are nicknames ("HDFC card"), never account numbers.

## Phases

1. **Households (built):** login, households, admin and member roles, invites, personal currency,
   website, big-screen layout.
2. **Expenses and splitting:** items, item and bill discounts, tax, tip, payers, paid-from account,
   bill photos, balances, settling up. Must lock the household currency once expenses exist.
3. **Restaurant and household bills:** item-level restaurant bills, utilities, categories and
   subcategories, recurring bills.
4. **Groceries**
   - Grocery bills with who bought each item, who shares it, and **which store it came from**.
   - Items and stock at home, for example packets of rice.
   - **Store price list:** each item keeps a price per store, such as rice at 2.50/kg in one store
     and 2.25/kg in another, cheapest first, with the date and past prices. Prices can be added by
     hand, and update when a grocery bill is recorded.
5. **Grocery list and notifications:** anyone adds items; the household is notified straight away,
   after a delay, or at a set time such as 9 am the next day. Set per household; each person can
   mute or change their own. Android first.
6. **Personal budgets and reports:** private expenses, budgets, and a monthly report of personal
   plus household spending. Charts use the space on big screens.
7. **Release:** password reset, account deletion, testing on real phones, installable Android build,
   iPhone build, web hosting.
