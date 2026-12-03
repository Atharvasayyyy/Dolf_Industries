import { test, expect, type Page, type BrowserContext, type APIRequestContext } from '@playwright/test';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { randomBytes } from 'node:crypto';
import type { Role, User, Me, Permission, Audit } from '../src/lib/types';

test.describe.configure({mode:'serial'});
const suffix=Date.now().toString(36), secret=()=>randomBytes(24).toString('base64url');
const base='http://127.0.0.1:18000/api/v1';
const admin=JSON.parse(readFileSync(join(tmpdir(),'dolf-rbac-audit-admin.json'),'utf8'));
const accounts={email:`accounts1-${suffix}@rbac.example.com`,password:secret(),name:`accounts1-${suffix}`};
const stores={email:`stores1-${suffix}@rbac.example.com`,password:secret(),name:`stores1-${suffix}`};
let ap:Page,sp:Page,mp:Page,ac:BrowserContext,sc:BrowserContext,mc:BrowserContext;
let request:APIRequestContext,token:string,accountRole:Role,storeRole:Role,managerRole:Role,accountUser:User,storeUser:User,adminMe:Me,permissions:Record<string,string>,systemRole:Role;
const browserErrors:string[]=[];
const tokens=new Map<string,string>();
const evidence=resolve('../docs/AUDIT/e2e-rbac');mkdirSync(evidence,{recursive:true});
async function call(method:string,path:string,data?:unknown,bearer=token){return request.fetch(base+path,{method,headers:{Authorization:`Bearer ${bearer}`},...(data?{data}:{})});}
async function json(method:string,path:string,data?:unknown){if(method==='PUT'&&/^\/users\/[^/]+$/.test(path)){const user=await json('GET',path);data={name:user.name,role_id:user.role_id,is_active:user.is_active,...data as object};}const response=await call(method,path,data);expect(response.ok(),`${method} ${path}: ${response.status()}`).toBeTruthy();return response.json();}
async function login(page:Page,user:{email:string;password:string}){await page.goto('/login');await page.getByLabel('Email address',{exact:true}).fill(user.email);await page.getByLabel('Password',{exact:true}).fill(user.password);const response=page.waitForResponse(r=>r.url().includes('/auth/v1/token?grant_type=password')&&r.request().method()==='POST');await page.getByRole('button',{name:'Sign in',exact:true}).click();tokens.set(user.email,(await (await response).json()).access_token);await expect(page).not.toHaveURL(/\/login$/);await expect(page.getByRole('button',{name:'User menu'}).or(page.getByLabel('User menu'))).toBeVisible();}
async function focus(page:Page){await page.evaluate(()=>window.dispatchEvent(new Event('focus')));}
async function capture(page:Page,name:string){await page.screenshot({path:join(evidence,`${name}.png`),fullPage:true});}
async function editRole(codes:string[]){accountRole=await json('PUT',`/roles/${accountRole.id}`,{name:accountRole.name,description:accountRole.description,permission_ids:codes.map(code=>permissions[code])});}
async function createUser(roleId:string,user:{email:string;password:string;name:string}){return json('POST','/users',{...user,role_id:roleId});}
async function uiUser(page:Page,user:typeof accounts,roleId:string){await page.goto('/users');await page.getByRole('button',{name:'Create staff user',exact:true}).click();await page.getByLabel('Staff name',{exact:true}).fill(user.name);await page.getByLabel('Staff email address').fill(user.email);await page.getByLabel('Assigned role').selectOption(roleId);await page.getByLabel('New password',{exact:true}).fill(user.password);await page.getByLabel('Confirm password',{exact:true}).fill(user.password);await page.getByRole('button',{name:'Create staff account',exact:true}).click();await expect(page.getByRole('dialog')).toHaveCount(0);}

