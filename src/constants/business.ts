/**
 * Who runs this app. Shown on the contact, privacy and terms pages, which say that they are unfinished
 * until every line is filled in. All of it is public.
 */
export const business = {
  /** The company, or your full name if there is none. */
  name: 'Aryan Kedare',
  address: '',
  /** Whose law the terms follow, such as "Germany". */
  country: 'Ireland',
  email: 'aryankedare@aryanprojects.live',
  /** Where the Supabase project keeps its data, such as "Frankfurt, Germany". */
  dataLocation: 'Stockholm, Sweden',
};

export const businessKnown = Object.values(business).every(Boolean);

/** You have to be this old to have an account. In some countries, such as India, anybody younger needs a parent's consent. */
export const minimumAge = 18;

/** When the pages in legal.ts last changed. Whoever signs up agrees to the terms of this date. */
export const legalDate = '2026-12-24';
