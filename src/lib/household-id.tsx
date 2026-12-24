import { createContext, use } from 'react';

/**
 * Which household the pages of a household's tabs are about. They must not read it from their own
 * address: a phone's tab bar opens a tab by its name alone, so the address there has no household in it.
 */
export const HouseholdId = createContext<string | null>(null);

export function useHouseholdId(): string {
  const id = use(HouseholdId);
  if (id === null) throw new Error('useHouseholdId is only for pages inside household/[id]');
  return id;
}
