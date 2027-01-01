import {it,expect,vi,afterEach} from 'vitest';
import {createHmac,randomUUID} from 'node:crypto';
import {canonicalJsonStringify as canonical} from '../lib/appsScriptAuth.js';
import {driveFiles,hash,resolveStore} from '../pdf/storage.js';
const cfg = {url:'https://script.google.com/macros/s/offline_only/exec',root:'fixture_root',admin:'c'.repeat(64),upload:'b'.repeat(64)};
const mac=(key:string,value:string)=>createHmac('sha256',key).update(value).digest('hex');
const team={teamId:randomUUID(),teamName:'Offline',registrationReference:'fixture'};
afterEach(()=>vi.unstubAllGlobals());
it('checks signed receipts, caches health, rejects changed receipts and reconciles by ID',async()=>{
 const calls:string[]=[];
 const bytes=Buffer.from('local test');
 const id='offline_file_id';
 let fault='';
 vi.stubGlobal('fetch',async (_url:string,init:RequestInit)=>{
  const {requestId,operation,payload,signature,timestamp,nonce}=JSON.parse(String(init.body));
  calls.push(operation);
  const key=operation==='readTeamPdf'?cfg.admin:cfg.upload;
  expect(signature).toBe(mac(key,[2,timestamp,requestId,operation,nonce,hash(canonical(payload))].join('.')));
  const data=operation==='pdfHealth'?{
   adminProof:mac(cfg.admin,'pdf-health.'+payload.challenge),revision:'pdf-1',service:'CyRA_Storage_Bridge',
   operations:['pdfHealth','reservePdfId','writePdf','inspectPdf','readTeamPdf'],
   limitExclusive:3000000,urlHash:hash(cfg.url),rootHash:hash(cfg.root)
  }:{root:cfg.root,fileId:fault==='id'?'another_file_id':id,found:true,size:bytes.length,
    sha256:fault==='digest'?hash('wrong'):hash(bytes),...(operation==='readTeamPdf'?{base64Content:bytes.toString('base64')}:{})};
  const result={requestId,correlationId:randomUUID(),ok:true,data};
  return Response.json({...result,proof:fault==='proof'?'0'.repeat(64):mac(key,'response.'+signature+'.'+hash(canonical(result)))});
 });
 const store=driveFiles(cfg);
 expect(await store.reserve(team)).toBe(id);
 expect(await store.put(team,bytes,id)).toBe(id);
 expect(calls).toEqual(['pdfHealth','reservePdfId','writePdf']);
 expect(await store.inspect(team,id,hash(bytes))).toBe(bytes.length);
 expect(await store.read(team,id,hash(bytes))).toEqual(bytes);
 for(fault of ['id','digest','proof']) await expect(store.inspect(team,id,hash(bytes))).rejects.toThrow();
 expect(()=>resolveStore([store],{storage_provider:'drive',storage_target:'changed'})).toThrow();
});
