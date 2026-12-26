const { chromium } = require('C:/swiftpos/pos/apps/website/node_modules/playwright-core');
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME });
  const p = await b.newPage({ viewport:{width:1512,height:950}, deviceScaleFactor:2 });
  await p.addInitScript(() => {
    const far = Math.floor(Date.now()/1000)+31536000;
    const kds = 'h.'+btoa(JSON.stringify({branchId:'br-1',branch_id:'br-1',businessId:'biz-1',exp:far}))+'.sig';
    try{ localStorage.setItem('swiftpos_kds_token', kds);}catch(e){}
  });
  await p.goto('http://localhost:4000/kds', { waitUntil:'networkidle' });
  await p.waitForTimeout(1600);
  await p.screenshot({ path:'tools/dash-shots/kds.png' });
  await b.close(); console.log('wrote kds.png');
})().catch(e=>{console.error('FAIL',e.message);process.exit(1);});
