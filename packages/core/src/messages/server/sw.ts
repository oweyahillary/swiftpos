/**
 * Every server word in Kiswahili (multilingual phase 5): the refusals a screen says by code (errors.sw.ts), the client's
 * emails and notifications (part A). Spread into ../sw.ts. Each part appends only its own spread.
 */
import type { MessageEntry } from '../../i18n';
import type { ServerKey } from '../../words/server/index';
import { SW_SERVER_ERRORS } from './errors.sw';
import { SW_SERVER_NOTICES } from './notices.sw';   // part A
import { SW_SERVER_SCREEN } from './screen.sw';   // part C

export const SW_SERVER: Readonly<Record<ServerKey, MessageEntry>> = {
  ...SW_SERVER_ERRORS,
  ...SW_SERVER_NOTICES,   // part A
  ...SW_SERVER_SCREEN,   // part C
};
