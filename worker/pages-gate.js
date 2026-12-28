const enc=new TextEncoder(),cookieNames={student:'sq_student_session_v7',admin:'sq_owner_session_v7'},ttl=8*60*60;
const toHex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
const fromHex=s=>Uint8Array.from(s.match(/../g)||[],v=>parseInt(v,16));
const cryptoKey=s=>crypto.subtle.importKey('raw',enc.encode(s),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
const signature=async (s,v)=>toHex(await crypto.subtle.sign('HMAC',await cryptoKey(s),enc.encode(v)));
const equal=async (a,b)=>{ if(typeof a!=='string'||typeof b!=='string')return false;return crypto.subtle.verify('HMAC',await cryptoKey(b),fromHex(await signature(a,'scholarquest-v4')),enc.encode('scholarquest-v4')) };
const getCookie=(req,name)=> (req.headers.get('cookie')||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(name+'='))?.slice(name.length+1)||'';
const cookie=(name,value,age)=>name+'='+value+'; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age='+age;
async function session(secret,role,uid,version='0'){
 const fields=[role,uid,Math.floor(Date.now()/1000)+ttl,toHex(crypto.getRandomValues(new Uint8Array(16)))];
 if(role==='student')fields.push(version);
 const payload=fields.join('.');return payload+'.'+await signature(secret,payload);
}
async function principal(req,secret,expectedRole,env){
 const value=getCookie(req,cookieNames[expectedRole]),parts=value.split('.');
 if(!/^(student|admin)\.[a-zA-Z0-9_-]+\.\d{10,12}\.[a-f0-9]{32}(?:\.(?:0|[a-f0-9]{32}))?\.[a-f0-9]{64}$/.test(value))return null;
 const [role,id,exp]=parts,version=parts.length===6?parts[4]:'0',sig=parts.at(-1);
 if(role!==expectedRole||+exp<=Date.now()/1000||+exp>Date.now()/1000+ttl+10||!await crypto.subtle.verify('HMAC',await cryptoKey(secret),fromHex(sig),enc.encode(parts.slice(0,-1).join('.'))))return null;
 if(role==='student'){
   const {state:s}=await readState(env,owner);const a=(s.accounts||[]).find(x=>x.studentId===id);
   if(!a||(a.sessionVersion||'0')!==version)return null;
 }
 return {role,id};
}
async function hashPassword(password,salt){const k=await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveBits']);return toHex(await crypto.subtle.deriveBits({name:'PBKDF2',salt:fromHex(salt),iterations:100000,hash:'SHA-256'},k,256))}
function validatedEmail(v){const email=clean(v,180).toLowerCase();if(!/^\S+@\S+\.\S+$/.test(email))fail('Enter a valid email address.');return email}
const owner='private-demo';
const setupError=()=>json({error:'The service is being configured. Please contact the administrator.'},503);
function secureResponse(r,request){const h=new Headers(r.headers);h.set('Cache-Control','no-store, private');h.set('X-Robots-Tag','noindex, nofollow');h.set('X-Content-Type-Options','nosniff');const pdf=request&&new URL(request.url).pathname==='/api/article-media'&&['GET','HEAD'].includes(request.method)&&[200,206].includes(r.status)&&/^application\/pdf(?:;|$)/i.test(h.get('Content-Type')||'');h.set('X-Frame-Options',pdf?'SAMEORIGIN':'DENY');h.set('Referrer-Policy','same-origin');h.set('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self'; form-action 'self'; frame-src 'self'; frame-ancestors "+(pdf?"'self'":"'none'")+"; base-uri 'none'");return new Response(r.body,{status:r.status,headers:h})}
// Recover email-password accounts using a private, single-use link. Only a digest is stored.
const resetNotice='If an email-password account exists, a reset link will be sent to its email. Check your spam folder. Google users should sign in with Google.';
async function resetRate(env,request,secret){
 const key=await signature(secret,'reset-ip:'+String(request.headers.get('CF-Connecting-IP')||'unknown'));
 const bucket=Math.floor(Date.now()/900000);
 await env.DB.prepare('CREATE TABLE IF NOT EXISTS sq_reset_request_rate (key TEXT PRIMARY KEY, bucket INTEGER NOT NULL, count INTEGER NOT NULL)').bind().run();
 await env.DB.prepare('DELETE FROM sq_reset_request_rate WHERE bucket < ?').bind(bucket-4).run();
 const r=await env.DB.prepare('INSERT INTO sq_reset_request_rate(key,bucket,count) VALUES(?,?,1) ON CONFLICT(key) DO UPDATE SET bucket=excluded.bucket,count=CASE WHEN sq_reset_request_rate.bucket=excluded.bucket THEN sq_reset_request_rate.count+1 ELSE 1 END WHERE sq_reset_request_rate.bucket<>excluded.bucket OR sq_reset_request_rate.count<20').bind(key,bucket).run();
 return r.meta.changes===1;
}
function confirmedPassword(body){
 const password=String(body.password||''),confirmation=String(body.confirmPassword||'');
 if(password.length<8||password.length>128)fail('Use a password of 8–128 characters.');
 if(password!==confirmation)fail('Passwords do not match.');
 return password;
}
async function requestPasswordReset(request,env,url,secret,body){
 if(!(env.RESEND_API_KEY&&env.EMAIL_FROM))fail('Password recovery is currently unavailable. Please contact support.',503);
 const email=validatedEmail(body.email),generic=()=>json({ok:true,message:resetNotice});
 if(!await resetRate(env,request,secret))return generic();
 const token=toHex(crypto.getRandomValues(new Uint8Array(32))),digest=await signature(secret,'reset:'+token),at=Date.now();
 let recipient='';
 for(let i=0;i<4;i++){
   const {state:s,rev}=await readState(env,owner),a=(s.accounts||[]).find(x=>x.email===email&&x.hash);
   if(!a)return generic();
   const old=a.passwordReset||{},sameWindow=at-(old.windowStart||0)<3600000;
   if(at-(old.requestedAt||0)<60000||(sameWindow&&old.count>=5))return generic();
   a.passwordReset={digest,expires:at+30*60000,requestedAt:at,windowStart:sameWindow?old.windowStart:at,count:sameWindow?(old.count||0)+1:1};
   if(await saveState(env,owner,s,rev)){recipient=a.email;break;}
 }
 if(!recipient)return generic();
 const resetUrl=url.origin+'/#public/reset-password/'+token;
 // Do not store or display recovery links in notification history.
 const payload={from:String(env.EMAIL_FROM),to:[recipient],subject:'Reset your EduGlobal Ventures password',text:'Reset your password using this one-time link (valid for 30 minutes): '+resetUrl+'\n\nIf you did not request this, please ignore this email.',html:'<div style="font-family:Arial,sans-serif;max-width:540px;margin:auto;padding:24px;color:#123b26"><h2>EduGlobal Ventures</h2><h3>Reset your password</h3><p>Use the link below to choose a new password. It can only be used once and expires in 30 minutes.</p><p><a href="'+emailEscape(resetUrl)+'" style="display:inline-block;background:#08732d;color:white;padding:14px 22px;border-radius:8px;text-decoration:none">Reset password</a></p><p>If you did not request a reset, you can safely ignore this email.</p></div>'};
 try{await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+env.RESEND_API_KEY,'Content-Type':'application/json','Idempotency-Key':'eduglobal-password-reset/'+digest},body:JSON.stringify(payload),signal:AbortSignal.timeout(8000)});}catch{/* Generic response prevents account discovery; the student can retry after cooldown. */}
 return generic();
}
async function finishPasswordReset(env,secret,body){
 const next=confirmedPassword(body),token=String(body.token||'');
 if(!/^[a-f0-9]{64}$/.test(token))fail('This reset link is invalid or expired. Request a new link.',400);
 const digest=await signature(secret,'reset:'+token);
 const salt=toHex(crypto.getRandomValues(new Uint8Array(16)));
 for(let i=0;i<4;i++){
   const {state:s,rev}=await readState(env,owner),a=(s.accounts||[]).find(x=>x.hash&&x.passwordReset?.digest===digest&&x.passwordReset.expires>Date.now());
   if(!a)fail('This reset link is invalid or expired. Request a new link.',400);
   a.salt=salt;a.hash=await hashPassword(next,salt);a.sessionVersion=toHex(crypto.getRandomValues(new Uint8Array(16)));
   // Retain rate limit counters, destroy digest & expiry even on password reuse.
   a.passwordReset={requestedAt:a.passwordReset.requestedAt,windowStart:a.passwordReset.windowStart,count:a.passwordReset.count};
   if(await saveState(env,owner,s,rev))return json({ok:true});
 }
 fail('Please try the reset again.',409);
}
async function auth(request,env,url,secret){
 if(request.method!=='POST'||request.headers.get('origin')!==url.origin)fail('Invalid request origin.',403);
 const body=await request.json();
 if(url.pathname==='/api/auth/forgot-password')return requestPasswordReset(request,env,url,secret,body);
 if(url.pathname==='/api/auth/reset-password')return finishPasswordReset(env,secret,body);
 if(url.pathname==='/api/auth/logout'){
  const roles=['admin','student'].includes(body.mode)?[body.mode]:['admin','student'];
  const headers=new Headers({'content-type':'application/json'});
  for(const role of roles)headers.append('set-cookie',cookie(cookieNames[role],'',0));
  return new Response(JSON.stringify({ok:true}),{headers});
 }
 if(url.pathname==='/api/auth/password'){
  const p=await principal(request,secret,'student',env);if(!p)fail('Sign in first.',401);
  const current=String(body.current||''),next=confirmedPassword(body);if(!current||current.length>128)fail('Enter your current password.');
  const {state:s,rev}=await readState(env,owner),a=(s.accounts||[]).find(x=>x.studentId===p.id&&x.hash);if(!a||!await equal(await hashPassword(current,a.salt),a.hash))fail('Incorrect current password.',403);
  a.salt=toHex(crypto.getRandomValues(new Uint8Array(16)));a.hash=await hashPassword(next,a.salt);a.sessionVersion=toHex(crypto.getRandomValues(new Uint8Array(16)));delete a.passwordReset;if(!await saveState(env,owner,s,rev))fail('The workspace changed. Please retry.',409);return new Response(JSON.stringify({ok:true}),{headers:{'content-type':'application/json','set-cookie':cookie(cookieNames.student,await session(secret,'student',p.id,a.sessionVersion),ttl)}});
 }
 let role='student',uid,version='0';
 if(url.pathname==='/api/auth/admin'){if(typeof body.code!=='string'||body.code.length<16||body.code.length>512||!await equal(body.code,secret))fail('Incorrect owner access code.',403);role='admin';uid='owner'}
 else if(url.pathname==='/api/auth/register'){
  const name=clean(body.name),email=validatedEmail(body.email),password=confirmedPassword(body);
  if(!name)fail('Enter your full name.');
  const {state:s,rev}=await readState(env,owner);s.accounts=s.accounts||[];
  if(s.students.some(x=>x.email.toLowerCase()===email))fail('This email is already registered. Sign in or use another email address.',409);
  uid=id();const salt=toHex(crypto.getRandomValues(new Uint8Array(16)));s.accounts.push({studentId:uid,email,salt,hash:await hashPassword(password,salt)});
  s.students.push({id:uid,name,email,joined:dateOffset(0),provider:'Email',...fullProfile(body,{},s)});const mid=welcomeEmail(s,env,{id:uid,name,email});
  if(!await saveState(env,owner,s,rev))fail('Registration changed. Retry.',409);await dispatchEmails(env,owner,mid?[mid]:[]);
 }else if(url.pathname==='/api/auth/login'){
  const email=validatedEmail(body.email),password=String(body.password||'');if(password.length>128)fail('Incorrect email or password.',401);
  const {state:s}=await readState(env,owner);const a=(s.accounts||[]).find(x=>x.email===email&&x.hash);
  const computed=await hashPassword(password,a?.salt||'00112233445566778899aabbccddeeff');
  if(!a||!await equal(computed,a.hash))fail('Incorrect email or password.',401);uid=a.studentId;version=a.sessionVersion||'0';
 }else fail('Not found.',404);
 return new Response(JSON.stringify({ok:true,role}),{headers:{'content-type':'application/json','set-cookie':cookie(cookieNames[role],await session(secret,role,uid,version),ttl)}});
}
const oauthCookie='sq_google_oauth';
const b64url=bytes=>btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');
const redirectWith=(to,cookies=[])=>{const h=new Headers({location:to});for(const c of cookies)h.append('Set-Cookie',c);return new Response(null,{status:303,headers:h})};
async function google(request,env,url,secret){
 if(!env.GOOGLE_CLIENT_ID||!env.GOOGLE_CLIENT_SECRET)fail('Google sign-in is not configured.',503);
 if(request.method!=='GET')fail('Invalid method.',405);
 const redirectUri=url.origin+'/api/google/callback';
 if(url.pathname==='/api/google/start'){
   const state=b64url(crypto.getRandomValues(new Uint8Array(24))),verifier=b64url(crypto.getRandomValues(new Uint8Array(32))),quiz=clean(url.searchParams.get('quiz'),50);
   const returnOrder=url.searchParams.get('order'),destination=validOrderId(returnOrder)?'order_'+returnOrder:/^[a-zA-Z0-9_-]+$/.test(quiz)?quiz:'none';
   const payload=[state,verifier,destination,Math.floor(Date.now()/1000)+600].join('.');
   const challenge=b64url(await crypto.subtle.digest('SHA-256',enc.encode(verifier)));
   const params=new URLSearchParams({client_id:env.GOOGLE_CLIENT_ID,redirect_uri:redirectUri,response_type:'code',scope:'openid email profile',state,code_challenge:challenge,code_challenge_method:'S256',prompt:'select_account'});
   return redirectWith('https://accounts.google.com/o/oauth2/v2/auth?'+params,[cookie(oauthCookie,payload+'.'+await signature(secret,payload),600)]);
 }
 const raw=getCookie(request,oauthCookie),parts=raw.split('.');
 if(parts.length!==5)fail('Google sign-in expired. Please try again.',400);
 const [state,verifier,quiz,expiry,sig]=parts,payload=parts.slice(0,4).join('.');
 if(!/^[a-f0-9]{64}$/.test(sig)||+expiry<Date.now()/1000||state!==url.searchParams.get('state')||!await crypto.subtle.verify('HMAC',await cryptoKey(secret),fromHex(sig),enc.encode(payload)))fail('Google sign-in expired. Please try again.',400);
 const code=url.searchParams.get('code');if(!code) return redirectWith('/#public/login',[cookie(oauthCookie,'',0)]);
 const token=await fetch('https://oauth2.googleapis.com/token',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({code,client_id:env.GOOGLE_CLIENT_ID,client_secret:env.GOOGLE_CLIENT_SECRET,redirect_uri:redirectUri,grant_type:'authorization_code',code_verifier:verifier})});
 if(!token.ok)fail('Google sign-in failed. Check the OAuth configuration.',502);const t=await token.json();
 const response=await fetch('https://openidconnect.googleapis.com/v1/userinfo',{headers:{Authorization:'Bearer '+t.access_token}});
 if(!response.ok)fail('Unable to retrieve your Google profile.',502);const profile=await response.json();
 if(profile.email_verified!==true||!profile.sub)fail('Use a verified Google account.',403);
 const email=validatedEmail(profile.email),{state:s,rev}=await readState(env,owner);s.accounts=s.accounts||[];
 let a=s.accounts.find(x=>x.googleSub===profile.sub),uid=a?.studentId;
 if(!a){if(s.students.some(x=>x.email.toLowerCase()===email))fail('This email already has an account. Sign in using its original registration method.',409);uid=id();s.accounts.push({studentId:uid,email,googleSub:profile.sub});const name=clean(profile.name)||'Student';s.students.push({id:uid,name,email,joined:dateOffset(0),provider:'Google'});const mid=welcomeEmail(s,env,{id:uid,name,email});if(!await saveState(env,owner,s,rev))fail('Please retry Google sign-in.',409);await dispatchEmails(env,owner,mid?[mid]:[])}
 return redirectWith(quiz.startsWith('order_')&&validOrderId(quiz.slice(6))?'/#student/confirmation/'+encodeURIComponent(quiz.slice(6)):quiz==='none'?'/#student/dashboard':'/#public/join/'+quiz,[cookie(oauthCookie,'',0),cookie(cookieNames.student,await session(secret,'student',uid,a?.sessionVersion||'0'),ttl)]);
}
export default {async fetch(request,env,ctx){
 const url=new URL(request.url),secret=env.DEMO_ACCESS_CODE;
 try{
 if(typeof secret!=='string'||secret.length<16||!env.DB){if(url.pathname.startsWith('/api/'))return secureResponse(setupError());return secureResponse(await portal.fetch(request,env,ctx,null));}
 if(url.pathname==='/api/google/start'||url.pathname==='/api/google/callback')return secureResponse(await google(request,env,url,secret));
 if(url.pathname.startsWith('/api/auth/'))return secureResponse(await auth(request,env,url,secret));
 // The public catalogue defaults to student identity only. The owner workspace
 // explicitly requests its own role. PDF downloads always use student identity.
 const path=url.pathname;
 const studentSession=await principal(request,secret,'student',env),ownerSession=await principal(request,secret,'admin',env);
 const sessions={student:studentSession,admin:ownerSession};
 let p=null;
 if(path==='/api/catalog'){
  p=sessions[url.searchParams.get('mode')==='admin'?'admin':'student'];
 }else if(path==='/api/state'){
  const role=url.searchParams.get('mode');
  p=['admin','student'].includes(role)?sessions[role]:null;
  if(!p&&(studentSession||ownerSession))fail('Access denied.',403);
 }else if(path==='/api/action'){
  // New clients explicitly specify their workspace. Old single-role clients
  // remain compatible; a dual-session request without a role is ambiguous.
  let role=url.searchParams.get('mode');
  if(!role&&request.method==='POST')role=(await request.clone().json()).mode;
  if(role!==null&&role!==undefined&&role!=='admin'&&role!=='student')fail('Invalid workspace.',400);
  if(role){p=sessions[role];if(!p&&(studentSession||ownerSession))fail('Access denied.',403);}
  else if(studentSession&&ownerSession)fail('Choose a workspace.',400);
  else p=studentSession||ownerSession;
 }else if(['/api/report-sync','/api/participation-xlsx','/api/participation-preview','/api/gdex-xlsx','/assets/Laporan-Penyertaan-Template.xlsx'].includes(path))p=ownerSession;
 else if(path==='/api/result'||path==='/api/receipt')p=studentSession;
 else if(path==='/api/article-media')p=ownerSession||studentSession;
 else if(path==='/payment-return'||path==='/')p=studentSession;
 return secureResponse(await portal.fetch(request,env,ctx,p),request);
 }catch(e){return secureResponse(json({error:e.status?e.message:'Unable to process your request. Please try again.'},e.status||500))}
}};
