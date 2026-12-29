import test from 'node:test';
import assert from 'node:assert/strict';
import * as listing from '../lib/opportunities.ts';
const {available,releaseDigest,exampleSnapshot,readSnapshot,mapXml,api}=listing.default??listing;
import * as rendering from '../lib/opportunity-page.ts';
const {page}=rendering.default??rendering;
const now=Date.parse('2030-01-02T12:00:00Z');
test('rejects undeclared fields, unapproved origins, duplicate IDs and unknown revision',()=>{
  for(const patch of [{email:'x'},{sourceUrl:'https://ungm.org/'},{revision:'x'},{timezone:'bogus'},{value:{minor:1}}]){
    const s=exampleSnapshot();Object.assign(s.items[0],patch);assert.throws(()=>readSnapshot(s,'preview',now));
  }
  const s=exampleSnapshot();assert.throws(()=>readSnapshot(s,'published',now));
  s.items.push(s.items[0]);assert.throws(()=>readSnapshot(s,'preview',now));
});
test('withdrawals and deadline equality remove listings, stale listings wait for recheck',()=>{
  const s=exampleSnapshot(),r=s.items[0];
  assert.equal(readSnapshot(s,'preview',now).active.length,1);
  assert.equal(readSnapshot(s,'preview',now+86400000).active.length,0);
  assert.ok(readSnapshot(s,'preview',Date.parse(r.deadline)).gone.has(r.id));
  s.withdrawn=[r.id];assert.equal(readSnapshot(s,'preview',now).active.length,0);
});
test('preview non-indexable, production canonical and sitemap partitions',()=>{
  const a=exampleSnapshot().items;
  const render=(m,index)=>page(a,a,a[0].id,true,m,new URLSearchParams(),index);
  const demo=render('preview',false);
  assert.match(demo,/noindex/);assert.doesNotMatch(demo,/application\/ld\+json|sandbox\/review|canonical/);
  const ready=render('published',true);
  assert.match(ready,/hreflang="zh-CN"/);assert.match(ready,/application\/ld\+json/);
  assert.match(ready,/金额未知/);assert.match(mapXml(Array(501).fill(a[0])),/sitemap-2/);
  assert.equal((mapXml(Array(501).fill(a[0]),2).match(/<loc>/g)||[]).length,2);
  assert.ok(api.paths['/opportunities/feed.json'].get);
});

test('production batch bound to reviewed content and time, stale or absent snapshots are unavailable',()=>{
  const issued=new Date(now).toISOString();
  const s=exampleSnapshot(), sample=s.items[0];
  s.items=Array.from({length:10},(_,i)=>({...sample,id:String(i+1).padStart(16,'0'),
    sourceUrl:sample.sourceUrl.replace('tenders.example','www.find-tender.service.gov.uk')}));
  const proof=releaseDigest(s,issued);
  assert.equal(available(s,issued,proof,now),true);
  assert.equal(available(s,issued,proof,now+86400000),false);
  assert.equal(available(s,issued,proof,Date.parse(sample.checkedAt)+86400000),false);
  s.items[0].category='changed';
  assert.equal(available(s,issued,proof,now),false);
  s.items=[];
  assert.equal(available(s,issued,releaseDigest(s,issued),now),false);
});
