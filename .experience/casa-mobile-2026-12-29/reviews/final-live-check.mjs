import { chromium } from 'playwright';
const browser = await chromium.launch({headless:true});
const result=[];
for (const width of [320,390]) {
 const page=await browser.newPage({viewport:{width,height:700},reducedMotion:'reduce'});
 await page.goto('https://www.casahijema.com/',{waitUntil:'domcontentloaded'});
 await page.locator('.intro-visual img').waitFor();
 const before=await page.evaluate(()=>{const e=document.querySelector('.intro-visual img');return {src:e?.getAttribute('src'),dataSrc:e?.getAttribute('data-src'),naturalWidth:e?.naturalWidth,scrollWidth:document.documentElement.scrollWidth}});
 await page.locator('.intro-visual img').scrollIntoViewIfNeeded();
 await page.waitForTimeout(800);
 const after=await page.evaluate(()=>{const e=document.querySelector('.intro-visual img');return {src:e?.getAttribute('src'),naturalWidth:e?.naturalWidth}});
 await page.goto('https://www.casahijema.com/?booking=open',{waitUntil:'domcontentloaded'});
 const treatment=page.getByRole('combobox',{name:'Treatment *'});await treatment.waitFor();
 await page.waitForFunction(()=>document.querySelectorAll('select[name="serviceId"] option').length>=4).catch(()=>{});
 const choices=await treatment.locator('option').allTextContents();await treatment.selectOption('1');
 await page.getByRole('button',{name:'Next month'}).click();
 await page.getByRole('button',{name:'Wednesday, 13 January'}).click();
 await page.getByRole('button',{name:/08:00–09:15, available/}).waitFor({timeout:20000});
 const booking=await page.evaluate(()=>({scrollWidth:document.documentElement.scrollWidth, dialog:document.querySelector('.booking-dialog')?.getBoundingClientRect().toJSON(),slot:!!document.querySelector('button[aria-label*="08:00–09:15"]'),visibleText:document.querySelector('.booking-dialog')?.innerText.slice(0,5000)}));
 const entry={width,before,after,choices,booking:{scrollWidth:booking.scrollWidth,dialog:booking.dialog,exactSlot:booking.slot,duration:booking.visibleText?.includes('75'),gap:booking.visibleText?.includes('60')}};
 await page.screenshot({path:`.experience/casa-mobile-2026-12-29/reviews/final-live-${width}.png`});result.push(entry);await page.close();
}
console.log(JSON.stringify(result,null,2));await browser.close();
