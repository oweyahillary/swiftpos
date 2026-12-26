/** office.daily.when — how long ago and how long for, on the dashboard's screens (lib/format.ts relative, elapsed): the bell, devices, attendance devices, open drawers. English here; Arabic and Kiswahili (drafts for the client's reviewers) in messages/office/daily.{ar,sw}.ts. */
import { defineWords } from '../../define';

export const DAILY_WHEN_WORDS = defineWords('office.daily.when', {
  justNow: 'just now',
  minsAgo: '{m}m ago',
  hoursAgo: '{h}h ago',
  hoursMinsAgo: '{h}h {m}m ago',
  yesterday: 'yesterday',
  daysAgo: '{d}d ago',
  mins: '{m}m',
  hoursMins: '{h}h {m}m',
});
