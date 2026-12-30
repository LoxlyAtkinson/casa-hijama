import { chromium } from 'playwright';
import fs from 'node:fs';

const facts={schemaVersion:1,revision:20,services:[{id:1,publicKey:'wet-cupping',name:'Wet Cupping / Hijama',durationMinutes:75,bufferMinutes:60,offer:{id:1,version:1,price:{kind:'on_request'}}}]};
const options={enabled:true,publicFactsRevision:20,minDate:'2026-12-29',maxDate:'2027-02-27',weeklyOffDays:[0],closedDates:[],services:[{id:1,name:'Wet Cupping / Hijama',durationMinutes:75,bufferMinutes:60,offer:{id:1,version:1,price:{kind:'on_request'}},therapists:[{id:1,preferenceLabel:'Female'},{id:2,preferenceLabel:'Male'}]}]};
const browser=await chromium.launch({headless:true});
const results=[];
for(const width of [320,390]){
 const page=await browser.newPage({viewport:{width,height:700},reducedMotion:'reduce'});
 const logs=[];let optionCalls=0,availabilityCalls=0,postCount=0;
 await page.route('**/api/**',async route=>{
  const request=route.request(), url=new URL(request.url()), path=url.pathname;
  const reply=(status,data)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
  if(path==='/api/service-facts')return reply(200,{data:facts});
  if(path==='/api/booking/options'){
   optionCalls++;
   return optionCalls===1?reply(503,{error:{message:'Mock options outage'}}):reply(200,{data:options});
  }
  if(path==='/api/booking/availability'){
   availabilityCalls++;
   return availabilityCalls===1?reply(503,{error:{message:'Mock availability outage'}}):reply(200,{data:{publicFactsRevision:20,slots:[{time:'08:00',available:true},{time:'09:00',available:true}]}});
  }
  if(path==='/api/booking/request'&&request.method()==='POST'){
   postCount++;logs.push(JSON.parse(request.postData()));
   return reply(200,{data:{reference:'LOCAL-MOCK-001',requestNotice:{customerQueued:true},whatsappUrl:'https://wa.me/27838738292',submittedFacts:{originalDurationMinutes:75,originalBufferMinutes:60,priceOnRequest:true,offerVersion:1,publicFactsRevision:20}}});
  }
  return reply(404,{error:{message:'Only booking fixtures are available in this test'}});
 });
 await page.goto('http://127.0.0.1:4182/?booking=open',{waitUntil:'domcontentloaded'});
 await page.getByText('Online booking is paused.').waitFor();
 const retry=page.getByRole('button',{name:/Try loading booking again/});
 const failureVisible=await retry.isVisible();
 await retry.click();
 const treatment=page.getByRole('combobox',{name:'Treatment *'});
 await treatment.waitFor({state:'visible'});
 await treatment.selectOption('1');
 await page.getByRole('button',{name:'Next month'}).click();
 const scroll=page.locator('.booking-calendar-scroll');
 await scroll.focus();
 await page.keyboard.press('Tab');
 await page.keyboard.press('Tab');
 const keyboard=await page.evaluate(()=>{const s=document.querySelector('.booking-calendar-scroll'),el=document.activeElement,a=s.getBoundingClientRect(),b=el.getBoundingClientRect();return {focusedLabel:el.getAttribute('aria-label'),scrollLeft:s.scrollLeft,withinScroller:b.left>=a.left&&b.right<=a.right};});
 await page.getByRole('button',{name:'Wednesday, 13 January'}).click();
 await page.getByText(/cannot check live times right now/i).waitFor();
 const failureStatus=await page.locator('.booking-availability-status').innerText();
 await page.getByRole('button',{name:'Thursday, 14 January'}).click();
 await page.getByRole('button',{name:/08:00–09:15, available/}).waitFor();
 await page.getByRole('button',{name:/08:00–09:15, available/}).click();
 await page.getByRole('textbox',{name:'Full name *'}).fill('Local Test Guest');
 await page.getByRole('textbox',{name:'Phone / WhatsApp *'}).fill('0712345678');
 await page.getByRole('textbox',{name:'Email'}).fill('local-test@example.invalid');
 await page.getByRole('checkbox',{name:/I agree to share these details/}).check();
 await page.getByRole('button',{name:/Send to Casa Hijama/}).click();
 await page.getByText('LOCAL-MOCK-001').waitFor();
 const receipt=await page.locator('.booking-confirmation').innerText();
 const result={width,failureVisible,optionCalls,availabilityCalls,postCount,keyboard,failureStatus,receiptHasReference:receipt.includes('LOCAL-MOCK-001'),receiptPending:receipt.includes('Waiting for Casa Hijama to confirm'),receiptSpan:receipt.includes('08:00–09:15'),postedDate:logs[0]?.date,postedTime:logs[0]?.time,postedServiceId:logs[0]?.serviceId,postedRevision:logs[0]?.publicFactsRevision};
 if(!failureVisible||optionCalls!==2||availabilityCalls!==2||postCount!==1||keyboard.focusedLabel!=='Saturday, 02 January'||!keyboard.withinScroller||!failureStatus.includes('No slot')&&!failureStatus.includes('holds no slot')||!result.receiptHasReference||!result.receiptPending||!result.receiptSpan||result.postedDate!=='2027-01-14'||result.postedTime!=='08:00')throw new Error(`Booking recovery failed at ${width}px: ${JSON.stringify(result)}`);
 await page.screenshot({path:`./.experience/casa-mobile-2026-12-29/reviews/r2-client-recovery-${width}.png`});
 results.push(result);await page.close();
}
fs.writeFileSync('./.experience/casa-mobile-2026-12-29/reviews/r2-client-recovery-proof.json',JSON.stringify(results,null,2));
console.log(JSON.stringify(results));
await browser.close();
