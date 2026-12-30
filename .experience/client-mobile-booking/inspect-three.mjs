import { chromium } from 'playwright';
const browser=await chromium.launch({headless:true});
for(const width of [320,390]){
 const page=await browser.newPage({viewport:{width,height:700}});
 await page.goto('http://127.0.0.1:4182/',{waitUntil:'domcontentloaded'});
 await page.waitForTimeout(1600);
 const result=await page.evaluate(()=>({bodyTop:Math.round(document.querySelector('.bj')?.getBoundingClientRect().top||0),bodyHeight:Math.round(document.querySelector('.bj')?.getBoundingClientRect().height||0),resources:performance.getEntriesByType('resource').filter(r=>/three|draco|skeleton|body-journey/i.test(r.name)).map(r=>({path:new URL(r.name).pathname,bytes:r.transferSize}))}));
 console.log(JSON.stringify({width,...result}));await page.close();
}
await browser.close();