test.beforeAll(async({browser,playwright})=>{
  request=await playwright.request.newContext();
  const auth=await request.post(`${process.env.VITE_SUPABASE_URL}/auth/v1/token?grant_type=password`,{headers:{apikey:process.env.VITE_SUPABASE_ANON_KEY!},data:admin});
  expect(auth.ok(),'Bootstrap password login').toBeTruthy();token=(await auth.json()).access_token;
  adminMe=await json('GET','/auth/me');const catalogue:Record<string,Permission[]>=await json('GET','/permissions');permissions=Object.fromEntries(Object.values(catalogue).flat().map((p)=>[`${p.module}.${p.action}`,p.id]));
  systemRole=adminMe.role;
  for(const user of (await json('GET',`/users?role_id=${systemRole.id}&is_active=true&page_size=100`)).items.filter((u:User)=>u.id!==adminMe.id))await json('PUT',`/users/${user.id}`,{is_active:false});
  ac=await browser.newContext();sc=await browser.newContext();mc=await browser.newContext();ap=await ac.newPage();sp=await sc.newPage();mp=await mc.newPage();await login(ap,admin);
  for(const page of [ap,sp,mp]){page.on('pageerror',error=>browserErrors.push(error.message));page.on('console',message=>{if(message.type()==='error'&&!/Failed to load resource: the server responded with a status of (400|401|403)/.test(message.text()))browserErrors.push(message.text());});}
});
test.afterAll(async()=>{await ac?.close();await sc?.close();await mc?.close();await request?.dispose();});

