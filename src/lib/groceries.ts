import { unwrap } from '@/lib/households';
import { compare, type Decimal } from '@/lib/money';
import { supabase } from '@/lib/supabase';
import { comparePriced, type Priced, type Unit } from '@/lib/units';

export type Store = { id: string; name: string; createdBy: string | null };
/** What a store last asked, for the whole `quantity`. */
export type StorePrice = Priced & { store: string; on: string };
export type Product = {
  id: string;
  name: string;
  unit: Unit;
  stock: Decimal;
  createdBy: string | null;
  /** The latest price of each store. */
  prices: StorePrice[];
};
export type Groceries = {
  stores: Store[];
  products: Product[];
  /** How items were written on past bills, in small letters, with what they turned out to be. */
  known: { name: string; product: string; quantity: Decimal | null }[];
};
export type PastPrice = Priced & {
  store: string | null;
  discount: Decimal;
  on: string;
  /** Set when it comes from a bill. */
  expense: string | null;
  boughtBy: string | null;
  /** Set when somebody added it by hand. */
  id: string | null;
  createdBy: string | null;
};

/** `by` added it, or got it once it is ticked off. */
export type ListItem = { id: string; name: string; amount: string; by: string | null; at: string };
export type GroceryList = { open: ListItem[]; got: ListItem[] };

export const getGroceries = (household: string) =>
  unwrap<Groceries>(supabase.rpc('household_groceries', { target_household: household }));
export const getHistory = (product: string) =>
  unwrap<PastPrice[]>(supabase.rpc('product_history', { target_product: product }));

// Whoever added a store, item or price can change it, and so can an admin. The database enforces this.

export const addStore = (household: string, name: string) =>
  unwrap<string>(supabase.rpc('add_store', { target_household: household, name }));
export const renameStore = (id: string, name: string) =>
  unwrap<null>(supabase.rpc('rename_store', { target_store: id, name }));
export const removeStore = (id: string) => unwrap<null>(supabase.rpc('remove_store', { target_store: id }));

export const addProduct = (household: string, name: string, unit: Unit, stock: Decimal) =>
  unwrap<string>(supabase.rpc('add_product', { target_household: household, name, unit, stock }));
export const editProduct = (id: string, name: string, unit: Unit) =>
  unwrap<null>(supabase.rpc('edit_product', { target_product: id, name, unit }));
export const removeProduct = (id: string) => unwrap<null>(supabase.rpc('remove_product', { target_product: id }));

export const setStock = (id: string, amount: Decimal) =>
  unwrap<null>(supabase.rpc('set_stock', { target_product: id, amount }));
export const takeFromStock = (id: string, amount: Decimal) =>
  unwrap<null>(supabase.rpc('use_stock', { target_product: id, amount }));

/** `id` is chosen by the caller, so tapping Save again after a lost reply cannot add a copy. */
export const addPrice = (id: string, product: string, p: StorePrice) =>
  unwrap<null>(
    supabase.rpc('add_price', {
      target_product: product,
      price_id: id,
      store: p.store,
      price: p.price,
      quantity: p.quantity,
      seen_on: p.on,
    }),
  );
export const removePrice = (id: string) => unwrap<null>(supabase.rpc('remove_price', { target_price: id }));

export const cheapestFirst = (prices: StorePrice[]) => [...prices].sort(comparePriced);

// The grocery list: everybody in the household can change all of it.

export const getList = (household: string) =>
  unwrap<GroceryList>(supabase.rpc('household_list', { target_household: household }));
/** `id` is chosen by the caller, for the same reason as above. */
export const addToList = (household: string, id: string, name: string, amount: string) =>
  unwrap<null>(supabase.rpc('add_to_list', { target_household: household, item_id: id, name, amount }));
export const editListItem = (id: string, name: string, amount: string) =>
  unwrap<null>(supabase.rpc('edit_list_item', { target_item: id, name, amount }));
export const setGot = (id: string, got: boolean) => unwrap<null>(supabase.rpc('set_got', { target_item: id, got }));
export const removeFromList = (id: string) => unwrap<null>(supabase.rpc('remove_from_list', { target_item: id }));

const plain = (name: string) => name.trim().toLowerCase();

/** The item with this name, or the one a past bill had under this name. */
export function matchProduct({ products, known }: Groceries, name: string): Product | undefined {
  const wanted = plain(name);
  if (!wanted) return undefined;
  const id = known.find((k) => k.name === wanted)?.product;
  return products.find((p) => plain(p.name) === wanted) ?? products.find((p) => p.id === id);
}

/** Items that could be meant: "Basmati rice 5kg" suggests Rice, and "ric" does too. */
export function suggestProducts({ products }: Groceries, name: string): Product[] {
  const wanted = plain(name);
  if (wanted.length < 2) return [];
  return products.filter((p) => plain(p.name).includes(wanted) || wanted.includes(plain(p.name))).slice(0, 3);
}

/** Items to offer for the list: those that match what is typed or, before that, those that ran out. */
export function suggestForList(products: Product[], open: ListItem[], typed: string): Product[] {
  const wanted = plain(typed);
  const listed = new Set(open.map((i) => plain(i.name)));
  return products
    .filter((p) => !listed.has(plain(p.name)))
    .filter((p) => (wanted ? plain(p.name).includes(wanted) : compare(p.stock, '0') <= 0))
    .slice(0, 5);
}

/** The store a scanned bill came from, if its name is one the household knows. */
export function matchStore({ stores }: Groceries, name: string): Store | undefined {
  const wanted = plain(name);
  return stores.find((s) => plain(s.name) === wanted) ?? stores.find((s) => wanted.split(/[^\p{L}\p{N}]+/u).includes(plain(s.name)));
}
