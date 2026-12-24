/**
 * DownloadExcelButton — "Download Excel" on a report tab (A467). Saves exactly what the tab shows for the chosen
 * period and branch (see lib/reportDownload.ts). Disabled while the tab loads, while the file is being made, or when
 * the tab has nothing to download. Works on a phone: the browser saves the .xlsx like any download.
 */
import { useState } from 'react';
import { useWords } from '@zaptill/ui/i18n';
import { DAILY_PARTS_WORDS } from '@zaptill/core/words/office/daily/parts';
import { downloadReport, reportIsEmpty, type ReportDownloadInput } from '../lib/reportDownload';

export default function DownloadExcelButton({ input, loading = false }: { input: ReportDownloadInput | null; loading?: boolean }) {
  const [busy, setBusy] = useState(false);
  const w = useWords(DAILY_PARTS_WORDS);
  const empty = !input || reportIsEmpty(input.sheets);
  return (
    <button type="button" data-testid="report-download"
      disabled={loading || busy || empty}
      title={empty ? w('nothingToDownload') : w('downloadHint')}
      onClick={async () => {
        if (!input) return;
        setBusy(true);
        try { await downloadReport(input); }
        catch (e: any) { alert(e?.message ?? w('downloadFailed')); }
        finally { setBusy(false); }
      }}
      className="flex-shrink-0 whitespace-nowrap text-xs font-medium px-3 py-1.5 rounded-lg bg-swift-strong hover:bg-swift-deep disabled:opacity-50 disabled:cursor-not-allowed text-white transition-colors">
      {busy && <span className="spin-dot" aria-hidden />}
      {busy ? w('preparing') : w('downloadExcel')}
    </button>
  );
}
