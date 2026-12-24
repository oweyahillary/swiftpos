/**
 * office.daily.parts — the small shared pieces of the web back office: the search (Cmd-K), the branch picker, the error
 * screen, the Excel button, the release line, the paused and trial notices, the confirm box, "View more", the toast.
 * English here; Arabic and Kiswahili in messages/office/daily.{ar,sw}.ts.
 */
import { defineWords } from '../../define';

export const DAILY_PARTS_WORDS = defineWords('office.daily.parts', {
  // CommandPalette
  searchDashboard: 'Search the dashboard',
  searchPlaceholder: 'Search pages, reports and settings…',
  esc: 'Esc',
  nothingMatches: 'Nothing matches “{query}”.',
  typeToSearch: 'Type to search.',
  results: 'Results',
  moveOpen: '↑↓ to move · ↵ to open',
  resultsN: { one: '{count} result', other: '{count} results' },
  // BranchSelector / BranchPicker
  noBranches: 'No branches',
  allMyBranches: 'All my branches ({count})',
  // ErrorBoundary
  loadingLatest: 'Loading the latest version…',
  somethingWentWrong: 'Something went wrong',
  unexpectedError: 'An unexpected error occurred. Your data is safe — please reload to continue.',
  reloadPage: 'Reload page',
  // DownloadExcelButton
  nothingToDownload: 'Nothing to download for this period',
  downloadHint: 'Download what this tab shows as an Excel workbook',
  downloadFailed: 'Download failed',
  preparing: 'Preparing…',
  downloadExcel: '↓ Download Excel',
  // ReleaseBadge
  websiteBuilt: 'Website built {time} from {ref}',
  cloudRelease: 'cloud {release}',
  notSameRelease: ' — not the same release as this website',
  // CloudPausedScreen
  pausedTitle: 'Your ZapTill cloud access is paused',
  pausedBody: 'Call 0717 675 635 to renew.',
  branchPausedTitle: 'This branch\'s cloud access is paused',
  trialEndedTitle: 'Your cloud trial has ended',
  trialEndedBody: 'Your one-month cloud trial is over. Call ZapTill on 0717 675 635 to keep the web dashboard. Your points of sale keep working as before.',
  callUs: 'Call 0717 675 635',
  signOut: 'Sign out',
  // CloudTrialNotice
  trialEndsOn: 'Your cloud trial ends on {date} — contact ZapTill to keep the dashboard.',
  trialEndedOn: 'Your cloud trial ended on {date}. Reports stay open for a few more days — contact ZapTill to keep the dashboard.',
  // ConfirmModal
  working: 'Working…',
  // EmailAlertsSection
  couldNotSaveChange: 'Could not save that change.',
  loadingEmailAlerts: 'Loading email alerts…',
  noEmailAlerts: 'No email alerts — this person sees none of the reports an alert is based on.',
  // RowMore
  viewLess: 'View less',
  viewMore: 'View more',
  // Toast
  dismiss: 'Dismiss',
});