test('R4.1 create Accounts role and password staff through the UI; enforce menus and API',async()=>{
  await ap.goto('/roles');await ap.getByRole('button',{name:'Create role',exact:true}).click();await ap.getByLabel('Role name').fill(`Accounts-${suffix}`);
  for(const label of ['Jobs view','Invoices view','Accounts view','Accounts export'])await ap.getByLabel(label,{exact:true}).check();
  await ap.getByRole('button',{name:'Save role',exact:true}).click();await expect(ap.getByRole('dialog')).toHaveCount(0);
  accountRole=(await json('GET',`/roles?q=Accounts-${suffix}`)).items.find((r:Role)=>r.name===`Accounts-${suffix}`);expect(accountRole).toBeTruthy();
  await uiUser(ap,accounts,accountRole.id);accountUser=(await json('GET',`/users?q=${accounts.email}`)).items[0];await login(sp,accounts);
  await sp.goto('/jobs');await expect(sp.getByRole('button',{name:'Create job',exact:false})).toHaveCount(0);await expect(sp.getByRole('link',{name:'Stores',exact:true})).toHaveCount(0);
  const auth=await request.post(`${process.env.VITE_SUPABASE_URL}/auth/v1/token?grant_type=password`,{headers:{apikey:process.env.VITE_SUPABASE_ANON_KEY!},data:accounts});const staffToken=(await auth.json()).access_token;
  expect((await call('GET','/stores/stock',undefined,staffToken)).status()).toBe(403);await sp.goto('/stores');await expect(sp.getByText(/403/)).toBeVisible();await capture(sp,'R4-1-forbidden');
});
test('R4.2 live grant shows Create Job; live revoke removes Invoices without login',async()=>{
  await sp.goto('/jobs');await editRole(['jobs.view','jobs.create','invoices.view','accounts.view','accounts.export']);await focus(sp);await expect(sp.getByRole('button',{name:/Create job/i}).or(sp.getByRole('link',{name:/Create job/i}))).toBeVisible();
  await editRole(['jobs.view','jobs.create','accounts.view','accounts.export']);await focus(sp);await expect(sp.getByRole('link',{name:'Invoices',exact:true})).toHaveCount(0);
  expect((await call('GET','/invoices',undefined,tokens.get(accounts.email))).status()).toBe(403);
  await sp.goto('/invoices');await expect(sp.getByText(/403/)).toBeVisible();await capture(sp,'R4-2-live-revoke');
});
test('R4.3 Stores Manager records inward/outward and has no job edit or audit',async()=>{
  storeRole=await json('POST','/roles',{name:`Stores Manager-${suffix}`,permission_ids:['stores.view','stores.create','stores.edit','jobs.view','attachments.view','attachments.create'].map(code=>permissions[code])});
  await uiUser(ap,stores,storeRole.id);storeUser=(await json('GET',`/users?q=${stores.email}`)).items[0];await login(mp,stores);
  const customer=await json('POST','/customers',{name:`RBAC customer-${suffix}`});const job=await json('POST','/jobs',{job_number:`RBAC-${suffix}`,customer_id:customer.id,po_value:100,tags:[]});const material=await json('POST','/materials',{name:`RBAC material-${suffix}`,unit_of_measure:'kg'});
  await mp.goto('/stores');await mp.getByRole('button',{name:'Material inward',exact:true}).click();await mp.locator('label').filter({hasText:'Material *'}).getByRole('combobox').fill(material.name);await mp.getByRole('option',{name:material.name,exact:true}).click();await mp.getByLabel('Received quantity *').fill('10');await mp.getByLabel('Accepted quantity *').fill('10');await mp.getByLabel('GRN number *').fill(`GRN-${suffix}`);await mp.getByRole('button',{name:/Record inward|Save inward|Receive material/i}).click();await expect(mp.getByRole('alert')).toContainText('recorded');
  await mp.getByRole('button',{name:'Material issue',exact:true}).click();await mp.locator('label').filter({hasText:'Job *'}).getByRole('combobox').fill(job.job_number);await mp.getByRole('option').filter({hasText:job.job_number}).click();await mp.locator('label').filter({hasText:'Material *'}).getByRole('combobox').fill(material.name);await mp.getByRole('option',{name:material.name,exact:true}).click();await mp.getByLabel('Quantity *',{exact:true}).fill('2');await mp.getByLabel('Received by *').fill('Audit production');await mp.getByRole('button',{name:'Issue material',exact:true}).click();await expect(mp.getByRole('alert')).toContainText('recorded');
  await mp.goto(`/jobs/${job.id}`);await expect(mp.getByRole('button',{name:'Edit',exact:true})).toHaveCount(0);await expect(mp.getByRole('tab',{name:'History'})).toHaveCount(0);await mp.goto('/audit');await expect(mp.getByText(/403/)).toBeVisible();await capture(mp,'R4-3-stores-restricted');
  expect((await call('PUT',`/jobs/${job.id}`,{customer_id:customer.id},tokens.get(stores.email))).status()).toBe(403);expect((await call('GET','/audit-logs',undefined,tokens.get(stores.email))).status()).toBe(403);
});
test('R4.4 staff role switches immediately in the existing session',async()=>{await json('PUT',`/users/${storeUser.id}`,{role_id:accountRole.id});await focus(mp);await mp.goto('/accounts');await expect(mp.getByRole('heading',{name:'Accounts',exact:true})).toBeVisible();await expect(mp.getByRole('link',{name:'Stores',exact:true})).toHaveCount(0);await capture(mp,'R4-4-role-switch');});
test('R4.5 deactivate sends logged-in staff to login; reactivation permits login',async()=>{await json('PUT',`/users/${accountUser.id}`,{is_active:false});await focus(sp);await expect(sp).toHaveURL(/\/login$/);await expect(sp.getByRole('alert').filter({hasText:'Your account is inactive.'})).toBeVisible();await capture(sp,'R4-5-inactive');await json('PUT',`/users/${accountUser.id}`,{is_active:true});await login(sp,accounts);});
test('R4.6 reset password invalidates old password and permits new login',async()=>{const next=secret();await ap.goto('/users');await ap.getByLabel('Search records').fill(accounts.email);await ap.getByRole('button',{name:`Reset password for ${accounts.name}`}).click();await ap.getByLabel('New password',{exact:true}).fill(next);await ap.getByLabel('Confirm password',{exact:true}).fill(next);await ap.getByRole('button',{name:'Reset staff password',exact:true}).click();await expect(ap.getByRole('dialog')).toHaveCount(0);
  const old=await request.post(`${process.env.VITE_SUPABASE_URL}/auth/v1/token?grant_type=password`,{headers:{apikey:process.env.VITE_SUPABASE_ANON_KEY!},data:accounts});expect(old.ok()).toBe(false);accounts.password=next;await sc.clearCookies();await sp.evaluate(()=>localStorage.clear());await login(sp,accounts);await capture(sp,'R4-6-password-reset');});
