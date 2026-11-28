import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { writeFileSync, mkdirSync } from 'node:fs';
import mysql from 'mysql2/promise';
import { chromium } from 'playwright';
import { passwordHash } from '../../../server/api-utils.mjs';

const rootPassword = process.env.TEST_DB_PASSWORD;
if (!rootPassword) throw new Error('TEST_DB_PASSWORD for isolated local MySQL is required');
const root = process.cwd();
const revision = execFileSync('git', ['rev-parse','HEAD'], {encoding:'utf8'}).trim();
const evidenceDir = '.experience/casa-booking-setup/evidence/r6';
mkdirSync(evidenceDir, {recursive:true});
const dbName = `casa_judge_${randomUUID().replaceAll('-','').slice(0,12)}`;
const dbAdmin = await mysql.createConnection({host:'127.0.0.1',port:3307,user:'root',password:rootPassword});
await dbAdmin.query(`CREATE DATABASE \`${dbName}\``);
const db = await mysql.createPool({host:'127.0.0.1',port:3307,user:'root',password:rootPassword,database:dbName,dateStrings:true});
const gateway = createServer(async (req,res)=>{for await(const _ of req){} res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify({success:true,messageId:randomUUID()}));});
await new Promise(resolve=>gateway.listen(0,'127.0.0.1',resolve));
const port=4193, base=`http://127.0.0.1:${port}`;
const child=spawn(process.execPath,['server.mjs'],{cwd:root,env:{...process.env,PORT:String(port),DB_HOST:'127.0.0.1',DB_PORT:'3307',DB_NAME:dbName,DB_USER:'root',DB_PASSWORD:rootPassword,CMS_BOOTSTRAP_EMAIL:'judge@casahijama.local',CMS_BOOTSTRAP_PASSWORD_HASH:passwordHash('JudgeSecure12345!'),CASA_EMAIL_ENABLED:'true',CASA_EMAIL_POLL_MS:'3600000',CASA_EMAIL_GATEWAY_URL:`http://127.0.0.1:${gateway.address().port}/send`,NODE_ENV:'test'},stdio:'ignore'});
let browser;
const log=[];
let cookie='',csrf='';
const api=async(path,method='GET',payload,expected=200)=>{
 const headers={Accept:'application/json',...(payload!==undefined?{'Content-Type':'application/json',Origin:base}:{}),...(cookie?{Cookie:cookie,'X-CSRF-Token':csrf}:{})};
 const response=await fetch(base+path,{method,headers,body:payload===undefined?undefined:JSON.stringify(payload)});
 const json=await response.json(); assert.equal(response.status,expected,`${method} ${path} ${JSON.stringify(json)}`);
 return {response,data:json.data??json};
};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const waitSettings=async predicate=>{for(let n=0;n<50;n++){const value=(await api('/api/admin/settings')).data.settings;if(predicate(value))return value;await sleep(100)}throw new Error('Timed out waiting for saved settings')};
const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Johannesburg',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const addDays=n=>{const d=new Date(`${today}T00:00:00Z`);d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)};
const openDay=from=>{for(let n=from;n<from+7;n++){const d=addDays(n);const weekday=new Date(`${d}T00:00:00Z`).getUTCDay();if(weekday!==0)return d;}};
const closure=openDay(5), alternate=openDay(12);
const hours=Object.fromEntries(Array.from({length:7},(_,day)=>[day,day===0?[]:[['09:00','17:00']]]));
const shot=async(page,name,state,action,expected,actual,opts={})=>{
 const viewport=await page.evaluate(()=>({width:innerWidth,height:innerHeight}));
 const route=new URL(page.url()).pathname+(new URL(page.url()).search||'');
 const timestamp=new Date().toISOString();
 await (opts.element? page.locator(opts.element).screenshot({path:`${evidenceDir}/${name}.png`}) : page.screenshot({path:`${evidenceDir}/${name}.png`,fullPage:opts.fullPage??true}));
 log.push({route,state,viewport,timestamp,action,expected,actual,result:'PASS',screenshot:name,revision});
};
const context=async(width,theme='light')=>{
 const ctx=await browser.newContext({viewport:{width,height:844},reducedMotion:'reduce',colorScheme:theme});
 const [name,value]=cookie.split('=');await ctx.addCookies([{name,value,url:base}]);return ctx;
};
try {
 let ready=false;for(let i=0;i<80;i++){try{if((await fetch(base+'/api/health')).ok){ready=true;break}}catch{}await sleep(250)}assert(ready,'isolated server not ready');
 await db.execute("UPDATE admin_users SET must_change_password=0 WHERE email='judge@casahijama.local'");
 const login=await api('/api/admin/login','POST',{email:'judge@casahijama.local',password:'JudgeSecure12345!'});
 cookie=login.response.headers.get('set-cookie').split(';')[0];csrf=login.data.csrfToken;
 for(let i=0;i<40;i++){const status=(await api('/api/admin/notifications')).data;if(status.lastRunAt)break;await sleep(100)}
 browser=await chromium.launch({headless:true});
 for(const width of [1440,390]){
  const ctx=await context(width);const p=await ctx.newPage();await p.goto(base+'/super-admin');await p.locator('.admin-booking-state').waitFor();
  assert.match(await p.locator('.admin-booking-state').innerText(),/Live booking is off/);
  await shot(p,`dashboard-initial-${width}`,'initial dashboard','Open CMS with no saved weekly hours','Booking off and direct setup link',await p.locator('.admin-booking-state').innerText());
  await p.locator('[data-admin-view=availability]').first().focus();await p.keyboard.press('Enter');await p.locator('form[data-admin-form=weekly-hours]').waitFor();
  assert.equal(await p.locator('.admin-setup-day').count(),7);assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await shot(p,`setup-initial-${width}`,'initial setup','Keyboard Enter on Booking setup','Seven weekly rows, closures and live switch',`rows=${await p.locator('.admin-setup-day').count()}; no horizontal overflow`);
  if(width===390){
   for(let day=1;day<=6;day++){const row=p.locator(`.admin-setup-day[data-day-index="${day}"]`);await row.locator('input[type=checkbox]').check();await row.locator('input[type=time]').nth(0).fill('09:00');await row.locator('input[type=time]').nth(1).fill('17:00');}
   await p.locator('form[data-admin-form=weekly-hours] button[type=submit]').click();await waitSettings(s=>s.opening_hours[1]?.length>0);
   assert.deepEqual((await api('/api/admin/settings')).data.settings.opening_hours[0],[]);
   await shot(p,'weekly-sunday-off','weekly hours saved','Save Monday-Saturday hours, Sunday off','Weekly hours saved; Sunday remains off',await p.locator('form[data-admin-form=weekly-hours] .admin-section-state').innerText());
   await p.locator('form[data-admin-form=live-booking] input[name=booking_enabled]').check();await p.locator('form[data-admin-form=live-booking] button[type=submit]').click();
   await p.locator('form[data-admin-form=live-booking] .admin-section-state').getByText(/open/i).waitFor();
   await shot(p,'live-enabled','live requests on','Explicitly enable live requests','Live booking open',await p.locator('.admin-page-heading .admin-status').innerText());
   const field=p.locator('form[data-admin-form=closed-dates] input[name=newClosedDate]');await field.fill(closure);await p.locator('[data-admin-action=add-closed-date]').click();
   await p.locator('form[data-admin-form=closed-dates] button[type=submit]').click();await waitSettings(s=>s.closed_dates.includes(closure));
   await shot(p,'closure-saved','closure saved','Add and save one-off closure','Closure appears in saved list',await p.locator('.admin-closed-list').innerText());
   await p.locator('[data-admin-action=remove-closed-date]').click();await p.locator('form[data-admin-form=closed-dates] button[type=submit]').click();
   await waitSettings(s=>s.closed_dates.length===0);
   await shot(p,'closure-removed','closure removed','Remove and save closure','Date removed from saved settings',await p.locator('.admin-closed-list').innerText());
  }
  await ctx.close();
 }
 // Real API availability and crafted-request checks against the same isolated database.
 await api('/api/admin/settings','PATCH',{closed_dates:[closure]});
 const options=(await api('/api/booking/options')).data;assert(options.closedDates.includes(closure));
 const closed=(await api(`/api/booking/availability?date=${closure}&serviceId=1&therapistId=1`)).data;assert.equal(closed.closed,true);
 const request=(date,time,requestId=randomUUID())=>({requestId,name:'Independent Guest',phone:'0712345678',email:'guest@example.test',serviceId:1,therapistId:1,date,time,people:1,consent:true});
 const denied=(await api('/api/booking/request','POST',request(closure,'09:00'),400)).data;assert.match(denied.error.message,/closed/i);
 const pctx=await context(390);const pub=await pctx.newPage();await pub.goto(base+'/?booking=open');await pub.waitForFunction(()=>document.querySelector('#booking-form [name=treatment]')?.options.length>1);await pub.locator('[name=treatment]').selectOption('1');
 if(closure.slice(0,7)!==today.slice(0,7))await pub.locator('.booking-date-next').click();const choice=pub.locator(`[data-booking-day="${closure}"]`);assert.equal(await choice.getAttribute('aria-disabled'),'true');await choice.focus();await pub.keyboard.press('Enter');assert.equal(await pub.locator('[name=date]').inputValue(),'');
 await pub.locator('.booking-availability-status').scrollIntoViewIfNeeded();
 await shot(pub,'public-closure-keyboard','closed public day','Focus closed date and press Enter; crafted API booking returns 400','No date selected; reason announced; API rejects',`${await pub.locator('.booking-availability-status').innerText()}; API ${denied.error.code}`,{element:'#booking-dialog'});
 await pctx.close();
 await api('/api/admin/settings','PATCH',{closed_dates:[]});const reopened=(await api(`/api/booking/availability?date=${closure}&serviceId=1&therapistId=1`)).data;
 assert(reopened.slots.some(s=>s.available));const chosen=reopened.slots.find(s=>s.available).time;
 const rctx=await context(390);const rp=await rctx.newPage();await rp.goto(base+'/?booking=open');await rp.waitForFunction(()=>document.querySelector('#booking-form [name=treatment]')?.options.length>1);await rp.locator('[name=treatment]').selectOption('1');if(closure.slice(0,7)!==today.slice(0,7))await rp.locator('.booking-date-next').click();await rp.locator(`[data-booking-day="${closure}"]`).click();await rp.locator(`[data-booking-time="${chosen}"]`).first().waitFor();
 await rp.locator('.booking-time-heading').scrollIntoViewIfNeeded();
 await shot(rp,'public-reopened-slots','reopened public day','Remove closure and choose day','Exact session start/end slots return',await rp.locator('.booking-availability-status').innerText(),{element:'#booking-dialog'});await rctx.close();
 const booked=(await api('/api/booking/request','POST',request(closure,chosen),201)).data;assert(booked.reference);
 const conflictCtx=await context(390);const cp=await conflictCtx.newPage();await cp.goto(base+'/super-admin');await cp.locator('.admin-booking-state').waitFor();await cp.locator('[data-admin-view=availability]').first().click();await cp.locator('form[data-admin-form=closed-dates]').waitFor();await cp.locator('input[name=newClosedDate]').fill(closure);await cp.locator('[data-admin-action=add-closed-date]').click();await cp.locator('form[data-admin-form=closed-dates] button[type=submit]').click();await cp.locator('form[data-admin-form=closed-dates] .admin-section-feedback:not([hidden])').waitFor();
 assert.match(await cp.locator('form[data-admin-form=closed-dates] .admin-section-feedback').innerText(),/future appointment|reschedule/i);
 await shot(cp,'closure-conflict','closure conflict','Save closure over future requested booking','Inline actionable conflict and booking reference',await cp.locator('form[data-admin-form=closed-dates] .admin-section-feedback').innerText());
 const bookingRows=(await api('/api/admin/bookings')).data.bookings;const booking=bookingRows.find(b=>b.reference===booked.reference);assert(booking);
 const alt=(await api(`/api/booking/availability?date=${alternate}&serviceId=1&therapistId=1`)).data.slots.find(s=>s.available);assert(alt);
 await api(`/api/admin/bookings/${booking.id}/schedule`,'PATCH',{serviceId:1,therapistId:1,date:alternate,time:alt.time});
 await cp.locator('form[data-admin-form=closed-dates] button[type=submit]').click();await waitSettings(s=>s.closed_dates.includes(closure));
 await shot(cp,'conflict-recovered','conflict recovered','Reschedule existing request, then save closure','Closure saved without moving original booking automatically',await cp.locator('form[data-admin-form=closed-dates] .admin-section-state').innerText());
 const rejected=(await api(`/api/admin/bookings/${booking.id}/schedule`,'PATCH',{serviceId:1,therapistId:1,date:closure,time:chosen},400)).data;assert.match(rejected.error.message,/closed/i);
 await cp.locator('[data-admin-action=remove-closed-date]').click();await cp.locator('form[data-admin-form=closed-dates] button[type=submit]').click();await waitSettings(s=>!s.closed_dates.includes(closure));
 const openAgain=(await api(`/api/booking/availability?date=${closure}&serviceId=1&therapistId=1`)).data;assert(openAgain.slots.some(s=>s.available));
 await shot(cp,'reopened-after-conflict','reopened after conflict','Remove closure after conflict recovery','Availability restored; crafted reschedule rejected while closed',`available=${openAgain.slots.filter(s=>s.available).length}; rejected=${rejected.error.code}`);
 await conflictCtx.close();
 // Error recovery in the public dialog: failed availability becomes a truthful WhatsApp enquiry.
 const errCtx=await context(390,'dark');const ep=await errCtx.newPage();await ep.route('**/api/booking/availability?**',r=>r.fulfill({status:503,json:{error:{message:'Unavailable'}}}));await ep.goto(base+'/?booking=open');await ep.waitForFunction(()=>document.querySelector('#booking-form [name=treatment]')?.options.length>1);await ep.locator('[name=treatment]').selectOption('1');if(closure.slice(0,7)!==today.slice(0,7))await ep.locator('.booking-date-next').click();await ep.locator(`[data-booking-day="${closure}"]`).click();await ep.locator('.booking-availability-status').getByText(/cannot check live/i).waitFor();
 await ep.locator('.booking-availability-status').scrollIntoViewIfNeeded();
 await shot(ep,'public-error-dark','availability error fallback','Fail availability request in dark reduced-motion browser','Truthful preferred-arrival enquiry with no held slot',await ep.locator('.booking-availability-status').innerText(),{element:'#booking-dialog'});await errCtx.close();
 writeFileSync(`${evidenceDir}/browser-log.json`,JSON.stringify(log,null,2));
 assert.equal(execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),revision,'source changed during run');
 console.log(JSON.stringify({result:'PASS',revision,database:dbName,observations:log.length,closure,alternate,booked:booked.reference}));
} finally {
 if(browser)await browser.close();child.kill();await new Promise(r=>gateway.close(r));await db.end();await dbAdmin.query(`DROP DATABASE IF EXISTS \`${dbName}\``);await dbAdmin.end();
}

