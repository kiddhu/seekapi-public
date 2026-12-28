import test from 'node:test';
import assert from 'node:assert/strict';
import * as gl from '../lib/hk-gld.ts';
import * as page from '../lib/hk-opportunity-page.ts';
import * as route from '../app/opportunities/[[...view]]/route.ts';
const {parseListing,screen,guard,ids,provenance:p}=gl.default??gl;
const {hkResponse}=page.default??page;
const {GET}=route.default??route;
const now=Date.parse('2026-12-28T11:50:12Z'),generatedAt='2026-12-28T13:56:23+08:00',checkedAt=new Date(now).toISOString();
const ref='A0600222026',fingerprint='60a669431e0648629375f9b3cf906d0c1f5ab2d94cc26235a93bbd9473fc732f';
const row={issued:'2026-11-20T00:00:00+08:00',deadline:'2026-12-31T12:00:00+08:00',status:'I',hold:false,fingerprint};
const snapshot=(over={},meta={})=>({generatedAt,checkedAt,records:new Map([[ref,{...row,...over}]]),...meta});
const record='<TenderNoticeRecord><TenderNo>'+ref+'</TenderNo><IssueDateTime>2026-11-20 00:00:00</IssueDateTime>'+
  '<ClosingDateTime>2026-12-31 12:00:00</ClosingDateTime><Status>I</Status><Email>excluded@example.invalid</Email>'+
  '<SubjectEnglish>Example</SubjectEnglish><ReqDepartmentNameEnglish>Test</ReqDepartmentNameEnglish>'+
  '<Link>https://pcms2.gld.gov.hk/iprod/#/STA00303?tenderReferenceNumber='+ref+'</Link>'+
  '<DownloadOnly>N</DownloadOnly><RevClosingDateIndicator>N</RevClosingDateIndicator><NewAddendumIndicator>N</NewAddendumIndicator>'+
  ["DeliveryScheduleChinese","DeliveryScheduleEnglish","ETApplicationChinese","ETApplicationEnglish","ETQtyDescriptionChinese","ETQtyDescriptionEnglish","IssuingDepartmentNameChinese","IssuingDepartmentNameEnglish","ReqDepartmentNameChinese","SubjectChinese","Fax","TelephoneNumber","NewTenderIndicator"].map(k=>'<'+k+'>x</'+k+'>').join('')+'</TenderNoticeRecord>';
