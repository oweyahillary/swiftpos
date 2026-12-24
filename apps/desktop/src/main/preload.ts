import { contextBridge, ipcRenderer } from 'electron';

// All renderer → main communication goes through this bridge.
// The renderer never has direct access to Node.js or Electron internals.
contextBridge.exposeInMainWorld('swiftpos', {
  // sendSync so this stays a plain string on the bridge. npm_package_version is
  // only defined when Electron runs via an npm script, so packaged builds always
  // reported '0.0.1' regardless of the real version — useless when you are
  // trying to tell which build a till in a shop is running.
  version: (() => {
    try { return (ipcRenderer.sendSync('app:version') as string) || 'unknown'; }
    catch { return 'unknown'; }   // never let a version lookup break the bridge
  })(),
  platform: process.platform,

  // A299: forward a renderer-side error string to main so it lands in
  // swiftpos.log. Fire-and-forget; never let logging break the bridge.
  logError: (msg: string) => { try { ipcRenderer.send('log:renderer', msg); } catch { /* ignore */ } },
  // A508: "somebody is using this machine" ({ input: true }, throttled in the renderer to one every 30 s) and the sale
  // screen's busy state ({ busy: { cart, payment } }) — so an update installs on its own only when nobody is there.
  // Fire-and-forget, like logError.
  activity: (p: { input?: boolean; busy?: { cart?: boolean; payment?: boolean } }) => {
    try { ipcRenderer.send('activity:ping', p); } catch { /* ignore */ }
  },

  auth: {
    redeemEnrolment: (business_id: string, code: string) => ipcRenderer.invoke('auth:enrolDevice', { business_id, code }),
    rejoin:     (business_id: string, code: string) => ipcRenderer.invoke('auth:rejoin', { business_id, code }),   // A415
    getSession: ()                                 => ipcRenderer.invoke('auth:getSession'),
    listBranches:      ()                                 => ipcRenderer.invoke('auth:listBranches'),
    verifyPin:         (pin: string, branch_id: string)   => ipcRenderer.invoke('auth:verifyPin', { pin, branch_id }),
    unlock:            (pin: string)                      => ipcRenderer.invoke('auth:unlock', { pin }),   // A446
    getStaffSession:   ()                                 => ipcRenderer.invoke('auth:getStaffSession'),
    clearStaffSession: ()                                 => ipcRenderer.invoke('auth:clearStaffSession'),
    // A490: main stored a fresher permission map for the person signed in (the staff list, a token renewal) — re-read it.
    onPermissionsChanged: (cb: () => void) => {
      const h = () => cb();
      ipcRenderer.on('auth:permissionsChanged', h);
      return () => { ipcRenderer.removeListener('auth:permissionsChanged', h); };
    },
  },

  // A427: a new till finds the branch server on the network and asks to join; the server answers.
  install: {
    findServers: ()            => ipcRenderer.invoke('install:findServers'),
    requestJoin: (url: string, rejoin?: boolean) => ipcRenderer.invoke('install:requestJoin', { url, rejoin: !!rejoin }),
    joinStatus:  ()            => ipcRenderer.invoke('install:joinStatus'),
    // A519: is this terminal code free at the branch (the cloud, else the branch server's answer)? And the next free one.
    checkTerminalCode: (code: string, branch_id?: string) => ipcRenderer.invoke('install:checkTerminalCode', { code, branch_id }),
  },
  serverJoin: {
    requests: ()                            => ipcRenderer.invoke('node:joinRequests'),
    answer:   (id: string, allow: boolean)  => ipcRenderer.invoke('node:answerJoin', { id, allow }),
    tillVersions: ()                        => ipcRenderer.invoke('node:tillVersions'),   // A443
    tlsStatus:    ()                        => ipcRenderer.invoke('node:tlsStatus'),      // A489
    tlsRetrust:   ()                        => ipcRenderer.invoke('node:tlsRetrust'),     // A489
    syncHealth:   ()                        => ipcRenderer.invoke('node:syncHealth'),     // A501
    retryFailed:  ()                        => ipcRenderer.invoke('node:retryFailed'),    // A501
    distribution: ()                        => ipcRenderer.invoke('node:distribution'),   // A534 (A23)
    drawersStatus: ()                       => ipcRenderer.invoke('node:drawersStatus'),  // A542
  },
  // A599: the attendance devices — on the branch server, with the 'attendance' flag on (Tech page).
  attendance: {
    status:  ()                  => ipcRenderer.invoke('attendance:status'),
    test:    (device_id: string) => ipcRenderer.invoke('attendance:test', { device_id }),
    setTime: (device_id: string) => ipcRenderer.invoke('attendance:setTime', { device_id }),
    pullNow: ()                  => ipcRenderer.invoke('attendance:pullNow'),
    // desktop (owner, 2026-12-16): a tech adds / removes the branch's LAN device from the Tech page (no web portal needed)
    addDevice:    (input: { name: string; ip: string; port?: number; comm_key?: number }) => ipcRenderer.invoke('attendance:addDevice', input),
    removeDevice: (device_id: string) => ipcRenderer.invoke('attendance:removeDevice', { device_id }),
    cloudDevices: ()             => ipcRenderer.invoke('attendance:cloudDevices'),     // read-only health of a cloud_direct device (Tech panel)
    enabled:      ()             => ipcRenderer.invoke('attendance:enabled'),          // is the attendance feature on (manager nav)
    report:       (from: string, to: string) => ipcRenderer.invoke('attendanceReport:get', { from, to }),   // the branch report (manager)
  },

  pos: {
    init:         ()                  => ipcRenderer.invoke('pos:init'),
    getVariants:  (productId: string) => ipcRenderer.invoke('pos:getVariants', productId),
    getModifiers: (productId: string) => ipcRenderer.invoke('pos:getModifiers', productId),
    notePicks: () => ipcRenderer.invoke('pos:notePicks'),   // A367
    features: () => ipcRenderer.invoke('pos:features'),     // 0.6.27
    stockCountFreeze: () => ipcRenderer.invoke('pos:stockCountFreeze'),   // A394
    stockView: () => ipcRenderer.invoke('pos:stockView'),   // A563
    approveFrozenSale: (pin: string, product_id: string) => ipcRenderer.invoke('pos:approveFrozenSale', { pin, product_id }),   // A521
    history: () => ipcRenderer.invoke('pos:history'),       // 0.6.27
    reversalRules: () => ipcRenderer.invoke('pos:reversalRules'),   // 0.6.30
    help: () => ipcRenderer.invoke('pos:help'),                     // 0.6.35 (A384)
    getTables:    ()                  => ipcRenderer.invoke('pos:getTables'),
    getPumps:     ()                  => ipcRenderer.invoke('pos:getPumps'),
    forecourt:    ()                  => ipcRenderer.invoke('pos:forecourt'),   // A588: litres today, last sales, tank levels
    activatePump: (pumpId: string)    => ipcRenderer.invoke('pos:activatePump', pumpId),   // online licence: the pump dispensing
    paymentMethods: ()                => ipcRenderer.invoke('pos:paymentMethods'),
    paymentMethodsEnabled: ()         => ipcRenderer.invoke('pos:paymentMethodsEnabled'),   // A429
    categoryLayout: ()                => ipcRenderer.invoke('pos:categoryLayout'),   // 8n: side panel or top bar
    languages: ()                     => ipcRenderer.invoke('pos:languages'),   // multilingual: second language, default, printouts
    onscreenKeyboard: ()              => ipcRenderer.invoke('pos:onscreenKeyboard'),   // owner 2026-11-09: on-screen keyboard on/off
    offers: ()                        => ipcRenderer.invoke('pos:offers'),   // A445
    // A278: main pushes 'catalogue:changed' after a background pull applied a web edit, so the
    // running POS reloads products/prices without a restart. Returns its own unsubscribe.
    onCatalogueChanged: (cb: () => void) => {
      const h = () => cb();
      ipcRenderer.on('catalogue:changed', h);
      return () => { ipcRenderer.removeListener('catalogue:changed', h); };
    },
  },

  order: {
    create: (payload: any) => ipcRenderer.invoke('order:create', payload),
    void:   (orderId: string, reason: string, supervisor_pin?: string, authorizer_id?: string) =>
              ipcRenderer.invoke('order:void', { orderId, reason, supervisor_pin, authorizer_id }),
    // A444: one order's items, payments and money (this till's records, else the cloud's).
    detail: (orderId: string) => ipcRenderer.invoke('order:detail', orderId),
    refund: (orderId: string, reason: string, override_pin?: string, authorizer_id?: string) =>
              ipcRenderer.invoke('order:refund', { orderId, reason, override_pin, authorizer_id }),
    // A552: On account — offered here?, may the person approve it themselves, the customers matching a name or phone.
    creditCustomers: (search?: string) => ipcRenderer.invoke('credit:customers', { search }),
    // A595 D1: add a customer (name, phone, e-mail, KRA PIN) — on the cloud, online.
    createCustomer: (c: { name: string; phone: string; email?: string; kra_pin?: string }) => ipcRenderer.invoke('customer:create', c),
  },

  sync: {
    trigger:      () => ipcRenderer.invoke('sync:trigger'),
    status:       () => ipcRenderer.invoke('sync:status'),
    retryFailed:  () => ipcRenderer.invoke('sync:retryFailed'),
    notifyNetworkChange: (online: boolean) => ipcRenderer.invoke('net:changed', online),
  },

  orders: {
    // Next terminal-prefixed bill number. Increments a persistent counter, so
    // call it only when a number will actually be used.
    nextBillNumber: () => ipcRenderer.invoke('orders:nextBillNumber'),
  },

  day: {
    gate:      () => ipcRenderer.invoke('day:gate'),
    current:   () => ipcRenderer.invoke('day:current'),
    summary:   () => ipcRenderer.invoke('day:summary'),
    isManager: () => ipcRenderer.invoke('day:isManager'),
    conflicts: () => ipcRenderer.invoke('day:conflicts'),
    retryConflict: (shiftId: string) => ipcRenderer.invoke('day:retryConflict', { shiftId }),
    close:     (countedCash: number, notes?: string) =>
      ipcRenderer.invoke('day:close', { countedCash, notes }),
  },
  branchClose: {
    overview: () => ipcRenderer.invoke('branchClose:overview'),
    closeTill: (device_id: string, counted_cash: number, notes?: string) =>
      ipcRenderer.invoke('branchClose:closeTill', { device_id, counted_cash, notes }),
    // A452: confirm another till's shift from the branch server; close every till's day at once.
    confirmShift: (device_id: string, shift_id: string, counts: Record<string, number>, reasons?: Record<string, string>) =>
      ipcRenderer.invoke('branchClose:confirmShift', { device_id, shift_id, counts, reasons }),
    // A458; A521: withoutTills — the tills with money the manager ticked to close the branch without.
    closeBranch: (notes?: string, totalsConfirmed?: boolean, withoutTills?: string[]) =>
      ipcRenderer.invoke('branchClose:closeBranch', { notes, totals_confirmed: totalsConfirmed === true, ...(withoutTills?.length ? { without_tills: withoutTills } : {}) }),
    // A465: a cash in / out or expense on any running shift of the branch (the till records it); withdraw one not yet taken.
    shiftMoney: (req: { device_id: string; shift_id: string; kind: 'float_in' | 'float_out' | 'expense'; amount: number; reason?: string;
      description?: string; expense_category_id?: string; category_name?: string; payment_method?: string; count_ack?: boolean }) => ipcRenderer.invoke('branchClose:shiftMoney', req),   // A594: count_ack
    cancelShiftMoney: (instruction_id: number) => ipcRenderer.invoke('branchClose:cancelShiftMoney', { instruction_id }),
    // F4: a till gone for good leaves the Close Branch list. A521: "Revoke this till" — its device key goes too.
    forgetTill: (device_id: string) => ipcRenderer.invoke('branchClose:forgetTill', { device_id }),
    // A521: "Hide from Close Branch" — until it next reports; its key is kept.
    hideTill: (device_id: string) => ipcRenderer.invoke('branchClose:hideTill', { device_id }),
  },
  // A197: stock transfers between branches (online licence).
  transfers: {
    list:     () => ipcRenderer.invoke('transfers:list'),
    branches: () => ipcRenderer.invoke('transfers:branches'),
    create:   (to_branch_id: string, items: Array<{ product_id: string; quantity: number }>, notes?: string) =>
      ipcRenderer.invoke('transfers:create', { to_branch_id, items, notes }),
    status:   (body: { id: string; status: 'in_transit' | 'received' | 'cancelled'; reason?: string;
                received_items?: Array<{ product_id: string; quantity_received: number }>; receipt_note?: string; allow_same_user?: boolean }) =>
      ipcRenderer.invoke('transfers:status', body),
  },
  // A564: another branch's stock, and asking that branch for an item (online licence).
  branchStock: {
    find:     (q: string, product_id?: string) => ipcRenderer.invoke('branchStock:find', { q, product_id }),
    requests: () => ipcRenderer.invoke('branchStock:requests'),
    request:  (from_branch_id: string, product_id: string, quantity: number, note?: string) =>
      ipcRenderer.invoke('branchStock:request', { from_branch_id, product_id, quantity, note }),
    decide:   (id: string, step: 'accept' | 'decline' | 'cancel', extra?: { reason?: string; quantity?: number }) =>
      ipcRenderer.invoke('branchStock:decide', { id, step, ...(extra ?? {}) }),
  },
  // A571: barcode labels on any printer and any label size.
  labels: {
    setup: () => ipcRenderer.invoke('labels:setup'),
    save:  (body: { settings?: unknown; printer?: unknown }) => ipcRenderer.invoke('labels:save', body),
    print: (body: { items: Array<{ product_id: string; copies: number }>; path?: string; settings?: unknown; generate?: boolean }) => ipcRenderer.invoke('labels:print', body),
    numbering: (numbering: unknown) => ipcRenderer.invoke('labels:numbering', { numbering }),   // A574
  },
  // A466: the monthly pack (A455) — from the cloud, with the manager's own sign-in.
  monthly: {
    get:     (month: string, branch_id?: string) => ipcRenderer.invoke('monthly:get', { month, branch_id }),
    export:  (month: string, branch_id?: string) => ipcRenderer.invoke('monthly:export', { month, branch_id }),
    movements: {
      list:   (month: string, branch_id?: string) => ipcRenderer.invoke('monthly:movements', { month, branch_id }),
      add:    (m: { movement_date: string; method: string; kind: string; amount: number; note?: string; branch_id?: string }) =>
        ipcRenderer.invoke('monthly:addMovement', m),
      remove: (id: string) => ipcRenderer.invoke('monthly:removeMovement', { id }),
    },
  },
  print: {
    list: () => ipcRenderer.invoke('print:list'),
    shares: () => ipcRenderer.invoke('print:shares'),
    preview: (opts: any) => ipcRenderer.invoke('print:preview', opts),
    probe: (deviceName: string) => ipcRenderer.invoke('print:probe', deviceName),
    geometry: (deviceName: string) => ipcRenderer.invoke('print:geometry', deviceName),
    html: (opts: { html: string; deviceName: string; paperWidthMm: 58 | 80; copies: number }) =>
      ipcRenderer.invoke('print:html', opts),
  },

  config: {
    get:            ()             => ipcRenderer.invoke('config:get'),
    isConfigured:   ()             => ipcRenderer.invoke('config:isConfigured'),
    save:           (patch: any)   => ipcRenderer.invoke('config:save', patch),
    clear:          ()             => ipcRenderer.invoke('config:clear'),
    // Read-only terminal identity, for display. Lives here with the other
    // device:* calls rather than in a namespace of its own.
    identity:       ()             => ipcRenderer.invoke('device:identity'),
    resetPreview:   ()             => ipcRenderer.invoke('device:resetPreview'),
    reset:          (force?: boolean) => ipcRenderer.invoke('device:reset', { force }),
    testConnection: (url: string)  => ipcRenderer.invoke('config:testConnection', url),
  },

  tech: {
    checkReveal:  (code: string)  => ipcRenderer.invoke('tech:checkReveal', code),
    openSession:  (token: string) => ipcRenderer.invoke('tech:openSession', token),
    getSession:   ()              => ipcRenderer.invoke('tech:getSession'),
    closeSession: ()              => ipcRenderer.invoke('tech:closeSession'),
    logAction:    (action: string, detail?: any) => ipcRenderer.invoke('tech:logAction', { action, detail }),
    status:       ()              => ipcRenderer.invoke('tech:status'),
    adoptFromNode:()              => ipcRenderer.invoke('tech:adoptFromNode'),
    query:        (sql: string)   => ipcRenderer.invoke('tech:query', { sql }),
    testConnection: ()            => ipcRenderer.invoke('tech:testConnection'),
    logTail:      (lines?: number)=> ipcRenderer.invoke('tech:logTail', { lines }),
    // A519: the last 24 h of the log (secrets removed) to support, or to a file when the cloud cannot be reached.
    sendLogs:     ()               => ipcRenderer.invoke('tech:sendLogs'),
    saveLog:      ()               => ipcRenderer.invoke('tech:saveLog'),
    backupNow:    ()              => ipcRenderer.invoke('tech:backupNow'),
    maintenance:  ()              => ipcRenderer.invoke('tech:maintenance'),
    // A516: the graphics mode (low-memory mode) — auto / on / off, at the next start.
    getGpuMode:   ()              => ipcRenderer.invoke('tech:getGpuMode'),
    setGpuMode:   (mode: string)  => ipcRenderer.invoke('tech:setGpuMode', { mode }),
    chooseBackupDir: ()           => ipcRenderer.invoke('tech:chooseBackupDir'),          // A380
    setBackupDir: (dir: string | null) => ipcRenderer.invoke('tech:setBackupDir', { dir }), // A380
    promoteToNode:()              => ipcRenderer.invoke('tech:promoteToNode'),
  },

  // A600: Manager › Settings › Backup — the nightly backup on every PC, "Back up now", the folder, and restore.
  backup: {
    status:            ()                  => ipcRenderer.invoke('backup:status'),
    now:               ()                  => ipcRenderer.invoke('backup:now'),
    chooseDir:         ()                  => ipcRenderer.invoke('backup:chooseDir'),
    setDir:            (dir: string | null) => ipcRenderer.invoke('backup:setDir', { dir }),
    chooseRestoreFile: ()                  => ipcRenderer.invoke('backup:chooseRestoreFile'),
    restore:           (token: string, confirm: string) => ipcRenderer.invoke('backup:restore', { token, confirm }),
  },
  // A602: going online later — the history upload's progress, how far back it goes and its quiet hours.
  historyUpload: {
    status:      ()                                                              => ipcRenderer.invoke('historyUpload:status'),
    setSettings: (s: { window?: string; quietFrom?: string; quietTo?: string }) => ipcRenderer.invoke('historyUpload:setSettings', s),
  },
  // A606: the customer screen — the POS sends its sale (main cleans it); the customer screen page reads and listens.
  customerDisplay: {
    update:   (state: Record<string, unknown>) => ipcRenderer.invoke('customerDisplay:update', state),
    current:  ()                                => ipcRenderer.invoke('customerDisplay:current'),
    content:  ()                                => ipcRenderer.invoke('customerDisplay:content'),
    slide:    (key: string)                     => ipcRenderer.invoke('customerDisplay:slide', { key }),
    status:   ()                                => ipcRenderer.invoke('customerDisplay:status'),
    set:      (c: { enabled: boolean; displayId?: number | null }) => ipcRenderer.invoke('customerDisplay:set', c),
    test:     ()                                => ipcRenderer.invoke('customerDisplay:test'),
    identify: ()                                => ipcRenderer.invoke('customerDisplay:identify'),
    onState:  (cb: (s: any) => void) => {
      const h = (_e: unknown, s: any) => cb(s);
      ipcRenderer.on('customerDisplay:state', h);
      return () => { ipcRenderer.removeListener('customerDisplay:state', h); };
    },
    // A607: the customer types their details on the customer screen (premium, a touch screen); main checks the answer.
    askable:   ()                               => ipcRenderer.invoke('customerDisplay:askable'),
    ask:       (a: Record<string, unknown>)     => ipcRenderer.invoke('customerDisplay:ask', a),
    cancelAsk: (id?: string)                    => ipcRenderer.invoke('customerDisplay:cancelAsk', id ? { id } : {}),
    answer:    (a: Record<string, unknown>)     => ipcRenderer.invoke('customerDisplay:answer', a),
    setTouch:  (on: boolean)                    => ipcRenderer.invoke('customerDisplay:setTouch', { on }),
    onAsk: (cb: (v: any) => void) => {
      const h = (_e: unknown, v: any) => cb(v);
      ipcRenderer.on('customerDisplay:ask', h);
      return () => { ipcRenderer.removeListener('customerDisplay:ask', h); };
    },
    onStk: (cb: (v: any) => void) => {
      const h = (_e: unknown, v: any) => cb(v);
      ipcRenderer.on('customerDisplay:stk', h);
      return () => { ipcRenderer.removeListener('customerDisplay:stk', h); };
    },
    onAnswered: (cb: (v: any) => void) => {
      const h = (_e: unknown, v: any) => cb(v);
      ipcRenderer.on('customerDisplay:answered', h);
      return () => { ipcRenderer.removeListener('customerDisplay:answered', h); };
    },
  },
  // A607: customer details at the counter, and the M-Pesa prompt (main/mpesaStk.ts) — its progress on both screens.
  customerDetails: {
    saleInfo: () => ipcRenderer.invoke('customer:saleInfo'),
    loyaltyPoints: (customerId: string) => ipcRenderer.invoke('customer:loyaltyPoints', customerId),   // owner 2026-11-04
  },
  mpesa: {
    stkOffered: ()                                                   => ipcRenderer.invoke('mpesa:stkOffered'),
    stkStart:   (p: { phone: string; amount: number; ref: string; currency?: string }) => ipcRenderer.invoke('mpesa:stkStart', p),
    stkReset:   ()                                                   => ipcRenderer.invoke('mpesa:stkReset'),
    stkState:   ()                                                   => ipcRenderer.invoke('mpesa:stkState'),
    onStk: (cb: (v: any) => void) => {
      const h = (_e: unknown, v: any) => cb(v);
      ipcRenderer.on('mpesa:stk', h);
      return () => { ipcRenderer.removeListener('mpesa:stk', h); };
    },
    // A621: M-Pesa payments received (main/mpesaC2b.ts) — listed, tapped, given back; the cloud's ring.
    receivedList:    (p: { amount?: number; ref?: string })              => ipcRenderer.invoke('mpesa:receivedList', p),
    receivedClaim:   (p: { trans_id: string; sale_ref: string })         => ipcRenderer.invoke('mpesa:receivedClaim', p),
    receivedRelease: (p: { trans_id: string; sale_ref: string })         => ipcRenderer.invoke('mpesa:receivedRelease', p),
    onReceivedArrived: (cb: (v: any) => void) => {
      const h = (_e: unknown, v: any) => cb(v);
      ipcRenderer.on('mpesa:receivedArrived', h);
      return () => { ipcRenderer.removeListener('mpesa:receivedArrived', h); };
    },
  },

  // Held orders (restaurant tabs). Backed by SQLite in the main process since
  // 2026-08-08 — previously renderer localStorage, where a truncated write
  // silently reported zero open tables.
  branding: {
    get: () => ipcRenderer.invoke('branding:get'),
    // A301: desktop-local write path. undefined field = leave as-is, null = clear, value = set.
    set: (b: { businessId: string; accentHex?: string | null; logoPng?: string | null }) =>
      ipcRenderer.invoke('branding:set', b),
  },

  // A306: auto-update UX. getStatus for the initial read; onStatus is the push the banner
  // subscribes to; installNow applies a downloaded update (A519: main allows a back-office person or a technician).
  update: {
    getStatus:  () => ipcRenderer.invoke('update:getStatus'),
    // A496: the status with its reason, and the last update log lines (Tech page).
    getDiagnostics: () => ipcRenderer.invoke('update:getDiagnostics'),
    installNow: () => ipcRenderer.invoke('update:installNow'),
    // Push, not poll: main tells the screen when the update state changes.
    // Returns its own unsubscribe so a React effect can clean up.
    onStatus:   (cb: (s: { state: string; version: string | null; percent: number | null }) => void) => {
      const h = (_e: unknown, s: any) => cb(s);
      ipcRenderer.on('update:status', h);
      return () => { ipcRenderer.removeListener('update:status', h); };
    },
  },

  held: {
    list:   ()                => ipcRenderer.invoke('held:list'),
    hold:   (order: unknown)  => ipcRenderer.invoke('held:hold', order),
    recall: (id: string)      => ipcRenderer.invoke('held:recall', { id }),
    remove: (id: string)      => ipcRenderer.invoke('held:delete', { id }),
    // One-time migration of the legacy localStorage blob. Idempotent.
    importLegacy: (orders: unknown[]) => ipcRenderer.invoke('held:import', { orders }),
  },

  // 0.6.28: what went to the kitchen, and kitchen voids (a manager approves where the client requires it).
  kitchen: {
    sent:  (p: unknown) => ipcRenderer.invoke('kitchen:sent', p),
    void:  (p: unknown) => ipcRenderer.invoke('kitchen:void', p),
    move:  (p: unknown) => ipcRenderer.invoke('kitchen:move', p),
    open:  ()           => ipcRenderer.invoke('kitchen:open'),
  },

  shift: {
    current: (opts?: { includeForeign?: boolean })                       => ipcRenderer.invoke('shift:current', opts),
    open:    (opening_float: number, drawer_label?: string)              => ipcRenderer.invoke('shift:open', { opening_float, drawer_label }),
    stale: () => ipcRenderer.invoke('shift:stale'),
    forceClose: (reason: string) => ipcRenderer.invoke('shift:forceClose', { reason }),
    // A401: the cloud closed this till's open shift (a force-close or close on the web) and the till closed it too.
    onClosedElsewhere: (cb: (e: { id: string; message: string }) => void) => {
      const h = (_e: unknown, e: { id: string; message: string }) => cb(e);
      ipcRenderer.on('shift:closedElsewhere', h);
      return () => { ipcRenderer.removeListener('shift:closedElsewhere', h); };
    },
    // A465: the branch server recorded a cash in / out or expense on this till's shift — reload the drawer's figures.
    onChangedElsewhere: (cb: (e: { id: string | null; kind: string | null }) => void) => {
      const h = (_e: unknown, e: { id: string | null; kind: string | null }) => cb(e);
      ipcRenderer.on('shift:changedElsewhere', h);
      return () => { ipcRenderer.removeListener('shift:changedElsewhere', h); };
    },
    float:   (type: 'float_in' | 'float_out', amount: number, reason?: string, pin?: string, countAck?: boolean) => ipcRenderer.invoke('shift:float', { type, amount, reason, pin, ...(countAck ? { countAck: true } : {}) }),   // 0.6.37: pin; A594: countAck
    close:   (closing_float: number, notes?: string, declared?: Record<string, number>) => ipcRenderer.invoke('shift:close', { closing_float, notes, declared }),
    // A365: shifts awaiting a manager, and a manager's blind recount (PIN + every method).
    awaiting: ()                                                         => ipcRenderer.invoke('shift:awaiting'),
    confirm: (shiftId: string, pin: string | undefined, counts: Record<string, number>, reasons?: Record<string, string>) =>
      ipcRenderer.invoke('shift:confirm', { shiftId, pin, counts, reasons }),
    confirmView: (shiftId: string) => ipcRenderer.invoke('shift:confirmView', shiftId),   // 0.6.27
    // A433: another till's shift, confirmed on the cloud by the signed-in manager (or a PIN).
    remoteConfirmView: (shiftId: string) => ipcRenderer.invoke('shift:remoteConfirmView', shiftId),
    remoteConfirm: (shiftId: string, pin: string | undefined, counts: Record<string, number>, reasons?: Record<string, string>) =>
      ipcRenderer.invoke('shift:remoteConfirm', { shiftId, pin, counts, reasons }),
    // 0.6.23: a manager already signed in confirms without a PIN.
    canConfirm: ()                                                       => ipcRenderer.invoke('shift:canConfirm'),
    // A366: may the signed-in person close the open shift (its owner or a manager)?
    closeRights: ()                                                      => ipcRenderer.invoke('shift:closeRights'),
    zreport: (shiftId: string)                                           => ipcRenderer.invoke('shift:zreport', shiftId),
    history: ()                                                          => ipcRenderer.invoke('shift:history'),
  },

  // Catalogue and staff management. Online-only by design — see ipcHandlers.
  manage: {
    listProducts:   ()                                   => ipcRenderer.invoke('manage:listProducts'),
    createProduct:  (payload: any)                       => ipcRenderer.invoke('manage:createProduct', payload),
    updateProduct:  (id: string, patch: any)             => ipcRenderer.invoke('manage:updateProduct', { id, patch }),
    listCategories: ()                                   => ipcRenderer.invoke('manage:listCategories'),
    createCategory: (payload: any)                       => ipcRenderer.invoke('manage:createCategory', payload),
    updateCategory: (id: string, patch: any)             => ipcRenderer.invoke('manage:updateCategory', { id, patch }),
    bulkProducts:       (rows: any[])               => ipcRenderer.invoke('manage:bulkProducts', rows),
    listCombos:         ()                          => ipcRenderer.invoke('manage:listCombos'),
    createCombo:        (payload: any)              => ipcRenderer.invoke('manage:createCombo', payload),
    updateCombo:        (id: string, patch: any)    => ipcRenderer.invoke('manage:updateCombo', { id, patch }),
    setComboItems:      (id: string, items: any[])  => ipcRenderer.invoke('manage:setComboItems', { id, items }),
    listModifierGroups:  (productId: string) => ipcRenderer.invoke('manage:listModifierGroups', productId),
    createModifierGroup: (payload: any) => ipcRenderer.invoke('manage:createModifierGroup', payload),
    deleteModifierGroup: (id: string) => ipcRenderer.invoke('manage:deleteModifierGroup', id),
    listVariantGroups:  (productId: string)         => ipcRenderer.invoke('manage:listVariantGroups', productId),
    createVariantGroup: (payload: any)              => ipcRenderer.invoke('manage:createVariantGroup', payload),
    updateVariantGroup: (id: string, patch: any)    => ipcRenderer.invoke('manage:updateVariantGroup', { id, patch }),
    deleteVariantGroup: (id: string)                => ipcRenderer.invoke('manage:deleteVariantGroup', id),
    createVariantOption:(payload: any)              => ipcRenderer.invoke('manage:createVariantOption', payload),
    updateVariantOption:(id: string, patch: any)    => ipcRenderer.invoke('manage:updateVariantOption', { id, patch }),
    deleteVariantOption:(id: string)                => ipcRenderer.invoke('manage:deleteVariantOption', id),
    // Stations — this entire block was MISSING while the UI, the types, the
    // handlers, the local mirrors, the pull sync, the server routes, and the
    // Postgres migration all existed. The screen crashed on its first call
    // ("$.manage.createStation is not a function") and the kitchen could not
    // be routed at all. check-ipc-parity.mjs now fails CI on this class.
    listStations:         ()                             => ipcRenderer.invoke('manage:listStations'),
    listPaymentMethods:   ()                             => ipcRenderer.invoke('manage:listPaymentMethods'),
    createPaymentMethod:  (payload: any)                 => ipcRenderer.invoke('manage:createPaymentMethod', payload),
    updatePaymentMethod:  (id: string, patch: any)       => ipcRenderer.invoke('manage:updatePaymentMethod', { id, patch }),
    deletePaymentMethod:  (id: string)                   => ipcRenderer.invoke('manage:deletePaymentMethod', id),
    seedDefaultStations:  ()                             => ipcRenderer.invoke('manage:seedDefaultStations'),
    unassignedCategories: ()                             => ipcRenderer.invoke('manage:unassignedCategories'),
    createStation:        (payload: any)                 => ipcRenderer.invoke('manage:createStation', payload),
    updateStation:        (id: string, patch: any)       => ipcRenderer.invoke('manage:updateStation', { id, patch }),
    setStationCategories: (id: string, categoryIds: string[]) => ipcRenderer.invoke('manage:setStationCategories', { id, categoryIds }),
    // A414 / A413
    wastageItems:   ()                                   => ipcRenderer.invoke('wastage:items'),
    recordWastage:  (payload: { reason: string; note?: string; items: any[] }) => ipcRenderer.invoke('wastage:record', payload),
    wastageState:   ()                                   => ipcRenderer.invoke('wastage:state'),
    dismissWastage: (clientId: string)                   => ipcRenderer.invoke('wastage:dismiss', clientId),
    // A545: credit sales a manager confirms or disputes
    creditSales:    ()                                   => ipcRenderer.invoke('credit:list'),
    decideCredit:   (orderId: string, decision: 'confirm' | 'dispute', reason?: string) => ipcRenderer.invoke('credit:decide', { orderId, decision, reason }),
    creditAwaiting: ()                                   => ipcRenderer.invoke('credit:awaiting'),
    dismissCredit:  (orderId: string)                    => ipcRenderer.invoke('credit:dismiss', orderId),
    expiringBatches: ()                                  => ipcRenderer.invoke('batches:expiring'),
    deleteStation:        (id: string)                   => ipcRenderer.invoke('manage:deleteStation', id),
    listStaff:      ()                                   => ipcRenderer.invoke('manage:listStaff'),
    listRoles:      ()                                   => ipcRenderer.invoke('manage:listRoles'),
    cachedMenu:     ()                                   => ipcRenderer.invoke('manage:cachedMenu'),
    cachedStaff:    ()                                   => ipcRenderer.invoke('manage:cachedStaff'),
    createStaff:    (payload: any)                       => ipcRenderer.invoke('manage:createStaff', payload),
    setStaffPin:    (id: string, pin: string)            => ipcRenderer.invoke('manage:setStaffPin', { id, pin }),   // A448
    changeStates:   ()                                   => ipcRenderer.invoke('manage:changeStates'),   // A448
    dismissRefusedChanges: ()                            => ipcRenderer.invoke('manage:dismissRefusedChanges'),   // A520
    updateStaff:    (id: string, patch: any)             => ipcRenderer.invoke('manage:updateStaff', { id, patch }),
    getReceiptText: ()                                   => ipcRenderer.invoke('manage:getReceiptText'),
    setReceiptText: (header: string, footer: string)     => ipcRenderer.invoke('manage:setReceiptText', { header, footer }),
    getContinuousOperation: ()                           => ipcRenderer.invoke('manage:getContinuousOperation'),
    setContinuousOperation: (enabled: boolean)           => ipcRenderer.invoke('manage:setContinuousOperation', enabled),
    setReversalRule: (key: string, value: unknown)       => ipcRenderer.invoke('manage:setReversalRule', { key, value }),   // 0.6.30
    setPaymentMethodsEnabled: (codes: string[])          => ipcRenderer.invoke('manage:setPaymentMethodsEnabled', codes),   // A429
    setCategoryLayout: (layout: string)                  => ipcRenderer.invoke('manage:setCategoryLayout', layout),   // 8n
    getOfficeLanguage: ()                                => ipcRenderer.invoke('manage:getOfficeLanguage'),   // multilingual phase 5
    setOfficeLanguage: (language: string)                => ipcRenderer.invoke('manage:setOfficeLanguage', language),   // multilingual phase 5
    setOnscreenKeyboard: (value: string)                 => ipcRenderer.invoke('manage:setOnscreenKeyboard', value),   // owner 2026-11-09
    getMpesa:                 ()                         => ipcRenderer.invoke('manage:getMpesa'),                          // A492
    setMpesa:                 (v: { kind?: string; number?: string; account?: string; clear?: boolean }) => ipcRenderer.invoke('manage:setMpesa', v),   // A492
    offers: ()                                           => ipcRenderer.invoke('manage:offers'),   // A445
    saveOffer: (offer: unknown)                          => ipcRenderer.invoke('manage:saveOffer', offer),
    deleteOffer: (id: string)                            => ipcRenderer.invoke('manage:deleteOffer', id),
  },

  manager: {
    // `range` optional: omitted keeps the original today-only behaviour.
    salesSummary:   (range?: any) => ipcRenderer.invoke('manager:salesSummary', range),
    topProducts:    (range?: any) => ipcRenderer.invoke('manager:topProducts', range),
    recentOrders:   (range?: any) => ipcRenderer.invoke('manager:recentOrders', range),
    branchOrders:   (range?: any) => ipcRenderer.invoke('manager:branchOrders', range),
    branchDay:      (range?: any) => ipcRenderer.invoke('manager:branchDay', range),   // A431 / A432
    branchShifts:   () => ipcRenderer.invoke('manager:branchShifts'),   // A433
    remoteZReport:  (shiftId: string) => ipcRenderer.invoke('manager:remoteZReport', shiftId),   // A433
    reportScope:    ()            => ipcRenderer.invoke('manager:reportScope'),
    resolveRange:   (range: any)  => ipcRenderer.invoke('manager:resolveRange', range),
    exportCsv:      (req: any)    => ipcRenderer.invoke('manager:exportCsv', req),
    dailyReport:    (req?: any)   => ipcRenderer.invoke('manager:dailyReport', req),
    stockLevels:    () => ipcRenderer.invoke('manager:stockLevels'),
    fuelSales:      () => ipcRenderer.invoke('manager:fuelSales'),
    pumpStatus:     () => ipcRenderer.invoke('manager:pumpStatus'),
    tableOccupancy: () => ipcRenderer.invoke('manager:tableOccupancy'),
    branchReport:   () => ipcRenderer.invoke('manager:branchReport'),
    priceList:        ()                                          => ipcRenderer.invoke('manager:priceList'),
    setBranchPrice:   (product_id: string, price: number)         => ipcRenderer.invoke('manager:setBranchPrice', { product_id, price }),
    clearBranchPrice: (product_id: string)                        => ipcRenderer.invoke('manager:clearBranchPrice', { product_id }),
  },

  // ── ESC/POS printing (the thermal spool subsystem) ────────────────────────
  // Namespaced escpos:* rather than print:*, because print:* belongs to the
  // legacy HTML print path in ipcHandlers.ts and print:preview exists in both.
  // Two ipcMain.handle calls on one channel throw at startup.
  escpos: {
    assignments: ()                  => ipcRenderer.invoke('escpos:assignments'),
    assign:      (a: unknown)        => ipcRenderer.invoke('escpos:assign', a),
    unassign:    (stationId: string) => ipcRenderer.invoke('escpos:unassign', stationId),
    status:      ()                  => ipcRenderer.invoke('escpos:status'),
    // Per-terminal thermal switch. Off by default; see main/escposBridge.ts.
    enabled:     ()                  => ipcRenderer.invoke('escpos:enabled'),
    setEnabled:  (on: boolean)       => ipcRenderer.invoke('escpos:setEnabled', on),
    // "Will a ticket of this kind actually come out here?" — not merely "is the
    // switch on". A terminal can have thermal enabled and no receipt station.
    canPrint:    (kind: 'kitchen' | 'dispatch' | 'receipt') =>
                   ipcRenderer.invoke('escpos:canPrint', kind),
    // Kitchen + dispatch tickets, at the moment the order is SENT — not when
    // it is paid. See main/escposBridge.ts.
    printProduction: (payload: unknown) =>
                   ipcRenderer.invoke('escpos:printProduction', payload),
    // Owner, 2026-11-04 (online licence): the open order's bill before payment — "BILL - NOT A RECEIPT".
    printBill: (payload: unknown) => ipcRenderer.invoke('escpos:printBill', payload),
    // The effective list + where it came from (override vs synced cloud base).
    kitchenExclusions: () => ipcRenderer.invoke('escpos:kitchenExclusions'),
    // Set this terminal's local override — wins over cloud, survives every sync.
    setKitchenExclusions: (terms: string[]) =>
                   ipcRenderer.invoke('escpos:setKitchenExclusions', terms),
    // Drop the override and follow the cloud baseline again.
    clearKitchenExclusions: () => ipcRenderer.invoke('escpos:clearKitchenExclusions'),
    reprintReceipt: () => ipcRenderer.invoke('escpos:reprintReceipt'),
    reprintReceiptForOrder: (orderId: string) => ipcRenderer.invoke('escpos:reprintReceiptForOrder', orderId),
    printShiftReport: (data: unknown) => ipcRenderer.invoke('escpos:printShiftReport', data),
    retry:       (id: string)        => ipcRenderer.invoke('escpos:retry', id),
    preview:     (ctx: unknown)      => ipcRenderer.invoke('escpos:preview', ctx),
    test:        (ctx: unknown, target: string) => ipcRenderer.invoke('escpos:test', ctx, target),
    // Push, not poll: the spool tells the screen when the queue moves.
    // Returns its own unsubscribe so a React effect can clean up.
    onChanged:   (cb: () => void) => {
      const h = () => cb();
      ipcRenderer.on('escpos:changed', h);
      return () => { ipcRenderer.removeListener('escpos:changed', h); };
    },
  },

  // ── Idle lock (A52) ────────────────────────────────────────────────────────
  // The main process owns the decision because powerMonitor.getSystemIdleTime()
  // reports OS-level idle — the same signal Windows uses to blank a screen. A
  // cashier mid-sale is touching the machine, so idle is 0 and the lock cannot
  // fire; "never lock mid-transaction" is true by construction, not by a
  // special case. Renderer mouse listeners would lock a till somebody is
  // standing at, and staff answer that with trivial or shared PINs.
  idle: {
    // Which surface is showing, so the right threshold applies. null for the
    // PIN pad, owner login, install and tech — locking a lock screen is
    // meaningless.
    setSurface: (surface: 'manager' | 'pos' | null) => ipcRenderer.invoke('idle:setSurface', surface),
    // The user PINned back in.
    clear:      ()                                  => ipcRenderer.invoke('idle:clear'),
    // A517: may the manager screens be fetched in the background now (start-up over, memory to spare)?
    mayPreload: ()                                  => ipcRenderer.invoke('idle:mayPreload'),
    // Hold the lock off while work is in flight and nobody is at the screen —
    // an STK push awaiting its callback, a print job spooling. A curtain
    // dropping over a payment the customer is completing on their phone would
    // read as a crash. Resolves to a token the renderer passes back to release.
    suppress:   ()                                  => ipcRenderer.invoke('idle:suppress'),
    release:    (token: number)                     => ipcRenderer.invoke('idle:release', token),
    // Push, not poll. Returns its own unsubscribe for a React effect.
    onLock:     (cb: () => void) => {
      const h = () => cb();
      ipcRenderer.on('idle:lock', h);
      return () => { ipcRenderer.removeListener('idle:lock', h); };
    },
  },

  expense: {
    categories: () => ipcRenderer.invoke('expense:categories'),
    addCategory: (name: string) => ipcRenderer.invoke('expense:addCategory', { name }),   // A341
    create: (payload: { description: string; amount: number; expense_category_id?: string; paid_by?: string; pin?: string; no_drawer?: boolean }) =>
              ipcRenderer.invoke('expense:create', payload),
    list: () => ipcRenderer.invoke('expense:list'),
    range: (range?: any) => ipcRenderer.invoke('expense:range', range),
  },
});