test('R4.7 delegated manager cannot grant unheld permissions, assign Super Admin or edit own role',async({browser})=>{
  managerRole=await json('POST','/roles',{name:`Role Manager-${suffix}`,permission_ids:['roles.view','roles.edit','users.view','users.create','users.edit'].map(c=>permissions[c])});const manager={name:`rolemgr1-${suffix}`,email:`rolemgr1-${suffix}@rbac.example.com`,password:secret()};await createUser(managerRole.id,manager);
  const ctx=await browser.newContext(),page=await ctx.newPage();await login(page,manager);await page.goto('/roles');await page.getByLabel('Search records').fill(accountRole.name);await page.getByRole('button',{name:`Edit role ${accountRole.name}`}).click();await expect(page.getByLabel('Audit view',{exact:true})).toBeDisabled();await page.getByRole('button',{name:'Cancel',exact:true}).click();await page.getByLabel('Search records').fill(managerRole.name);await page.getByRole('button',{name:`View role ${managerRole.name}`}).click();await expect(page.getByRole('button',{name:'Save role',exact:true})).toBeDisabled();await page.getByRole('button',{name:'Cancel',exact:true}).click();await page.goto('/users');await page.getByRole('button',{name:'Create staff user',exact:true}).click();await expect(page.getByLabel('Assigned role').locator('option').filter({hasText:'Super Admin'})).toHaveCount(0);await page.getByRole('button',{name:'Cancel',exact:true}).click();
  const auth=await request.post(`${process.env.VITE_SUPABASE_URL}/auth/v1/token?grant_type=password`,{headers:{apikey:process.env.VITE_SUPABASE_ANON_KEY!},data:manager});const bearer=(await auth.json()).access_token;
  for(const [path,data] of [[`/roles/${accountRole.id}`,{name:accountRole.name,permission_ids:[permissions['audit.view']]}],[`/roles/${managerRole.id}`,{name:managerRole.name,permission_ids:managerRole.permission_ids}] ] as const)expect((await call('PUT',path,data,bearer)).status()).toBe(403);
  expect((await call('POST','/users',{name:'Denied',email:`denied-${suffix}@rbac.example.com`,password:secret(),role_id:systemRole.id},bearer)).status()).toBe(403);await capture(page,'R4-7-delegation');await ctx.close();
});
test('R4.8 last administrator controls are protected; second admin can demote first',async({browser})=>{
  await ap.goto('/users');await ap.getByLabel('Search records').fill(admin.email);await ap.getByRole('button',{name:`Edit staff ${adminMe.name}`}).click();await expect(ap.getByLabel('Assigned role')).toBeDisabled();await expect(ap.getByLabel('Active staff account')).toBeDisabled();await capture(ap,'R4-8-last-admin');await ap.getByRole('button',{name:'Cancel',exact:true}).click();
  for(const data of [{is_active:false},{role_id:accountRole.id}])expect((await call('PUT',`/users/${adminMe.id}`,{name:adminMe.name,role_id:systemRole.id,is_active:true,...data})).status()).toBe(409);
  const second={name:`Second admin-${suffix}`,email:`admin2-${suffix}@rbac.example.com`,password:secret()};await createUser(systemRole.id,second);const ctx=await browser.newContext(),page=await ctx.newPage();await login(page,second);
  const auth=await request.post(`${process.env.VITE_SUPABASE_URL}/auth/v1/token?grant_type=password`,{headers:{apikey:process.env.VITE_SUPABASE_ANON_KEY!},data:second});const secondToken=(await auth.json()).access_token;
  expect((await call('PUT',`/users/${adminMe.id}`,{name:adminMe.name,role_id:accountRole.id,is_active:true},secondToken)).ok()).toBe(true);
  // Restore the disposable bootstrap owner so the complete run is repeatable.
  expect((await call('PUT',`/users/${adminMe.id}`,{name:adminMe.name,role_id:systemRole.id,is_active:true},secondToken)).ok()).toBe(true);await ctx.close();
});
test('R4.9 audit UI exposes actor target and before/after including denied actions',async()=>{
  await ac.tracing.start({screenshots:true,snapshots:true,sources:false});
  await ap.goto('/audit');await expect(ap.getByRole('heading',{name:'Audit log',exact:true})).toBeVisible();await ap.getByRole('button',{name:/View audit change/}).first().click();await expect(ap.getByRole('heading',{name:'Before',exact:true})).toBeVisible();await expect(ap.getByRole('heading',{name:'After',exact:true})).toBeVisible();await expect(ap.getByRole('dialog').getByText('Actor',{exact:true})).toBeVisible();await capture(ap,'R4-9-audit-diff');
  const rows=await json('GET','/audit-logs?page_size=100');expect(rows.items.some((r:Audit)=>r.action==='RBAC_DENIED')).toBe(true);expect(rows.items.every((r:Audit)=>!JSON.stringify(r).includes(accounts.password))).toBe(true);
  const staffEvents=await json('GET',`/audit-logs?record_id=${accountUser.id}&page_size=100`);const actions=staffEvents.items.map((r:Audit)=>r.action);for(const action of ['USER_CREATED','USER_DEACTIVATED','USER_ACTIVATED','PASSWORD_RESET'])expect(actions).toContain(action);
  expect(staffEvents.items.filter((r:Audit)=>['USER_CREATED','USER_DEACTIVATED','USER_ACTIVATED','PASSWORD_RESET'].includes(r.action)).every((r:Audit)=>r.actor_id===adminMe.id&&r.after_data)).toBe(true);
  const roleEvents=await json('GET',`/audit-logs?record_id=${accountRole.id}&action=ROLE_PERMISSIONS_CHANGED&page_size=100`);expect(roleEvents.items.length).toBeGreaterThanOrEqual(3);expect(roleEvents.items.every((r:Audit)=>r.actor_id===adminMe.id&&r.before_data&&r.after_data)).toBe(true);
  const assignmentEvents=await json('GET',`/audit-logs?record_id=${storeUser.id}&action=USER_ROLE_CHANGED&page_size=100`);expect(assignmentEvents.items.some((r:Audit)=>r.actor_id===adminMe.id&&r.before_data&&r.after_data)).toBe(true);
  await ac.tracing.stop({path:join(tmpdir(),'dolf-rbac-audit-trace.zip')});expect(browserErrors).toEqual([]);
});

