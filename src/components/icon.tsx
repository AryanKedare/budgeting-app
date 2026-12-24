import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { useWindowDimensions } from 'react-native';

import type { Tone } from '@/constants/palette';

type Names = Extract<SymbolViewProps['name'], object>;
type Material = NonNullable<Names['android']>;
const symbol = (ios: NonNullable<Names['ios']>, material: Material): Names => ({ ios, android: material, web: material });

/** Apple's symbols on iPhone, Google's everywhere else. */
const symbols = {
  add: symbol('plus', 'add'),
  admin: symbol('person.badge.key', 'admin_panel_settings'),
  back: symbol('chevron.backward', 'arrow_back'),
  bills: symbol('calendar', 'event_repeat'),
  calendar: symbol('calendar', 'calendar_today'),
  camera: symbol('camera', 'photo_camera'),
  check: symbol('checkmark', 'check'),
  chevron: symbol('chevron.forward', 'chevron_right'),
  attachment: symbol('paperclip', 'attach_file'),
  earlier: symbol('chevron.backward', 'chevron_left'),
  expenses: symbol('list.bullet.rectangle', 'receipt_long'),
  households: symbol('square.grid.2x2', 'grid_view'),
  join: symbol('person.badge.plus', 'group_add'),
  money: symbol('wallet.pass', 'account_balance_wallet'),
  notifications: symbol('bell', 'notifications'),
  photo: symbol('photo', 'image'),
  profile: symbol('person.crop.circle', 'account_circle'),
  signOut: symbol('rectangle.portrait.and.arrow.right', 'logout'),
  settle: symbol('arrow.left.arrow.right', 'swap_horiz'),
  store: symbol('storefront', 'storefront'),
  income: symbol('arrow.down.circle', 'arrow_circle_down'),

  // Categories: these names are stored in the database.
  home: symbol('house', 'home'),
  groceries: symbol('cart', 'shopping_cart'),
  restaurant: symbol('fork.knife', 'restaurant'),
  transport: symbol('bus', 'directions_bus'),
  repairs: symbol('hammer', 'handyman'),
  fun: symbol('ticket', 'confirmation_number'),
  other: symbol('tag', 'sell'),
  rent: symbol('key', 'key'),
  electricity: symbol('bolt', 'bolt'),
  wifi: symbol('wifi', 'wifi'),
  water: symbol('drop', 'water_drop'),
  gas: symbol('flame', 'local_fire_department'),
  phone: symbol('phone', 'call'),
  insurance: symbol('shield', 'shield'),
  subscriptions: symbol('play.rectangle', 'subscriptions'),
  takeaway: symbol('takeoutbag.and.cup.and.straw', 'takeout_dining'),
  coffee: symbol('cup.and.saucer', 'local_cafe'),
  fuel: symbol('fuelpump', 'local_gas_station'),
  parking: symbol('parkingsign', 'local_parking'),
  furniture: symbol('sofa', 'chair'),
  cleaning: symbol('sparkles', 'cleaning_services'),
  shopping: symbol('bag', 'shopping_bag'),
  health: symbol('cross.case', 'medical_services'),
  travel: symbol('airplane', 'flight'),
  savings: symbol('banknote', 'savings'),
  mortgage: symbol('building.columns', 'account_balance'),
  investments: symbol('chart.line.uptrend.xyaxis', 'trending_up'),
};

export type IconName = keyof typeof symbols;
/** The same kind of thing has the same colour everywhere. What is not here, such as "add", stays quiet. */
export const toneOf: { [name in IconName]?: Tone } = {
  groceries: 'mint', shopping: 'mint', store: 'mint', income: 'mint', investments: 'mint',
  restaurant: 'coral', takeaway: 'coral', coffee: 'coral', health: 'coral',
  travel: 'stage', transport: 'stage', fuel: 'stage', parking: 'stage',
  home: 'sky', furniture: 'sky', cleaning: 'sky', repairs: 'sky', water: 'sky', expenses: 'sky', mortgage: 'sky',
  rent: 'sun', electricity: 'sun', gas: 'sun', money: 'sun', savings: 'sun',
  bills: 'lilac', wifi: 'lilac', phone: 'lilac', insurance: 'lilac', subscriptions: 'lilac', fun: 'lilac',
};
/** For Apple's own controls, which take a symbol's name instead of a picture. */
export const sfSymbol = (name: IconName) => symbols[name].ios!;
export const isIcon = (name: string | null | undefined): name is IconName => Boolean(name && name in symbols);

/** Decoration beside a label: screen readers skip it. */
export function Icon({ name, size = 22, color }: { name: IconName; size?: number; color: string }) {
  // Grows with the reader's text size, up to a point where rows would break.
  const scaled = Math.round(size * Math.min(useWindowDimensions().fontScale, 1.6));
  return (
    <SymbolView name={symbols[name]} size={scaled} tintColor={color} aria-hidden importantForAccessibility="no" />
  );
}
