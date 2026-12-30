import { chromium, request } from 'playwright';
import fs from 'node:fs';
const api=await request.newContext();
const browser=await chromium.launch({headless:true});
const out=[];
for(const [version,port] of [['baseline',4183],['final',4182]]){
  for(const width of [320,390]){
    const page=await browser.newPage({viewport:{width,height:700},reducedMotion:'reduce'});
    await page.addInitScript(()=>{window.__lcp=0;new PerformanceObserver(list=>{for(const entry of list.getEntries())window.__lcp=entry.startTime}).observe({type:'largest-contentful-paint',buffered:true});});
    await page.route('**/api/**',async route=>{
      const u=new URL(route.request().url());
      const response=await api.get('https://www.casahijema.com'+u.pathname+u.search);
      await route.fulfill({status:response.status(),body:await response.body(),contentType:response.headers()['content-type']||'application/json'});
    });
    await page.goto(`http://127.0.0.1:${port}/`,{waitUntil:'domcontentloaded'});
    await page.waitForTimeout(1200);
    const before=await page.evaluate(()=>({lcp:window.__lcp,resources:performance.getEntriesByType('resource').map(r=>({name:r.name,transfer:r.transferSize,decoded:r.decodedBodySize}))}));
    const start=performance.now();
    await page.getByRole('link',{name:/book a session/i}).first().click();
    await page.getByRole('combobox',{name:'Treatment *'}).waitFor({state:'visible'});
    await page.getByRole('combobox',{name:'Treatment *'}).selectOption({label:'Wet Cupping / Hijama · 75 min'});
    await page.getByRole('button',{name:'Next month'}).waitFor({state:'visible'});
    const usableMs=Math.round(performance.now()-start);
    const after=await page.evaluate(()=>({resources:performance.getEntriesByType('resource').map(r=>({name:r.name,transfer:r.transferSize,decoded:r.decodedBodySize}))}));
    const sum=list=>list.reduce((n,r)=>n+r.transfer,0);
    const three=list=>list.filter(r=>/three|draco|skeleton-scene|body-scene/i.test(r.name)).map(r=>new URL(r.name).pathname);
    out.push({version,width,lcpMs:Math.round(before.lcp),initialTransferBytes:sum(before.resources),throughBookingTransferBytes:sum(after.resources),bookingClickToUsableMs:usableMs,threeBeforeBooking:three(before.resources),threeThroughBooking:three(after.resources)});
    await page.close();
  }
}
fs.writeFileSync('.experience/client-mobile-booking/perf-proof.json',JSON.stringify(out,null,2));
console.log(JSON.stringify(out));
await api.dispose();await browser.close();
