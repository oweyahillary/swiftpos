/**
 * office/setup — the back office's setup area, its word lists (multilingual phase 4, docs/SCOPE-MULTILINGUAL.md §5.4):
 * Payments and M-Pesa, eTIMS, the business-type settings (petrol, restaurant, parking, minimart), webhooks, report emails,
 * loss alerts, void and refund rules, platform prices, Branches, Fleet, Help (web and desktop) and the desktop's Settings panel and its sub-panels (voids and refunds, M-Pesa, categories, on-screen
 * keyboard, payment methods) and customer screen.
 *
 * One file per screen (or per few small screens) beside this index: `export const X_WORDS = defineWords('office.setup.<screen>', {…})`,
 * listed in SETUP_SETS below. Arabic and Kiswahili in messages/office/setup.{ar,sw}.ts, typed by SetupKey, so the compiler
 * refuses a missing or unknown word. tests/i18n-office.test.mjs checks registration, plurals and placeholders.
 */
import type { KeysOf, WordSet } from '../../define';
import { SETUP_FLEET_WORDS } from './fleet';
import { SETUP_HELP_WORDS } from './help';
import { SETUP_BRANCHES_WORDS } from './branches';
import { SETUP_PAYMENT_METHODS_WORDS } from './paymentMethods';
import { SETUP_PETROL_WORDS } from './petrol';
import { SETUP_RESTAURANT_WORDS } from './restaurant';
import { SETUP_PARKING_WORDS } from './parking';
import { SETUP_REPORT_SCHEDULER_WORDS } from './reportScheduler';
import { SETUP_WEBHOOKS_WORDS } from './webhooks';
import { SETUP_ETIMS_WORDS } from './etims';
import { SETUP_MPESA_STK_WORDS } from './mpesaStk';
import { SETUP_VOID_REFUND_WORDS } from './voidRefundRules';
import { SETUP_LOSS_ALERTS_WORDS } from './lossAlerts';
import { SETUP_MINIMART_WORDS } from './minimart';
import { SETUP_MPESA_NOTIFY_WORDS } from './mpesaNotifications';
import { SETUP_PLATFORM_PRICES_WORDS } from './platformPrices';
import { SETUP_BRANCH_PAYMENTS_WORDS } from './branchPaymentMethods';
import { SETUP_CUSTOMER_SCREEN_WORDS } from './customerScreen';
import { SETUP_DESKTOP_SETTINGS_WORDS } from './desktopSettings';
import { SETUP_DESKTOP_REVERSAL_WORDS } from './desktopReversal';
import { SETUP_DESKTOP_MPESA_WORDS } from './desktopMpesa';
import { SETUP_DESKTOP_POS_LAYOUT_WORDS } from './desktopPosLayout';
import { SETUP_DESKTOP_PAYMENTS_WORDS } from './desktopPayments';

export const SETUP_SETS = [SETUP_DESKTOP_SETTINGS_WORDS, SETUP_DESKTOP_REVERSAL_WORDS, SETUP_DESKTOP_MPESA_WORDS, SETUP_DESKTOP_POS_LAYOUT_WORDS, SETUP_DESKTOP_PAYMENTS_WORDS, SETUP_CUSTOMER_SCREEN_WORDS, SETUP_BRANCH_PAYMENTS_WORDS, SETUP_PLATFORM_PRICES_WORDS, SETUP_MPESA_NOTIFY_WORDS, SETUP_MINIMART_WORDS, SETUP_LOSS_ALERTS_WORDS, SETUP_VOID_REFUND_WORDS, SETUP_MPESA_STK_WORDS, SETUP_ETIMS_WORDS, SETUP_WEBHOOKS_WORDS, SETUP_REPORT_SCHEDULER_WORDS, SETUP_PARKING_WORDS, SETUP_RESTAURANT_WORDS, SETUP_PETROL_WORDS, SETUP_PAYMENT_METHODS_WORDS, SETUP_BRANCHES_WORDS, SETUP_HELP_WORDS, SETUP_FLEET_WORDS] as const satisfies readonly WordSet[];

/** Every word of this area, as the other languages' catalogues write it. */
export type SetupKey = KeysOf<(typeof SETUP_SETS)[number]>;
