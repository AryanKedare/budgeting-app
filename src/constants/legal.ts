import { business, minimumAge } from './business.ts';

/**
 * The public pages about privacy and terms. They describe what the app really does: when it stores
 * something new or sends data to another company, change them here, and `legalDate` with them.
 * docs/privacy.md lists where each statement comes from.
 */
type Section = { title: string; text: string[] };
type LegalPage = { title: string; intro: string; sections: Section[] };

const who = business.name || '[name of the business]';
const email = business.email || '[contact email]';
const place = business.dataLocation || '[location of the database]';

const deleteSteps =
  'In the app or on this website, sign in and open Your profile > Delete account. It shows what will go and what stays, asks for your password, and deletes the account straight away.';

export const legalPages = {
  privacy: {
    title: 'Privacy policy',
    intro:
      'Household helps people who live together keep track of shared costs. It keeps what you type in and the bills you attach, so that it can do that. There are no ads and no tracking, and your data is not sold.',
    sections: [
      { title: 'Who is responsible', text: [`${who} decides how your data is used. Write to ${email} about anything on this page.`] },
      {
        title: 'What is kept',
        text: [
          'Your account: your email address, a scrambled form of your password, your name, your currency, the invite code you signed up with, and which version of the terms you agreed to.',
          'If somebody asked us to invite you by email address: that address, until you sign up.',
          'What you add: households and trips, shared expenses, payments between you, grocery lists, stock and prices, recurring bills, your own expenses, income, savings and other parts of your budget, notes, and photos or PDFs of bills.',
          'Nicknames of the accounts you pay from, such as "Cash". Never enter account or card numbers; the app refuses names that look like one.',
          'If you turn on notifications: an address that belongs to the app on your phone.',
          'The app does not read your contacts, location, microphone or calendar. It sees a photo only when you take or choose one.',
        ],
      },
      {
        title: 'Who can see it',
        text: [
          'People in a household see what is shared in it, and your name. People you live with can also pick the accounts you share.',
          'Your own expenses, income and budget are only shown to you, not to household admins.',
          `${who} runs the app, and sees on an admin page who has an account: names, email addresses, when each joined and last used it, and in how many households they are. Not what anybody spends. From there, accounts can be invited or deleted, and a link to choose a new password sent.`,
          `${who} also runs the database, so could technically reach what is in it, and only does so to fix a problem, answer a request from you or follow the law.`,
        ],
      },
      {
        title: 'Why it is used',
        text: [
          'To give you the service you signed up for. Without the data under "Your account" there can be no account; everything else is up to you.',
          'With your consent, for scanning a bill, for a monthly overview by email and for notifications. All are off until you use them, and you can stop at any time.',
          'To keep the service safe, for example by limiting how many bills can be scanned, or overviews made, in a day.',
        ],
      },
      {
        title: 'Companies that help run it',
        text: [
          `Supabase stores the database, sign-ins and bills, in ${place}.`,
          'Resend delivers the emails about your account, and the monthly overviews you ask for. It gets your email address and the email itself, with the overview attached.',
          'Vercel delivers this website, and sees your internet address when you visit.',
          'Groq reads a bill when you choose to scan it. For that, it gets the photo and nothing else about you. It may log requests for up to 30 days to look into faults or abuse.',
          'Groq also writes the short text in a monthly overview when you ask for one. It gets the month’s totals, and the names and amounts of categories and budgets. It does not get names of people, titles of expenses, shops, accounts or your email address.',
          'Expo, and then Google or Apple, pass on notifications if you turn them on. They handle the names of the items and bills in them.',
          'Expo also delivers new versions of the phone app. When the app looks for one, Expo gets your internet address, a random number for that copy of the app, its version, and the error if it could not start.',
          'Some of these companies work in other countries, including the United States.',
        ],
      },
      {
        title: 'How long it is kept',
        text: [
          'Until you delete it or your account. Things ticked off a grocery list are deleted after 30 days.',
          'Deleted data can remain in backups for a short time before it is overwritten.',
        ],
      },
      {
        title: 'Delete your data',
        text: [
          deleteSteps,
          `If you cannot sign in, write to ${email} from the address you signed up with.`,
          'Shared expenses stay for the other people in them, with your name and the name of the account you paid from, because their balances depend on them. To leave a different name behind, change it in your profile first.',
        ],
      },
      {
        title: 'Your rights',
        text: [
          `You can see and correct your data in the app. Depending on where you live, you can also ask for a copy, ask for it to be deleted or no longer used, or withdraw consent. Write to ${email}.`,
          'You can complain to the data protection authority where you live. In Ireland that is the Data Protection Commission.',
        ],
      },
      {
        title: 'Children',
        text: [
          `Household is for people of ${minimumAge} and older, and asks you to confirm that when you sign up. If you think somebody younger has an account, write to ${email} and it will be deleted.`,
        ],
      },
      {
        title: 'Emails and notifications',
        text: [
          'The only emails are about your account (confirming your address, choosing a new password, and changes to this policy or the terms that matter) and the monthly overviews you ask for, each sent once. There are no newsletters or advertising, so there is nothing to unsubscribe from.',
          'Notifications can be turned off under Groceries > Notifications, or in your phone’s settings.',
        ],
      },
      { title: 'Changes', text: ['If this policy changes, the date at the top changes with it. We email you beforehand about changes that matter.'] },
    ],
  },
  terms: {
    title: 'Terms of use',
    intro: `These are the terms between you and ${who} for using Household, on phones and on the web.`,
    sections: [
      { title: 'Who can use it', text: [`You need an invitation, and have to be ${minimumAge} or older. Give a real email address, keep your password to yourself, and use only your own account.`] },
      {
        title: 'What it does',
        text: [
          'Household keeps records and works out who owes what. It never moves money: people pay each other outside the app and record it here.',
          'It is not financial, tax or legal advice. Check amounts before you pay, above all those read from a photo, which can contain mistakes. The text in a monthly overview is written by AI and can be wrong too; the numbers beside it are what you recorded.',
        ],
      },
      {
        title: 'What you add',
        text: [
          'It stays yours. You let us store it and show it to the people in your households, which is all we do with it.',
          'Only add things that you may share, and nothing unlawful. Do not try to reach other people’s data or disturb the service.',
        ],
      },
      { title: 'Households', text: ['Admins of a household can change or delete anything shared in it, and remove people. Agree between yourselves who that should be.'] },
      { title: 'Price', text: ['Household is free. If that ever changes, nothing is charged unless you agree to it first.'] },
      {
        title: 'Ending',
        text: [
          `You can stop at any time. ${deleteSteps}`,
          'We can close an account that breaks these terms, and will say why unless the law forbids it. If the service ends, you will be told in time to save what you need.',
        ],
      },
      {
        title: 'If something goes wrong',
        text: [
          'We take care, but cannot promise that the service always works or is free of mistakes. Keep your own copy of bills you may need later.',
          'Nothing here limits rights that the law gives you as a consumer, or our responsibility where the law does not allow it to be limited.',
        ],
      },
      {
        title: 'Law and changes',
        text: [
          `The law of ${business.country || '[country]'} applies, along with the consumer protection of the country you live in.`,
          'If these terms change in a way that matters, we email you beforehand. If you do not agree, you can delete your account.',
        ],
      },
    ],
  },
  refunds: {
    title: 'Refund policy',
    intro: 'Household is free, so there is nothing to refund.',
    sections: [
      { title: 'Payments to us', text: ['There are no purchases, subscriptions or fees, and the app never asks for card details. If you were asked to pay for Household, it was not by us. Please tell us.'] },
      {
        title: 'Payments between people',
        text: ['Money that people pay each other to settle up does not pass through Household, so it cannot be returned by us. Ask the person you paid. A payment recorded by mistake can be removed under Settle up.'],
      },
      { title: 'If that changes', text: ['If something paid is ever added, this page will explain refunds before anybody can buy it.'] },
    ],
  },
  cookies: {
    title: 'Cookie policy',
    intro: 'Household uses no advertising or tracking cookies. It only stores what it needs to work, so there is nothing to accept or refuse.',
    sections: [
      {
        title: 'What is stored in your browser',
        text: [
          'Your sign-in, when you last used Household, and whether you chose to stay signed in. All of it is removed when you sign out.',
          'That you have closed the notice about storage, and that you chose "Not now" for notifications.',
          'This is kept in your browser’s local storage, which does the same job as cookies. The app on your phone keeps the same things on the phone.',
        ],
      },
      {
        title: 'Other companies',
        text: ['Household loads nothing from advertisers, social networks or analytics services. Opening an attached bill shows it from Supabase, whose network may set a short-lived security cookie.'],
      },
      { title: 'Your choices', text: ['You can clear this storage in your browser’s settings. You will then have to sign in again.'] },
    ],
  },
  'delete-data': {
    title: 'Delete your data',
    intro: 'You can delete your Household account and the data in it yourself, at any time.',
    sections: [
      { title: 'How', text: [deleteSteps, `If you cannot sign in, write to ${email} from the address you signed up with.`] },
      {
        title: 'What is deleted',
        text: [
          'Your sign-in, profile, accounts, notification settings, own expenses, income, budget, and the bills attached to them.',
          'Households and trips that nobody else is in, with everything in them.',
        ],
      },
      {
        title: 'What stays',
        text: ['Shared expenses and payments, for the other people in them, with your name and the name of the account you paid from. To leave a different name behind, change it in your profile first.'],
      },
      { title: 'Without deleting your account', text: ['You can delete single expenses, bills and accounts where you added them, and leave a household in its settings.'] },
    ],
  },
  contact: {
    title: 'Contact',
    intro: 'Household is run by:',
    sections: [
      { title: 'Business', text: [who, business.address || '[address]', business.country || '[country]'] },
      { title: 'Email', text: [email] },
    ],
  },
} satisfies Record<string, LegalPage>;

export type LegalName = keyof typeof legalPages;
export const legalNames = Object.keys(legalPages) as LegalName[];
export const legalPage = (name: string): LegalPage | undefined =>
  Object.hasOwn(legalPages, name) ? legalPages[name as LegalName] : undefined;
