/** office.reports.turnover — Table turnover (/dashboard/turnover, TableTurnoverPage.tsx): live dwell time and average turnover per table. English here; Arabic and Kiswahili in messages/office/reports.{ar,sw}.ts. */
import { defineWords } from '../../define';

export const REPORTS_TURNOVER_WORDS = defineWords('office.reports.turnover', {
  couldNotLoadTables: 'Could not load the tables.',
  couldNotLoadReport: 'Could not load the turnover report.',
  pickBranch: 'Select a specific branch to see table turnover.',
  title: 'Table Turnover',
  intro: 'Live dwell time and average turnover per table.',
  liveTables: 'Live tables',
  turnoverReport: 'Turnover report',
  noOccupied: 'No occupied dine-in tables right now.',
  flagged: 'Tables seated longer than {minutes} min are flagged.',
  tableN: 'Table {table}',
  order: 'Order',
  over: '● Over',
  covers: { one: '{count} cover', other: '{count} covers' },
  noCompleted: 'No completed dine-in orders in range.',
  table: 'Table',
  coversServed: 'Covers served',
  avgTurnover: 'Avg turnover',
  hm: '{h}h {m}m',
  m: '{m}m',
});