const xml='<TenderNoticeList><GenerationDate>2026-12-28 13:56:23</GenerationDate><DepartmentEnglish>Government Logistics Department</DepartmentEnglish><Website>https://pcms2.gld.gov.hk/iprod</Website>'+record+'</TenderNoticeList>';
function run(part='',s=snapshot(),time=now){
  const url=new URL('https://test.invalid/opportunities/'+part);
  return hkResponse(url.pathname.split('/').slice(2),url,(status,body,type)=>({status,body,type}),async()=>s,()=>time);
}
test('GLD XML excludes contacts, pins reviewed fields and never trusts a ref alone',()=>{
  const parsed=parseListing(xml,checkedAt), evidence=parsed.records.get(ref);
  assert.equal(evidence.hold,false);
  assert.equal(screen(parsed,now).items.length,0);
  assert.doesNotMatch(JSON.stringify(evidence),/excluded|example.invalid/i);
  assert.deepEqual(parseListing(xml.replace('excluded','changed'),checkedAt),parsed);
  for(const name of ['DownloadOnly','RevClosingDateIndicator','NewAddendumIndicator']){
    for(const flag of ['Y',' N ',''])assert.equal(parseListing(xml.replace('<'+name+'>N','<'+name+'>'+flag),checkedAt).records.get(ref).hold,true);
  }
});
test('malformed XML, DTD, duplicate row/column, unknown status, malformed dates or identity fail closed',()=>{
  for(const invalid of ['<!DOCTYPE TenderNoticeList>'+xml,xml.replace(record,record+record),xml.replace('<Email>','<Email/><Email>'),
    xml.replace('Number='+ref,'Number=unknown'),xml.replace('>I<','>I <'),xml.replace('>I<','>?<'),
    xml.replace('2026-11-20','2026-11-31'),xml.replace('12:00:00','12:00:00 '),xml.slice(1)])
    assert.throws(()=>parseListing(invalid,checkedAt));
});
test('direct links, JSON, Atom and language pages carry attribution and cannot order',async()=>{
  for(const path of ['hk','zh/hk','hk/'+ids[0],'zh/hk/'+ids[0],'hk/feed.json','hk/atom.xml','hk/follow?category=printing-paper']){
    const {status,body}=await run(path);
    assert.equal(status,200);assert.match(body,/DATA.GOV.HK/);assert.match(body,/intellectual property rights|知識產權/);
    assert.ok(body.includes(p.terms)&&body.includes(p.dataset));assert.doesNotMatch(body,/checkout|sandbox|stripe|mailto:|<form|example.invalid/i);
  }
  const feed=JSON.parse((await run('hk/feed.json')).body);
  assert.equal(feed.items[0].value,null);assert.equal(feed.items[0].fee,null);
  assert.deepEqual(feed.items[0].gates,{freePreview:true,paid:false,outreach:false});
  assert.equal(JSON.parse((await run('hk/feed.json?category=fabric')).body).items.length,0);
  assert.equal((await run('hk/atom.xml?category=fabric')).body.includes(ref),false);
  assert.equal((await run('hk/follow?email=x')).status,400);
  assert.equal((await run('hk/checkout')).status,404);
});
test('cancelled, suspended, amendment, changed, missing and expired listings never offer actions',async()=>{
  for(const [change,status] of [[{status:'L'},410],[{status:'S'},503],[{hold:true},503],[{fingerprint:'changed'},503],[{deadline:checkedAt},410]]){
    const s=snapshot(change);
    assert.equal((await run('hk/'+ids[0],s)).status,status);
    for(const path of ['hk','zh/hk','hk/feed.json','hk/atom.xml'])assert.equal((await run(path,s)).status,503);
  }
  assert.equal((await run('hk/'+ids[1])).status,503);
});
test('no stale, future or outside-review snapshots, even on warmed pages',async()=>{
  for(const s of [snapshot({}, {generatedAt:'2026-12-28T00:00:00+08:00'}),snapshot({},{checkedAt:'2030-01-01T00:00:00Z'}),undefined])
    assert.equal((await run('hk',s,s?now:now+90000)).status,503);
  assert.equal((await run('hk',snapshot(),Date.parse(p.reviewUntil))).status,503);
  const after=Date.parse(row.deadline);
  assert.equal((await run('hk/'+ids[0],snapshot({},{checkedAt:row.deadline,generatedAt:row.deadline}),after)).status,410);
});
test('older generation and stale issued state cannot revive withdrawn, removed or held notices',()=>{
  for(const data of [snapshot({status:'L'}),snapshot({hold:true}),snapshot({},{records:new Map()})]){
    const check=guard();
    assert.equal(screen(check(snapshot(),now),now).items.length,1);
    check({...data,generatedAt:'2026-12-28T14:00:00+08:00'},now);
    assert.throws(()=>check(snapshot(),now));
    for(const time of ['14:00','14:02'])assert.equal(screen(check(snapshot({},{generatedAt:'2026-12-28T'+time+':00+08:00'}),now),now).items.length,0);
  }
});
test('production cannot open GLD through the existing snapshot or demo approval switches',async()=>{
  const old=process.env;
  try{
    process.env={...old,VERCEL_ENV:'production',OPPORTUNITY_LOCAL:'1',OPPORTUNITY_APPROVED:'yes'};
    for(const view of [['hk'],['zh','hk'],['hk','feed.json'],['hk','atom.xml']]){
      const res=await GET(new Request('https://test.invalid/opportunities/'+view.join('/')),{params:Promise.resolve({view})});
      assert.equal(res.status,404);assert.match(res.headers.get('x-robots-tag'),/noindex/);
    }
  }finally{process.env=old;}
});

