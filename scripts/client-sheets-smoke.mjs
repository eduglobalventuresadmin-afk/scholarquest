import assert from 'node:assert/strict';
import {generateKeyPairSync} from 'node:crypto';
import {localDatabase} from './local-db.mjs';
import worker from '../public/_worker.js';
const {privateKey}=generateKeyPairSync('rsa',{modulusLength:2048,privateKeyEncoding:{format:'pem',type:'pkcs8'},publicKeyEncoding:{format:'pem',type:'spki'}});
const token='local-only-not-a-real-token-1234567890123456',env={DB:localDatabase(':memory:'),DEMO_ACCESS_CODE:'test-only-admin-password',GOOGLE_SHEETS_ID:'test-sheet-id',GOOGLE_SHEETS_SERVICE_ACCOUNT:'test@example.test',GOOGLE_SHEETS_PRIVATE_KEY:privateKey,GOOGLE_SHEETS_SYNC_TOKEN:token};
const base='https://test.example',realFetch=globalThis.fetch;let batch,tokenRequested=false;
globalThis.fetch=async(url,options)=>{
 if(url==='https://oauth2.googleapis.com/token'){tokenRequested=true;assert(options.body.get('assertion').split('.').length===3);return Response.json({access_token:'fake-token'});}
 assert(String(url).startsWith('https://sheets.googleapis.com/v4/spreadsheets/test-sheet-id'));assert.equal(options.headers.Authorization,'Bearer fake-token');
 if(String(url).includes('?fields='))return Response.json({sheets:[{properties:{sheetId:123,title:'Laporan Penyertaan_ No4',gridProperties:{rowCount:1000,columnCount:12}}}]});
 if(String(url).endsWith(':batchUpdate')){batch=JSON.parse(options.body);return Response.json({replies:[]});}
 throw Error('Unexpected request');
};
try{
 let r=await worker.fetch(new Request(base+'/api/report-sync',{method:'POST',headers:{authorization:'Bearer '+token}}),env);assert.equal(r.status,200,await r.clone().text());assert.equal(tokenRequested,true);assert(batch.requests.some(x=>x.duplicateSheet?.sourceSheetId===123));
 const update=batch.requests.find(x=>x.updateCells).updateCells;assert.equal(update.range.startRowIndex,4);assert.equal(update.rows[0].values[2].userEnteredValue.stringValue,'JUMLAH');
 let stored=await env.DB.prepare('SELECT state,revision FROM portal_state WHERE owner=?').bind('private-demo').first();assert(JSON.parse(stored.state).sheetSync.lastSuccess);
 r=await worker.fetch(new Request(base+'/api/report-sync',{method:'POST',headers:{authorization:'Bearer wrong'}}),env);assert.equal(r.status,403);
 console.log('PASS: signed service-account token, protected scheduled sync, template duplicate, exact total row, successful sync state, unauthorized access denied (mocked Google API).');
}finally{globalThis.fetch=realFetch}
