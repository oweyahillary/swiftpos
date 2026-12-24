/**
 * Every server word in Arabic (multilingual phase 5): the refusals a screen says by code (errors.ar.ts), the client's
 * emails and notifications (part A). Spread into ../ar.ts. Each part appends only its own spread.
 */
import type { MessageEntry } from '../../i18n';
import type { ServerKey } from '../../words/server/index';
import { AR_SERVER_ERRORS } from './errors.ar';
import { AR_SERVER_NOTICES } from './notices.ar';   // part A
import { AR_SERVER_SCREEN } from './screen.ar';   // part C

export const AR_SERVER: Readonly<Record<ServerKey, MessageEntry>> = {
  ...AR_SERVER_ERRORS,
  ...AR_SERVER_NOTICES,   // part A
  ...AR_SERVER_SCREEN,   // part C
};
