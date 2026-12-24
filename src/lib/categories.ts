import { unwrap } from '@/lib/households';
import { supabase } from '@/lib/supabase';

/** `parent` is null for a group such as "Home bills", and set for what is inside it. */
export type Category = { id: string; parent: string | null; name: string; icon: string | null; itemized: boolean };

export const listCategories = (household: string) =>
  unwrap<Category[]>(supabase.rpc('household_categories', { target_household: household }));

export const addCategory = (household: string, name: string, parent: string | null) =>
  unwrap<string>(supabase.rpc('add_category', { target_household: household, name, parent }));

// Admin only; the database enforces this.
export const renameCategory = (id: string, name: string) =>
  unwrap<null>(supabase.rpc('rename_category', { target_category: id, name }));
export const removeCategory = (id: string) => unwrap<null>(supabase.rpc('remove_category', { target_category: id }));

export const groupsOf = (all: Category[]) => all.filter((c) => c.parent === null);
export const insideOf = (all: Category[], group: string) => all.filter((c) => c.parent === group);

/** The category, its group, and an icon name for it, or undefined if there is none. */
export function findCategory(all: Category[], id: string | null | undefined) {
  const category = all.find((c) => c.id === id);
  if (!category) return undefined;
  const group = all.find((c) => c.id === category.parent) ?? category;
  return {
    ...category,
    group,
    icon: category.icon ?? group.icon,
    fullName: group === category ? category.name : `${group.name}: ${category.name}`,
  };
}
