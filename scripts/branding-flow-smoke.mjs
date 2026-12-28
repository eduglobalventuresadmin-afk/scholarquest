import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import fs from 'node:fs';
import vm from 'node:vm';
import {localDatabase} from './local-db.mjs';
import worker from '../public/_worker.js';
const base='https://qa.eduglobal.example.test',DB=localDatabase(':memory:');
const env={DB,DEMO_ACCESS_CODE:'qa-owner-password1234',BILLPLZ_SANDBOX_KEY:'fake-sandbox-key',BILLPLZ_SANDBOX_COLLECTION_ID:'qa-collection',BILLPLZ_CALLBACK_URL:base+'/api/billplz/callback',BILLPLZ_X_SIGNATURE_KEY:'qa-fake-signature-key',RESEND_API_KEY:'qa-fake-resend-key',EMAIL_FROM:'EduGlobal Ventures <notifications@example.test>',OWNER_EMAIL:'owner@example.test',GOOGLE_CLIENT_ID:'qa-google-client',GOOGLE_CLIENT_SECRET:'qa-google-secret'};
const orig=globalThis.fetch,emails=[],bills=new Map();let creates=0;
globalThis.fetch=async(u,o={})=>{
 const url=new URL(String(u));
 if(url.hostname==='oauth2.googleapis.com'){assert(new URLSearchParams(o.body).get('code_verifier'));return Response.json({access_token:'qa-fake-google-token'})}
 if(url.hostname==='openidconnect.googleapis.com'){assert.equal(o.headers.Authorization,'Bearer qa-fake-google-token');return Response.json({email_verified:true,sub:'mock-google-123',email:'google-qa@example.test',name:'QA Google Student'})}
 if(url.hostname==='api.resend.com'){const b=JSON.parse(o.body);emails.push(b);return Response.json({id:'mock-email-'+emails.length})}
 if(url.hostname==='www.billplz-sandbox.com'){
  if(o.method==='POST'){let p=new URLSearchParams(o.body);assert.equal(p.get('amount'),'3000');assert(p.get('description').includes('EduGlobal Ventures'));assert.equal(p.get('callback_url'),env.BILLPLZ_CALLBACK_URL);assert(p.get('redirect_url').startsWith(base+'/payment-return?order='));const id='qa-bill-'+(++creates);const bill={id,collection_id:env.BILLPLZ_SANDBOX_COLLECTION_ID,amount:3000,paid:false,paid_amount:0,state:'due',url:'https://www.billplz-sandbox.com/bills/'+id};bills.set(id,bill);return Response.json(bill)}
  const b=bills.get(url.pathname.split('/').at(-1));assert(b,'missing mock bill');return Response.json(b)
 }
 throw Error('Unexpected external request '+url.hostname);
};
const request=(p,b,c='',more={})=>worker.fetch(new Request(base+p,{method:b?'POST':'GET',headers:{origin:base,cookie:c,'content-type':'application/json',...more},...(b?{body:JSON.stringify(b)}:{})}),env);
const expect=async(p,b,c='',status=200)=>{const r=await request(p,b,c);assert.equal(r.status,status,p+' '+await r.clone().text().then(t=>t.slice(0,300)));return r};
const login=async(p,b)=>(await expect(p,b)).headers.get('set-cookie').split(';')[0];
const state=async(c,r)=>(await expect('/api/state?mode='+r,null,c)).json();
const act=async(c,b,status=200)=>(await expect('/api/action',b,c,status)).json();
const profile=(n,category='Sekolah Rendah')=>({name:'QA Learner '+n,email:'qa'+n+'@example.test',password:'qa-password123',confirmPassword:'qa-password123',phone:'0123456789',race:'Malay',gender:'Lelaki',schoolCategory:category,myKad:'QA000000000'+n,homeAddress:'Fictional home',parentName:'Fictional Guardian',parentPhone:'0123456788',schoolCode:'AAA1234',schoolName:'Fictional School',schoolAddress:'Fictional school',registrationTerms:'on'});
const callback=async(id,valid=true)=>{const params=new URLSearchParams({id,paid:'true'});const input=[...params].map(([k,v])=>k+v).sort((a,b)=>a.toLowerCase().localeCompare(b.toLowerCase())).join('|');params.set('x_signature',valid?createHmac('sha256',env.BILLPLZ_X_SIGNATURE_KEY).update(input).digest('hex'):'0'.repeat(64));return worker.fetch(new Request(base+'/api/billplz/callback',{method:'POST',body:params}),env)};
const renderNode={innerHTML:''},location={hash:'#public/home',pathname:'/',search:''};
const ctx=vm.createContext({document:{querySelector:s=>s==='#app'?renderNode:null,querySelectorAll:()=>[],addEventListener(){}},window:{addEventListener(){}},location,URLSearchParams,Intl,Date,console,structuredClone,crypto,clearInterval(){},setInterval(){},setTimeout(){},clearTimeout(){},NodeFilter:{SHOW_TEXT:4}});
let source=fs.readFileSync('worker/app.js','utf8');source=source.slice(0,source.indexOf("window.addEventListener('hashchange'"));vm.runInContext('const CLIENT_CONTENT='+fs.readFileSync('worker/client-content.json','utf8')+';\n'+source,ctx);
function rendered(role,page,data,match){
 ctx.testState=data;vm.runInContext(role==='public'?'publicData=testState':'state=testState',ctx);location.pathname=role==='admin'?'/admin':'/';location.hash='#'+role+'/'+page;renderNode.innerHTML='';vm.runInContext(role==='public'?'renderPublic()':'render()',ctx);
 assert(renderNode.innerHTML.includes('/assets/eduglobal-logo.webp'),role+'/'+page+' logo missing');
 assert(renderNode.innerHTML.includes(match),role+'/'+page+' expected '+match);
}
try{
 for(const [p,t] of [['/','text/html'],['/admin','text/html'],['/style.css','text/css'],['/app.js','text/javascript'],['/assets/eduglobal-logo.webp','image/webp'],['/assets/eduglobal-icon.png','image/png']]){const r=await expect(p);assert(r.headers.get('content-type').includes(t));if(p==='/'||p==='/admin')assert((await r.text()).includes('EduGlobal Ventures'));if(p==='/assets/eduglobal-logo.webp')assert.deepEqual(Buffer.from(await r.arrayBuffer()),fs.readFileSync('public/assets/eduglobal-logo.webp'))}
 const catalog=await(await expect('/api/catalog')).json();
 for(const [page,match] of [['home','Cipta Pencapaian'],['about','VISI KAMI'],['quizzes','Kenegaraan'],['register','student-myKad'],['login','password'],['contact','contact']])rendered('public',page,catalog,match);
 console.log('PASS browser-independent public render and brand references');
 await expect('/api/auth/admin',{code:'wrong'},'',403);
 const admin=await login('/api/auth/admin',{code:env.DEMO_ACCESS_CODE});
 await expect('/api/auth/register',{...profile(1),registrationTerms:undefined},'',400);
 const sc=await login('/api/auth/register',profile(1));
 const secondary=await login('/api/auth/register',profile(2,'Sekolah Menengah'));
 await expect('/api/auth/register',{...profile(1),email:'alternate@example.test'},'',409);
 await expect('/api/auth/login',{email:profile(1).email,password:'wrong'},'',401);
 await login('/api/auth/login',{email:profile(1).email,password:profile(1).password});
 await expect('/api/state?mode=admin',null,sc,403);await expect('/api/state?mode=student',null,admin,403);
 await act(sc,{action:'saveQuiz',quiz:{}},403);
 assert(emails.some(e=>e.to.includes(profile(1).email)&&e.html.includes('EduGlobal Ventures')));
 const gs=await expect('/api/google/start',null,'',303);const goUrl=new URL(gs.headers.get('location')),gc=gs.headers.get('set-cookie').split(';')[0],gstate=goUrl.searchParams.get('state');assert(goUrl.searchParams.get('code_challenge'));
 await expect('/api/google/callback?code=mock&state=wrong',null,gc,400);
 const gr=await expect('/api/google/callback?code=mock&state='+encodeURIComponent(gstate),null,gc,303);const gCookie=gr.headers.getSetCookie().find(x=>x.startsWith('sq_student_session_v7=')).split(';')[0];
 assert.equal((await state(gCookie,'student')).student.email,'google-qa@example.test');
 await act(gCookie,{action:'start',quizId:'kenegaraan-primary',quizTerms:true},403);
 await act(gCookie,{...profile(3),action:'saveProfile',name:'QA Google Student'});assert.equal((await state(gCookie,'student')).student.schoolCategory,'Sekolah Rendah');
 // The previous forced profile redirect broke all student navigation for incomplete legacy accounts.
 const incomplete=await state(gCookie,'student');incomplete.student.myKad='';incomplete.student.registrationConsent=null;
 for(const [page,match] of [['dashboard','Complete your participant profile'],['quizzes','Complete your participant profile'],['history','My results'],['orders','My medal orders'],['news','News'],['account/profile','profile-form'],['account/delivery','saved-delivery-form'],['account/security','Google account'],['account/history','My results'],['account/orders','My medal orders']]){rendered('student',page,incomplete,match);assert.equal(location.hash,'#student/'+page);}
 rendered('public','register',catalog,'confirmPassword');assert(renderNode.innerHTML.includes('terms-document'));assert(!renderNode.innerHTML.includes('Website by Plannique'));
 rendered('public','login',catalog,'Forgot password');rendered('public','forgot-password',catalog,'forgot-password-form');rendered('public','reset-password/'+'a'.repeat(64),catalog,'reset-password-form');
 console.log('PASS incomplete-profile navigation, account tabs, password forms, terms and footer render');
 console.log('PASS mock Google OAuth, signed state/PKCE, profile completion');
 console.log('PASS registration, required fields, duplicate protection, login, admin access isolation, logo and email branding');
 let a=await state(admin,'admin'),primary=a.quizzes.find(q=>q.id==='kenegaraan-primary'),secondaryQuiz=a.quizzes.find(q=>q.id==='kenegaraan-secondary');assert(primary&&secondaryQuiz);
 await act(admin,{action:'addSubject',name:'QA Science'});await act(admin,{action:'addQuizTitle',name:'QA Challenge'});
 const today=new Date(Date.now()+8*3600000).toISOString().slice(0,10),future=new Date(Date.now()+10*86400000).toISOString().slice(0,10),past=new Date(Date.now()-10*86400000).toISOString().slice(0,10);
 const newQuiz={...primary,id:undefined,subject:'QA Science',title:'QA Challenge',description:'Fictional QA',start:today,end:future,schoolCategory:'Sekolah Rendah',peringkat:'Negeri Selangor',published:true,price:3000,questions:[{text:'QA question?',options:['One','Two','Three'],correct:1}]};
 let made=await act(admin,{action:'saveQuiz',quiz:newQuiz});const q=made.state.quizzes.find(x=>x.title==='QA Challenge');assert(q&&q.questions.length===1);
 const copy=await act(admin,{action:'duplicateQuiz',quizId:q.id});assert.equal(copy.state.quizzes.find(x=>x.id===copy.result.quizId).published,false);await act(admin,{action:'deleteQuiz',quizId:copy.result.quizId});
 const upload=await worker.fetch(new Request(base+'/api/article-media',{method:'POST',headers:{origin:base,cookie:admin,'content-type':'application/pdf'},body:Buffer.from('%PDF-1.4\n%%EOF')}),env);assert.equal(upload.status,200);const doc=(await upload.json()).id;await expect('/api/article-media?id='+doc,null,'',404);
 await act(admin,{action:'saveQuiz',quiz:{...q,notificationDoc:doc,recognitionDoc:doc}});
 assert.equal((await expect('/api/article-media?id='+doc,null,sc)).headers.get('content-type'),'application/pdf');
 const article=await act(admin,{action:'saveArticle',article:{title:'QA News',category:'Announcements',excerpt:'Fictional update',body:'Fictional learning guide',published:true}});const articleId=article.result.articleId;assert((await state(sc,'student')).articles.some(x=>x.id===articleId));
 await act(admin,{action:'saveArticle',article:{id:articleId,title:'QA News',category:'Announcements',excerpt:'Fictional update',body:'Fictional learning guide',published:false}});assert(!(await state(sc,'student')).articles.some(x=>x.id===articleId));await act(admin,{action:'deleteArticle',articleId});
 await expect('/api/contact',{name:'QA Enquiry',email:'enquiry@example.test',message:'Fictional test question'});const enquiry=(await state(admin,'admin')).enquiries.find(x=>x.email==='enquiry@example.test');await act(admin,{action:'reviewEnquiry',enquiryId:enquiry.id,reviewed:true});
 assert((await state(admin,'admin')).enquiries.find(x=>x.id===enquiry.id).reviewed);
 console.log('PASS quiz duplication, document upload/publishing, article publish/unpublish/delete, enquiry review');
 assert(!(await state(secondary,'student')).quizzes.some(x=>x.id===q.id));
 await act(secondary,{action:'start',quizId:q.id,quizTerms:true},403);
 await act(admin,{action:'saveQuiz',quiz:{...q,start:past,end:past}});assert(!(await(await expect('/api/catalog')).json()).quizzes.some(x=>x.id===q.id));
 await act(admin,{action:'saveQuiz',quiz:{...q,start:today,end:future}});assert((await(await expect('/api/catalog')).json()).quizzes.some(x=>x.id===q.id));
 await act(sc,{action:'saveProfile',...profile(1),name:'QA Learner Updated'});
 assert.equal((await state(sc,'student')).student.name,'QA Learner Updated');
 await act(sc,{action:'start',quizId:q.id},400);
 const start=await act(sc,{action:'start',quizId:q.id,quizTerms:true});const aid=start.result.attemptId;
 rendered('student','quiz/'+aid,start.state,'quiz-clock');
 assert(!JSON.stringify(start.state.attempts).includes('"correct"'));
 await act(secondary,{action:'answer',attemptId:aid,index:0,value:1},404);
 await act(sc,{action:'answer',attemptId:aid,index:0,value:1});
 await act(sc,{action:'pauseQuiz',attemptId:aid});await act(sc,{action:'resumeQuiz',attemptId:aid});
 const end=await act(sc,{action:'submit',attemptId:aid});const result=end.state.attempts.find(x=>x.id===aid);assert.equal(result.score,1);
 for(const [page,match] of [['dashboard','QA Learner Updated'],['history','QA Challenge'],['account','student-schoolCode'],['result/'+aid,'achievement-chip'],['checkout/'+aid,'checkoutTerms']])rendered('student',page,end.state,match);
 await expect('/api/result?id='+aid,null,secondary,404);const slip=await expect('/api/result?id='+aid,null,sc);assert.equal(slip.headers.get('content-type'),'application/pdf');assert((await slip.text()).includes('/BrandLogo 5 0 R'));
 console.log('PASS admin subject/title creation, quiz create/edit/scheduling, category isolation, profile, question answer, resume, scoring and branded result slip');
 const delivery={name:'QA Recipient',phone:'0123456789',address1:'Fictional address',postcode:'50000',city:'KL',state:'Kuala Lumpur',country:'Malaysia'};
 const order={action:'order',attemptId:aid,method:'FPX Online Banking',delivery,checkoutTerms:'on',saveDelivery:true};
 await act(sc,{...order,checkoutTerms:undefined},400);
 const checkout=await act(sc,order),oid=checkout.result.orderId;assert(checkout.result.paymentUrl.startsWith('https://www.billplz-sandbox.com/bills/'));assert.equal(creates,1);
 const duplicate=await act(sc,order);assert.equal(duplicate.result.orderId,oid);assert.equal(creates,1);
 await act(sc,{action:'simulatePayment',orderId:oid,outcome:'success'},400);
 await act(admin,{action:'createShipmentBatch',orderIds:[oid]},409);
 const bill=[...bills.values()][0];assert.equal((await callback(bill.id,false)).status,403);
 bill.paid=true;bill.paid_amount=2999;assert.equal((await callback(bill.id)).status,200);assert.equal((await state(sc,'student')).orders[0].payment,'Pending');
 bill.paid_amount=3000;bill.state='paid';assert.equal((await callback(bill.id)).status,200);assert.equal((await state(sc,'student')).orders[0].payment,'Paid');
 let count=emails.length;await callback(bill.id);assert.equal(emails.length,count);
 const receipt=await expect('/api/receipt?id='+oid,null,sc);const rb=Buffer.from(await receipt.arrayBuffer());assert(rb.toString('latin1').includes('/BrandLogo 5 0 R'));
 assert(emails.some(x=>x.attachments?.some(y=>Buffer.from(y.content,'base64').equals(rb))));
 assert(emails.some(x=>x.to.includes(env.OWNER_EMAIL)&&x.subject.includes('New paid medal order')));
 rendered('student','confirmation/'+oid,await state(sc,'student'),'QA');
 rendered('student','orders',await state(sc,'student'),oid);
 const authReturn=await expect('/payment-return?order='+oid,null,sc,303);assert(authReturn.headers.get('location').includes('confirmation'));
 console.log('PASS sandbox API mock, hosted bill, invalid signature/amount protection, genuine signed callback, idempotency, confirmation route, receipt and notification');
 await act(admin,{action:'saveShipmentSender',name:'QA Sender',phone:'0123456789',address:'Fictional sender address',email:'sender@example.test',company:'QA Company',shipmentType:'Parcel',content:'Medal and certificate',weight:0.35,dangerousGoods:'No'});
 const batch=await act(admin,{action:'createShipmentBatch',orderIds:[oid]});const bid=batch.result.batchId;await act(admin,{action:'createShipmentBatch',orderIds:[oid]},409);
 const gdex=await expect('/api/gdex-xlsx?id='+bid,null,admin);assert((await gdex.arrayBuffer()).byteLength>1000);
 const report=await expect('/api/participation-xlsx?quiz='+q.id,null,admin);assert((await report.arrayBuffer()).byteLength>1000);
 await expect('/api/gdex-xlsx?id='+bid,null,sc,403);await expect('/api/participation-xlsx?quiz='+q.id,null,sc,403);
 await act(admin,{action:'confirmShipmentBatch',batchId:bid});
 await act(admin,{action:'ship',orderId:oid,status:'Shipped',tracking:'QA123',courier:'GDEX'});
 await act(admin,{action:'ship',orderId:oid,status:'Delivered',tracking:'QA123',courier:'GDEX'});
 assert.equal((await state(sc,'student')).orders[0].shippingStatus,'Delivered');assert(emails.some(x=>x.text.includes('QA123')));
 const ownerState=await state(admin,'admin');
 const studentId=ownerState.students.find(x=>x.email===profile(1).email).id;
 for(const [page,match] of [['student/'+studentId+'/profile','Participant profile'],['student/'+studentId+'/history','QA Challenge'],['student/'+studentId+'/orders',oid],['settings','site-settings-form']])rendered('admin',page,ownerState,match);

 for(const [page,match] of [['overview','QA'],['quizzes','QA Challenge'],['students','QA Learner Updated'],['reports','Laporan Penyertaan'],['shipments','GDEX sender'],['orders',oid],['emails','QA'],['news','News'],['settings','Settings']])rendered('admin',page,ownerState,match);
 console.log('PASS frontend render: student quiz/result/checkout/account/history/orders and admin dashboards, quiz/student/order/report/shipping/email/settings');
 await act(admin,{action:'deleteQuiz',quizId:q.id},400);
 const startedTimed=await act(sc,{action:'start',quizId:primary.id,quizTerms:true});
 const timedId=startedTimed.result.attemptId;
 await act(sc,{action:'answer',attemptId:timedId,index:0,value:primary.questions[0].correct});
 const row=await DB.prepare('SELECT state,revision FROM portal_state WHERE owner=?').bind('private-demo').first(),raw=JSON.parse(row.state),timed=raw.attempts.find(x=>x.id===timedId);
 timed.deadlineAt=new Date(Date.now()-1000).toISOString();timed.timedStart=new Date(Date.now()-7201000).toISOString();
 await DB.prepare('UPDATE portal_state SET state=?,revision=revision+1,updated_at=? WHERE owner=? AND revision=?').bind(JSON.stringify(raw),new Date().toISOString(),'private-demo',row.revision).run();
 const expired=await act(sc,{action:'answer',attemptId:timedId,index:1,value:0});const finished=expired.state.attempts.find(x=>x.id===timedId);
 assert.equal(finished.score,1);assert.equal(finished.completionReason,'time-expired');assert.equal(finished.duration,7200);console.log('PASS server-enforced two-hour auto-submission');
 await expect('/api/auth/logout',{},sc);
 console.log('PASS bulk shipment/export, duplicate guard, participation export, delivery tracking emails, quiz record protection, logout');
}finally{globalThis.fetch=orig}
