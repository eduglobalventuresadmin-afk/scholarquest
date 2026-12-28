import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import {localDatabase} from './local-db.mjs';
import worker from '../public/_worker.js';
const env={DB:localDatabase(':memory:'),DEMO_ACCESS_CODE:'test-owner-password-1234'},base='https://test.example';
const req=(path,body,cookie='')=>worker.fetch(new Request(base+path,{method:body?'POST':'GET',headers:{cookie,origin:base,'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})}),env);
const r=await req('/api/auth/admin',{code:env.DEMO_ACCESS_CODE}),cookie=r.headers.get('set-cookie').split(';')[0],admin=await(await req('/api/state?mode=admin',null,cookie)).json(),catalog=await(await req('/api/catalog')).json();
const node={innerHTML:''};
const location={hash:'#public/home',pathname:'/',search:''};
const stub={document:{querySelector:s=>s==='#app'?node:null,querySelectorAll:()=>[],addEventListener(){}},window:{addEventListener(){}},location,URLSearchParams,Intl,Date,console,structuredClone,crypto,clearInterval(){},setInterval(){},setTimeout(){},clearTimeout(){},NodeFilter:{SHOW_TEXT:4}};
const ctx=vm.createContext(stub);let src=fs.readFileSync('worker/app.js','utf8');src=src.slice(0,src.indexOf("window.addEventListener('hashchange'"));vm.runInContext('const CLIENT_CONTENT='+fs.readFileSync('worker/client-content.json','utf8')+';\n'+src,ctx);ctx.catalog=catalog;ctx.admin=admin;vm.runInContext('publicData=catalog;state=admin',ctx);
for(const [page,expect] of [['home','Cipta Pencapaian'],['about','VISI KAMI'],['register','student-myKad']]){location.hash='#public/'+page;vm.runInContext('renderPublic()',ctx);assert(node.innerHTML.includes(expect),page);}
location.pathname='/admin';location.hash='#admin/reports';vm.runInContext('render()',ctx);assert(node.innerHTML.includes('Laporan Penyertaan')&&!node.innerHTML.includes('Sync now'));
assert(!node.innerHTML.includes('Export columns')&&!node.innerHTML.includes('More options'));
location.hash='#admin/students';vm.runInContext('render()',ctx);assert(!node.innerHTML.includes('Payment status'));
location.hash='#admin/shipments';vm.runInContext('render()',ctx);assert(node.innerHTML.includes('GDEX sender'));
const profile={name:'Fictional Student',email:'test@example.test',password:'password123',confirmPassword:'password123',phone:'0123456789',race:'Malay',gender:'Lelaki',schoolCategory:'Sekolah Rendah',myKad:'TEST123456789',homeAddress:'Test home',parentName:'Test Guardian',parentPhone:'0123456788',schoolCode:'AAA1234',schoolName:'Fictional School',schoolAddress:'Test school',registrationTerms:'on'};
const sr=await req('/api/auth/register',profile);assert.equal(sr.status,200);const sc=sr.headers.get('set-cookie').split(';')[0];
const started=await(await req('/api/action',{action:'start',quizId:'kenegaraan-primary',quizTerms:true},sc)).json();const aid=started.result.attemptId;
await req('/api/action',{action:'submit',attemptId:aid},sc);
const st=await(await req('/api/state?mode=student',null,sc)).json();ctx.studentState=st;vm.runInContext('state=studentState',ctx);location.pathname='/';
for(const [page,expect] of [['account','student-schoolCode'],['result/'+aid,'achievement-chip'],['checkout/'+aid,'checkoutTerms']]){location.hash='#student/'+page;vm.runInContext('render()',ctx);assert(node.innerHTML.includes(expect),page);}
location.hash='#student/account/profile';vm.runInContext('state.student.registrationConsent=null;render()',ctx);assert(!node.innerHTML.includes('Registration terms'));location.hash='#student/consent';vm.runInContext('render()',ctx);assert(node.innerHTML.includes('Registration terms'));location.hash='#student/checkout/'+aid;vm.runInContext('state=studentState;state.student.registrationConsent={version:"2026-12-28"};render()',ctx);
assert(node.innerHTML.includes('Included')&&node.innerHTML.includes('RM 30.00'));
console.log('PASS: actual frontend JavaScript render for home, about, registration, admin report and shipping pages.');