test('R3 role UI matrix: menus, job tabs, action controls and direct forbidden routes',async({browser})=>{
  const observed:Record<string,unknown>[]=[];
  const client=await json('POST','/customers',{name:`Matrix client-${suffix}`});const job=await json('POST','/jobs',{job_number:`MATRIX-${suffix}`,customer_id:client.id,po_value:100,tags:[]});
  for(const [label,codes,landing,forbidden] of [
    ['Accounts-only',['jobs.view','invoices.view','accounts.view','accounts.export'],'/accounts','/stores'],
    ['Stores-only',['stores.view','stores.create','stores.edit'],'/stores','/quality'],
    ['Production-only',['production.view','production.create','production.edit'],'/production','/stores'],
    ['Quality-only',['quality.view','quality.create','quality.approve'],'/quality','/production'],
    ['Roles-manager',['roles.view','roles.edit','users.view','users.create','users.edit'],'/roles','/audit'],
    ['No-permission',[],'/','/jobs'],
  ] as const){
    const role=await json('POST','/roles',{name:`${label}-${suffix}`,permission_ids:codes.map(c=>permissions[c])});const user={name:`${label}-${suffix}`,email:`matrix-${label.toLowerCase()}-${suffix}@rbac.example.com`,password:secret()};await createUser(role.id,user);
    const ctx=await browser.newContext(),page=await ctx.newPage();const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));await login(page,user);await page.goto(landing);await expect(page.locator('main h1')).toBeVisible();
    await expect(page.locator('main [role="status"]')).toHaveCount(0);await expect(page.locator('main [role="alert"]')).toHaveCount(0);
    const menus=await page.getByRole('complementary',{name:'Main navigation'}).getByRole('navigation').getByRole('link').allTextContents();
    const actions=await page.locator('main').getByRole('button').allTextContents();await capture(page,`R3-${label}`);
    await page.goto(`/jobs/${job.id}`);if(!codes.includes('jobs.view' as never))await expect(page.getByText(/403/)).toBeVisible();else await expect(page.getByRole('tab',{name:'Overview',exact:true})).toBeVisible();const tabs=await page.getByRole('tab').allTextContents();if(codes.includes('jobs.view' as never)){expect(tabs.includes('History')).toBe(false);expect(tabs.includes('Documents')).toBe(false);expect(tabs).toContain('Invoices');}
    await page.goto(forbidden);await expect(page.getByText(/403/)).toBeVisible();expect(errors).toEqual([]);observed.push({role:label,menus,tabs,actions,forbidden,forbiddenResult:403,consoleErrors:errors});await ctx.close();
  }
  await ap.goto(`/jobs/${job.id}`);await expect(ap.getByRole('tab',{name:'History',exact:true})).toBeVisible();observed.unshift({role:'Super Admin',menus:await ap.getByRole('complementary',{name:'Main navigation'}).getByRole('navigation').getByRole('link').allTextContents(),tabs:await ap.getByRole('tab').allTextContents(),actions:await ap.locator('main').getByRole('button').allTextContents()});
  writeFileSync(join(evidence,'ui-matrix.json'),JSON.stringify(observed,null,2));
});


