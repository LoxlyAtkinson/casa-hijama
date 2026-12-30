import { chromium, request } from 'playwright';
import fs from 'node:fs';
const origin='https://www.casahijema.com';
const api=await request.newContext();
const browser=await chromium.launch({headless:true});
const out=[];
for(const width of [320,390]){
  const page=await browser.newPage({viewport:{width,height:700},reducedMotion:'reduce'});
  await page.route('**/api/**',async route=>{
    const target=origin+new URL(route.request().url()).pathname+new URL(route.request().url()).search;
    const response=await api.get(target);
    await route.fulfill({status:response.status(),body:await response.body(),contentType:response.headers()['content-type']||'application/json'});
  });
  await page.goto('http://127.0.0.1:4196/?booking=open',{waitUntil:'domcontentloaded'});
  await page.getByRole('combobox',{name:'Treatment *'}).selectOption({label:'Wet Cupping / Hijama · 75 min'});
  await page.getByRole('button',{name:'Next month'}).click();
  await page.getByRole('button',{name:'Wednesday, 13 January'}).waitFor({state:'visible'});
  const data=await page.evaluate(()=>{
    const scroll=document.querySelector('.booking-calendar-scroll');
    const day=document.querySelector('.booking-day-choice:not(:disabled)');
    const rect=day.getBoundingClientRect();
    const r=scroll.getBoundingClientRect(),d=document.querySelector('.booking-dialog').getBoundingClientRect();
    const boxes=[];for(let el=scroll;el&&boxes.length<7;el=el.parentElement){const b=el.getBoundingClientRect();boxes.push([el.className,b.left,b.right,el.clientWidth,el.scrollWidth,getComputedStyle(el).overflowX]);}
    return {documentScrollWidth:document.documentElement.scrollWidth,viewportWidth:innerWidth,calendarClientWidth:scroll.clientWidth,calendarScrollWidth:scroll.scrollWidth,calendarLeft:r.left,calendarRight:r.right,dialogLeft:d.left,dialogRight:d.right,dayWidth:rect.width,dayHeight:rect.height,dialogOpen:document.querySelector('.booking-dialog')?.open,calendarHintVisible:getComputedStyle(document.querySelector('.booking-calendar-hint')).display!=='none',boxes};
  });
  await page.getByRole('button',{name:'Wednesday, 13 January'}).click();
  await page.getByRole('button',{name:/08:00–09:15, available/}).waitFor();
  data.slotVisible=true;
  await page.screenshot({path:`.experience/casa-mobile-2026-12-29/reviews/judge-client-${width}.png`});
  out.push({width,...data});
  await page.close();
}
fs.writeFileSync('.experience/casa-mobile-2026-12-29/reviews/judge-client-proof.json',JSON.stringify(out,null,2));
console.log(JSON.stringify(out));
await api.dispose();await browser.close();

