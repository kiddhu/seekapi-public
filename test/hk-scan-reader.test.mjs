import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import * as hk from '../lib/hk-gld.ts';
import * as reader from '../lib/hk-scan-reader.ts';
import * as route from '../app/opportunities/[[...view]]/route.ts';
const {scanReader}=reader.default??reader;
const {createListing,ids,screen}=hk.default??hk;
const {GET}=route.default??route;
const path='/internal/hk-gld/v1/receipt', url='http://127.0.0.1:23456'+path;
const secret=randomBytes(32).toString('hex');
const env={VERCEL_ENV:'preview',OPPORTUNITY_HK_RECEIPT_URL:url,OPPORTUNITY_HK_RECEIPT_TOKEN:secret};
const start=Date.parse('2026-12-29T01:05:10Z'), iso=n=>new Date(n).toISOString().replace('.000Z','Z');
const digest='a'.repeat(64);
const receipt=(n=start,allow=[ids[0]])=>JSON.stringify({schema:'hk-gld-preview-v1',observedAt:iso(n),sha256:digest,ids:allow});
const snapshot=(n=start)=>({checkedAt:iso(n),generatedAt:iso(start-60000),bodyDigest:digest,
  records:new Map([['A0600222026',{issued:'2026-11-20T00:00:00+08:00',deadline:'2026-12-31T12:00:00+08:00',
    status:'I',hold:false,fingerprint:'60a669431e0648629375f9b3cf906d0c1f5ab2d94cc26235a93bbd9473fc732f'}]])});

test('hosted previews cannot silently fall back to a fixture or contact a caller-selected destination',async()=>{
  for(const args of [{},{...env,VERCEL:'1'}, {...env,VERCEL_ENV:'production'},{...env,OPPORTUNITY_HK_SCAN:receipt()},
    {...env,OPPORTUNITY_HK_OFFLINE:'1'},{...env,OPPORTUNITY_HK_RECEIPT_TOKEN:''},
    {VERCEL_ENV:'preview',VERCEL:'1',OPPORTUNITY_HK_OFFLINE:'1',OPPORTUNITY_HK_SCAN:receipt()},
    ...['http://localhost:23456'+path,url+'?a',url+'#secret',url+'/','http://127.0.0.1:80'+path,
      'https://untrusted.invalid'+path,'https://not.seekapi.ai.invalid'+path,'https://a@stage.seekapi.ai'+path,
      'https://stage.seekapi.ai:9000'+path].map(v=>({...env,OPPORTUNITY_HK_RECEIPT_URL:v}))])
    assert.throws(()=>scanReader(args));
  assert.doesNotThrow(()=>scanReader({...env,VERCEL:'1',OPPORTUNITY_HK_RECEIPT_URL:'https://stage.seekapi.ai'+path}));
  assert.equal(await scanReader({OPPORTUNITY_HK_OFFLINE:'1'})(),undefined);
  assert.throws(()=>scanReader({OPPORTUNITY_HK_OFFLINE:'1',OPPORTUNITY_HK_SCAN_REQUIRED:'1'}));
  assert.equal(await scanReader({OPPORTUNITY_HK_OFFLINE:'1',OPPORTUNITY_HK_SCAN:receipt()})(),receipt());
});
function answer(nonce,overrides={},body=receipt(),status=200){
  const res=new Response(body,{status,headers:{'Content-Length':String(body.length),'Cache-Control':'no-store',
    'Content-Type':'application/json','X-SeekAPI-Nonce':nonce,...overrides}});
  return Object.defineProperty(res,'url',{value:url});
}
test('fresh challenge each request, bounded content, no redirects, credentials only at fixed endpoint',async()=>{
  let previous;
  const read=scanReader(env,async(dest,opts)=>{
    assert.equal(dest,url);assert.equal(opts.headers.Authorization,'Bearer '+secret);
    assert.equal(opts.redirect,'error');assert.equal(opts.cache,'no-store');assert.equal(opts.credentials,'omit');
    assert.ok(opts.signal instanceof AbortSignal);
    const nonce=opts.headers['X-SeekAPI-Nonce'];
    assert.match(nonce,/^[0-9a-f]{32}$/);
    assert.notEqual(nonce,previous);
    const res=answer(previous??nonce);previous=nonce;
    return res;
  });
  assert.equal(await read(),receipt());
  await assert.rejects(read);
  for(const invalid of [{'Content-Type':'text/html'},{'Content-Length':'512'},{'Content-Length':'1'},
    {'Content-Length':'511'},{'Cache-Control':'public'},{'Content-Encoding':'gzip'}])
    await assert.rejects(scanReader(env,async(_,o)=>answer(o.headers['X-SeekAPI-Nonce'],invalid)));
  await assert.rejects(scanReader(env,async(_,o)=>answer(o.headers['X-SeekAPI-Nonce'],{},receipt(),503)));
  await assert.rejects(scanReader(env,async()=>{throw new DOMException('timeout','TimeoutError')}));
});
test('warming the source cache never warms scan permission, new observations recheck XML without a rebuild',async()=>{
  let n=start,reads=0;
  const listing=createListing(async()=>{reads++;return snapshot(n)},()=>n);
  const available=async raw=>screen(await listing(async()=>raw),n).items.length;
  assert.equal(await available(receipt()),1);
  assert.equal(await available(receipt(n)),1);
  await assert.rejects(listing(async()=>{throw Error('offline')}));
  await assert.rejects(available(receipt().replace(digest,'f'.repeat(64))));
  assert.equal(reads,1);
  n+=1000;
  assert.equal(await available(receipt(n)),1);
  assert.equal(reads,2);
  await assert.rejects(available(receipt(start)));
  await assert.rejects(available(receipt(n+1000)));
  n+=180*60000;
  await assert.rejects(available(receipt(start+1000)));
});
test('superseded receipt while waiting for XML, timeout, stale scan and missing configuration block cold and warm access',async()=>{
  const listing=createListing(async()=>snapshot(),()=>start);
  let reads=0;
  await assert.rejects(listing(async()=>{if(reads++)throw Error('failed');return receipt()}));
  assert.equal(reads,2);
  await assert.rejects(createListing(async()=>snapshot(),()=>start)(async()=>reads++===2?receipt():undefined));
  const old=process.env;
  try{
    process.env={VERCEL_ENV:'preview',VERCEL:'1'};
    for(const view of [['hk'],['zh','hk'],['hk','feed.json'],['hk','atom.xml']]){
      const res=await GET(new Request('https://test.invalid/opportunities/'+view.join('/')),{params:Promise.resolve({view})});
      assert.equal(res.status,503);assert.match(res.headers.get('x-robots-tag'),/noindex/);
      assert.match(res.headers.get('cache-control'),/no-store/);
    }
  }finally{process.env=old;}
});
test('a later authorization cannot silently restore excluded IDs on the same reviewed version',async()=>{
  const listing=createListing(async()=>snapshot(),()=>start);
  const pair=ids.slice(0,2).sort();
  const get=async selected=>screen(await listing(async()=>receipt(start,selected)),start).items.length;
  assert.equal(await get(pair),1);
  assert.equal(await get([ids[1]]),0);
  await assert.rejects(get(pair));
  assert.equal(await get([ids[1]]),0);
});