test('CR2A A4 A5 A9 A12: history, clean plan edits, manual numbers, command search and print', async () => {
  const errors:string[]=[];
  ap.on('pageerror', error => errors.push(error.message));
  const customer=await json('POST','/customers',{name:`CR2A customer ${suffix}`});
  await ap.goto('/jobs/new');
  await ap.getByRole('button',{name:'Continue',exact:true}).click();
  await expect(ap.getByRole('alert')).toHaveText('Job Number is required');
  const number=`CR2A-${suffix}/26-27`;
  await ap.getByLabel('Job Number *',{exact:true}).fill(number);
  await ap.getByRole('combobox',{name:'Customer',exact:true}).fill(customer.name);
  await ap.getByRole('option',{name:customer.name,exact:true}).click();
  for(let i=0;i<4;i++)await ap.getByRole('button',{name:'Continue',exact:true}).click();
  await ap.getByRole('button',{name:'Create job',exact:true}).click();
  await expect(ap).toHaveURL(/\/jobs\/[0-9a-f-]+$/);
  await expect(ap.getByRole('dialog')).toHaveCount(0);
  const job=(await json('GET',`/jobs?q=${encodeURIComponent(number)}`)).items[0];
  expect(job.job_number).toBe(number);
  const tag=await json('POST',`/jobs/${job.id}/tags`,{tag_number:'CR2A-TAG',quantity:1,item_rate:10});
  await json('PUT',`/production/tags/${tag.id}/plan`,{status:'planned',manufacturing_days:0});
  for(let i=0;i<11;i++)await json('POST',`/production/tags/${tag.id}/updates`,{update_date:`2026-12-${String(i+1).padStart(2,'0')}`,current_status:'in_production',progress_note:`CR2A update ${i+1}`});
  await ap.goto('/production');
  await ap.getByLabel('Search production jobs').fill(number);
  await ap.getByRole('button').filter({hasText:number}).click();
  await ap.getByRole('button',{name:'Tag CR2A-TAG',exact:true}).click();
  await expect(ap.getByText('CR2A update 11',{exact:true})).toBeVisible();
  const history=ap.locator('section').filter({has:ap.getByRole('heading',{name:'Update history',exact:true})});
  await history.getByRole('button',{name:'Next',exact:true}).click();
  await expect(ap.getByText('CR2A update 1',{exact:true})).toBeVisible();
  await ap.getByLabel('Manufacturing days',{exact:true}).fill('2');
  const saved=ap.waitForResponse(r=>r.url().endsWith(`/production/tags/${tag.id}/plan`)&&r.request().method()==='PUT');
  await ap.getByRole('button',{name:'Save plan',exact:true}).click();
  expect((await saved).ok()).toBeTruthy();
  const plan=await json('GET',`/production/tags/${tag.id}/plan`);
  expect(plan.manufacturing_days).toBe(2);expect(plan.planned_start_date).toBeNull();
  await ap.keyboard.press('Control+k');
  await ap.getByRole('combobox',{name:'Search jobs, tags, POs or modules'}).fill(number);
  await ap.getByRole('option').filter({hasText:number}).click();
  await expect(ap).toHaveURL(`/jobs/${job.id}`);
  await ap.goto(`/jobs/${job.id}/print`);
  await expect(ap.getByRole('heading',{name:number,exact:true})).toBeVisible();
  await expect(ap.getByRole('heading',{name:'Commercial terms',exact:true})).toBeVisible();
  await expect(ap.locator('aside')).toHaveCount(0);
  await ap.emulateMedia({media:'print'});
  await expect(ap.getByRole('button',{name:'Print summary',exact:true})).toBeHidden();
  await ap.emulateMedia({media:'screen'});
  expect(errors).toEqual([]);
  expect(browserErrors).toEqual([]);
});
