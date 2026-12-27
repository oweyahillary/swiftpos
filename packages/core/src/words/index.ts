/**
 * Every screen word list (define.ts). A list missing here is a list no language has to translate — the CI test
 * (tests/i18n-screens.test.mjs) refuses a defineWords call that is not registered.
 *
 * Screens import their own list directly (@zaptill/core/words/<name>); this index is for the type of the other languages'
 * catalogues, the tests and the translation tooling.
 */
import type { KeysOf, WordSet } from './define';
import { PAY_PARTS_WORDS } from './payParts';
import { CUSTOMER_WORDS } from './customer';
import { FUEL_WORDS } from './fuel';
import { CATEGORY_WORDS } from './categories';
import { PAGER_WORDS } from './pager';
import { PAY_WORDS } from './payment';
import { TERMS_WORDS } from './terms';
import { WEB_SALE_WORDS } from './saleWeb';
import { SALE_WORDS } from './sale';
import { SHIFT_WORDS } from './shift';
import { DIALOG_WORDS } from './dialogs';
import { SIGNIN_WORDS } from './signin';
import { ORDER_WORDS } from './orders';
import { MPESA_WORDS } from './mpesa';
import { SHOP_WORDS } from './shop';
import { TABLET_WORDS } from './tablet';
import { DEVICE_WORDS } from './device';

export const ALL_WORD_SETS: readonly WordSet[] = [PAY_PARTS_WORDS, CUSTOMER_WORDS, FUEL_WORDS, CATEGORY_WORDS, PAGER_WORDS, PAY_WORDS, TERMS_WORDS, WEB_SALE_WORDS, SALE_WORDS, SHIFT_WORDS, DIALOG_WORDS, SIGNIN_WORDS, ORDER_WORDS, MPESA_WORDS, SHOP_WORDS, TABLET_WORDS, DEVICE_WORDS];

/** Every screen key, as the other languages' catalogues write them. */
export type ScreenKey =
  | KeysOf<typeof PAY_PARTS_WORDS>
  | KeysOf<typeof CUSTOMER_WORDS>
  | KeysOf<typeof FUEL_WORDS>
  | KeysOf<typeof CATEGORY_WORDS>
  | KeysOf<typeof PAGER_WORDS>
  | KeysOf<typeof PAY_WORDS>
  | KeysOf<typeof TERMS_WORDS>
  | KeysOf<typeof WEB_SALE_WORDS>
  | KeysOf<typeof SALE_WORDS>
  | KeysOf<typeof SHIFT_WORDS>
  | KeysOf<typeof DIALOG_WORDS>
  | KeysOf<typeof SIGNIN_WORDS>
  | KeysOf<typeof ORDER_WORDS>
  | KeysOf<typeof MPESA_WORDS>
  | KeysOf<typeof SHOP_WORDS>
  | KeysOf<typeof TABLET_WORDS>
  | KeysOf<typeof DEVICE_WORDS>;

export type { KeysOf };
