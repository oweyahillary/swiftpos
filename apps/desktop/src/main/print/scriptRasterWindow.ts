/**
 * scriptRasterWindow — where the desktop DRAWS a printout's Arabic lines (docs/SCOPE-MULTILINGUAL.md §5.3).
 *
 * The main process prints, and it has no canvas. A thermal printer cannot print Arabic from its own font, so those
 * lines are drawn by Chromium's text engine (it joins Arabic letters and lays them right to left, with the fonts Windows
 * carries) in ONE hidden, sandboxed window that loads nothing but an empty page — then sent to the printer as images
 * (shared/printing scriptRaster.ts; the same drawing code the web POS runs in its own page).
 *
 * The window is made the first time a printout needs it and closed after IDLE_MS without use: a till printing only
 * English never makes one. A window that fails, hangs or crashes is dropped and the NEXT printout makes a new one;
 * the printout that met the failure prints in English (printWorker.ts) — a ticket is never lost to drawing.
 */
import { app, BrowserWindow } from 'electron';
import { SCRIPT_RASTER_SOURCE, type ScriptRequest, type ScriptResult } from '@swiftpos/printing';

/** Closed after this long unused. */
const IDLE_MS = 5 * 60_000;
/** One printout's lines: a receipt is ~40 lines, drawn in well under a second; this is for a window that hangs. */
const DRAW_TIMEOUT_MS = 8_000;
const LOAD_TIMEOUT_MS = 15_000;
const BLANK_PAGE = 'data:text/html;charset=utf-8,' + encodeURIComponent('<!doctype html><meta charset="utf-8"><title>ZapTill print</title>');

let ready: Promise<BrowserWindow> | null = null;
let current: BrowserWindow | null = null;
let idleTimer: NodeJS.Timeout | null = null;

function drop(win: BrowserWindow | null = current): void {
  ready = null;
  if (idleTimer) { clearTimeout(idleTimer); idleTimer = null; }
  if (win === current) current = null;
  try { if (win && !win.isDestroyed()) win.destroy(); } catch { /* already gone */ }
}

/**
 * This window never keeps the app open: when every OTHER window has closed it closes too, so 'window-all-closed' (and
 * the till's quit rule there — index.ts) runs exactly as it did before printouts could be drawn. And a real quit closes it.
 */
let watching = false;
function stepAsideWhenAlone(): void {
  if (watching) return;
  watching = true;
  const check = () => setImmediate(() => {
    if (!current) return;
    const others = BrowserWindow.getAllWindows().filter((w) => w !== current && !w.isDestroyed());
    if (others.length === 0) drop();
  });
  for (const w of BrowserWindow.getAllWindows()) w.on('closed', check);
  app.on('browser-window-created', (_e, w) => { if (w !== current) w.on('closed', check); });
  app.on('before-quit', () => drop());
}

function windowReady(): Promise<BrowserWindow> {
  if (ready) return ready;
  stepAsideWhenAlone();
  ready = new Promise<BrowserWindow>((resolve, reject) => {
    const win = new BrowserWindow({
      show: false, width: 600, height: 200, skipTaskbar: true, focusable: false,
      webPreferences: { sandbox: true, nodeIntegration: false, contextIsolation: true, javascript: true, backgroundThrottling: false },
    });
    current = win;
    const timer = setTimeout(() => { drop(win); reject(new Error('the print drawing window did not load')); }, LOAD_TIMEOUT_MS);
    win.webContents.once('did-finish-load', () => { clearTimeout(timer); resolve(win); });
    win.webContents.once('render-process-gone', () => { clearTimeout(timer); drop(win); reject(new Error('the print drawing window stopped')); });
    win.on('closed', () => { if (current === win) { current = null; ready = null; } });
    win.loadURL(BLANK_PAGE).catch((err) => { clearTimeout(timer); drop(win); reject(err); });
  });
  return ready;
}

function touch(win: BrowserWindow): void {
  if (idleTimer) clearTimeout(idleTimer);
  idleTimer = setTimeout(() => drop(win), IDLE_MS);
}

/** Draws the lines; rejects (and drops the window) on any failure — the caller then prints the printout in English. */
export async function drawScriptLinesInWindow(requests: ScriptRequest[]): Promise<ScriptResult[]> {
  if (!requests.length) return [];
  const win = await windowReady();
  touch(win);
  // The requests are plain data (strings, numbers); JSON.stringify makes them a literal, so no printed text is ever
  // evaluated as code. The function is shared/printing's own drawScriptLines, as source.
  const script = `(${SCRIPT_RASTER_SOURCE})(${JSON.stringify(requests)})`;
  let timer: NodeJS.Timeout | null = null;
  try {
    return await Promise.race([
      win.webContents.executeJavaScript(script, true) as Promise<ScriptResult[]>,
      new Promise<never>((_r, reject) => { timer = setTimeout(() => reject(new Error('drawing the printout timed out')), DRAW_TIMEOUT_MS); }),
    ]);
  } catch (err) {
    drop(win);
    throw err;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** For the app's quit path. */
export function closeScriptRasterWindow(): void {
  drop();
}
