const { chromium } = require('C:/swiftpos/pos/apps/website/node_modules/playwright-core');
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME });
  const p = await b.newPage();
  const reqs = [];
  p.on('requestfailed', r => reqs.push('FAILED '+r.url().slice(0,70)));
  await p.addInitScript(() => {
    const far = Math.floor(Date.now()/1000)+31536000;
    const b64=(o)=>btoa(JSON.stringify(o));
    const kds='h.'+b64({branchId:'br-1',exp:far})+'.sig';
    try{ localStorage.setItem('swiftpos_kds_token', kds);}catch(e){}
  });
  await p.goto('http://localhost:4000/kds', { waitUntil:'networkidle' });
  await p.waitForTimeout(1500);
  console.log('URL:', p.url());
  console.log('TITLE:', await p.title());
  console.log('BODY:', (await p.evaluate(()=>document.body.innerText)).slice(0,240).replace(/\s+/g,' '));
  console.log('KDS_TOKEN set?', !!(await p.evaluate(()=>localStorage.getItem('swiftpos_kds_token'))));
  if (reqs.length) console.log(reqs.slice(0,6).join('\n'));
  await b.close();
})().catch(e=>console.error('ERR',e.message));