test('fabric facts are invariant under unrelated private metadata in both languages and feeds',async()=>{
  const record={...row,issued:'2026-12-24T00:00:00+08:00',deadline:'2027-02-03T12:00:00+08:00',
    fingerprint:'277116e1c822e0dfc0430735edaa547d2122ed7dcfd62f0cde1d95f2e1351871'};
  const only=(extra={})=>snapshot({},{records:new Map([['PTCSQ00626',{...record,...extra}]])});
  const extra={privateQuote:'DO_NOT_PUBLISH',bidIntent:'DO_NOT_PUBLISH',customer:'DO_NOT_PUBLISH',
    paid:true,outreach:true,eligibility:true,independentLot:true,fee:12345,party:'DO_NOT_PUBLISH'};
  const item=JSON.parse((await run('hk/feed.json',only(extra))).body).items[0];
  assert.equal(item.ref,'PTCSQ00626');
  assert.deepEqual(item.gates,{freePreview:true,paid:false,outreach:false});
  for(const field of ['eligibility','independentLot','fee','value','payment'])assert.equal(item[field],null);
  for(const url of ['hk','zh/hk','hk/'+item.id,'zh/hk/'+item.id,'hk/atom.xml?category=fabric','hk/feed.json','hk/follow']){
    const actual=await run(url,only(extra));
    assert.equal(actual.status,200);
    assert.deepEqual(actual,await run(url,only()));
    assert.doesNotMatch(actual.body,/DO_NOT_PUBLISH|checkout|sandbox|fingerprint|mandate|<form/i);
  }
  for(const path of ['hk?party=a','hk/feed.json?privateQuote=1','hk/follow?bidIntent=1','hk/atom.xml?paid=1'])
    assert.equal((await run(path,only())).status,400);
});
const {bindScan}=gl.default??gl;
const scanned={...snapshot(),bodyDigest:'a'.repeat(64)};
const receipt={schema:'hk-gld-preview-v1',observedAt:p.reviewedAt,sha256:scanned.bodyDigest,ids:[ids[0]]};
test('strict receipt mode rejects a missing receipt, replay against another XML and invented fields',()=>{
  assert.equal(bindScan(scanned,undefined,false),scanned);
  for(const raw of [undefined,'','not-json',JSON.stringify(receipt)+' ',...[
    {ids:[]},{ids:[ids[0],ids[0]]},{ids:['not-reviewed']},{sha256:'b'.repeat(64)},
    {observedAt:'2026-12-28T11:39:00Z'},{observedAt:'2026-12-28T11:51:00Z'},
    {schema:'other'},{paid:true},{raw:'private'}].map(o=>JSON.stringify({...receipt,...o}))])
    assert.throws(()=>bindScan(scanned,raw,true));
  assert.throws(()=>bindScan(scanned,'',false));
});
test('receipt only narrows the reviewed set in every view, never discloses the source digest',async()=>{
  const good=bindScan(scanned,JSON.stringify(receipt),true);
  const held=bindScan(scanned,JSON.stringify({...receipt,ids:[ids[1]]}),true);
  const get=async(path,s)=>hkResponse(path.split('/'),new URL('https://test.invalid/opportunities/'+path),
    (status,body)=>({status,body}),async()=>s,()=>now);
  for(const path of ['hk','zh/hk','hk/'+ids[0],'zh/hk/'+ids[0],'hk/feed.json','hk/atom.xml','hk/follow']){
    const res=await get(path,good);
    assert.equal(res.status,200);
    assert.ok(!res.body.includes(scanned.bodyDigest));
    assert.equal((await get(path,held)).status,503);
  }
  assert.equal(JSON.parse((await get('hk/feed.json',good)).body).verification,'source_and_receipt');
  assert.equal(JSON.parse((await get('hk/feed.json',scanned)).body).verification,'source_only');
  for(const change of [{status:'S'},{hold:true},{fingerprint:'changed'}])
    assert.equal(screen({...good,records:snapshot(change).records},now).items.length,0);
});
test('receipt expires during a cache hit at three hours or Hong Kong midnight',()=>{
  for(const [observedAt,limit] of [[p.reviewedAt,'2026-12-28T14:40:12Z'],['2026-12-28T15:55:00Z','2026-12-28T16:00:00Z']]){
    const end=Date.parse(limit);
    const s=bindScan({...scanned,checkedAt:new Date(end-1000).toISOString()},JSON.stringify({...receipt,observedAt}),true);
    assert.equal(screen(s,end-1).items[0].validUntil,new Date(end).toISOString());
    assert.throws(()=>screen(s,end));
  }
});
