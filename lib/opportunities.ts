import {createHash} from 'node:crypto';
import {siteUrl} from './site';

type Copy = Record<'title'|'summary'|'eligibility'|'risks'|'delivery'|'payment'|'lot',string>;
type Value = {minor:number; currency:'USD'|'GBP'; kind:'official'|'estimate';
  confidence:'high'|'medium'; asOf:string; basis:string};
export type Item = {
  id:string; revision:string; country:string; category:string; buyer:string|null;
  sourceUrl:string; checkedAt:string; deadline:string; timezone:string;
  quantity:string; unit:string; en:Copy; zh:Copy; value:Value|null;
};
export type Snapshot = {version:number; items:Item[]; withdrawn:string[]; aliases:Record<string,string>};
export type Mode = 'closed'|'preview'|'local'|'published';
export const root = '/opportunities';
const idPattern = /^[a-f0-9]{16,32}$/;
const source = /^https:\/\/www\.find-tender\.service\.gov\.uk\/Notice\/\d{6}-\d{4}$/;
const example = /^https:\/\/tenders\.example\/Notice\/\d{6}-\d{4}$/;
const timestamp = (v:string) => typeof v === 'string' && /T.*(Z|[+-]\d\d:\d\d)$/.test(v) && Number.isFinite(Date.parse(v));
const content = (s:unknown) => typeof s==='string' && !!s.trim() && s.length<=1800 && !/[@<>\u0000-\u001f]|https?:\/\//i.test(s);
function exact(v:object, keys:string) {
  return !!v && typeof v==='object' && Object.keys(v).sort().join(' ')===keys.split(' ').sort().join(' ');
}
function valid(r:Item, demo:boolean){
  if (!exact(r,'id revision country category buyer sourceUrl checkedAt deadline timezone quantity unit en zh value')) return false;
  const v = r.value;
  try { new Intl.DateTimeFormat('en',{timeZone:r.timezone}); } catch {return false;}
  return idPattern.test(r.id) && /^[a-f0-9]{64}$/.test(r.revision)
    && /^[A-Z]{2}$/.test(r.country) && /^[a-z][a-z0-9-]{1,60}$/.test(r.category)
    && (r.buyer===null || content(r.buyer)) && (demo?example:source).test(r.sourceUrl)
    && timestamp(r.deadline) && timestamp(r.checkedAt) && content(r.timezone)
    && content(r.quantity) && content(r.unit)
    && [r.en,r.zh].every(c=>exact(c,'title summary eligibility risks delivery payment lot') && Object.values(c).every(content))
    && (v===null || (exact(v,'minor currency kind confidence asOf basis') && content(v.basis) &&
        ['USD','GBP'].includes(v.currency) && ['official','estimate'].includes(v.kind)
        && ['high','medium'].includes(v.confidence) && Number.isSafeInteger(v.minor) && v.minor>0
        && /^\d{4}-\d\d-\d\d$/.test(v.asOf) && Date.parse(v.asOf)<=Date.parse(r.checkedAt)));
}
export function readSnapshot(s:Snapshot,mode:Mode,now:number){
  if(!exact(s,'version items withdrawn aliases') || s.version!==1 || !Array.isArray(s.items)
    || !Array.isArray(s.withdrawn) || !s.withdrawn.every(x=>idPattern.test(x))
    || !s.aliases || typeof s.aliases!=='object' || Array.isArray(s.aliases)
    || !s.items.every(r=>valid(r,mode!=='published'))) throw Error('Invalid public projection');
  const ids = new Set(s.items.map(x=>x.id));
  if (ids.size!==s.items.length || Object.entries(s.aliases).some(([a,b])=>!idPattern.test(a)||ids.has(a)||!ids.has(b)))
    throw Error('Ambiguous ID');
  const gone = new Set(s.withdrawn);
  for (const x of s.items) if(Date.parse(x.deadline)<=now) gone.add(x.id);
  const active=s.items.filter(x=>!gone.has(x.id) && now>=Date.parse(x.checkedAt)
    && now-Date.parse(x.checkedAt)<86400000).sort((a,b)=>Date.parse(a.deadline)-Date.parse(b.deadline));
  return {active,gone,ids};
}
// A release binds the reviewed snapshot and review time. An old environment
// value cannot authorize a replacement dataset or an expired rollback.
export function releaseDigest(s:Snapshot,issued:string) {
  const canonical=(x:unknown):unknown=>Array.isArray(x)?x.map(canonical):
    x && typeof x==='object'?Object.fromEntries(Object.entries(x).sort(([a],[b])=>a<b?-1:a>b?1:0)
      .map(([k,v])=>[k,canonical(v)])):x;
  return createHash('sha256').update(JSON.stringify(canonical({issued,snapshot:s}))).digest('hex');
}
export function available(s:Snapshot,issued:string,approval:string,now:number) {
  if(!timestamp(issued) || now<Date.parse(issued) || now-Date.parse(issued)>=86400000
      || s.items.length<10 || s.items.length>50 || approval!==releaseDigest(s,issued))return false;
  const then=readSnapshot(s,'published',Date.parse(issued));
  return then.active.length===s.items.length && readSnapshot(s,'published',now).active.length>0;
}
export function exampleSnapshot():Snapshot {
  // An explicitly fictional training case with no actual buying organisation.
  return {version:1,aliases:{},withdrawn:[],items:[{
    id:'0000000000000001',revision:'0'.repeat(64),country:'GB',category:'industrial-pumps',buyer:null,
    sourceUrl:'https://tenders.example/Notice/000001-2026',checkedAt:'2030-01-02T08:00:00Z',
    deadline:'2030-01-12T12:00:00Z',timezone:'Europe/London',quantity:'24',unit:'pcs',value:null,
    en:{title:'Stainless steel transfer pumps',summary:'24 centrifugal pumps for a water loop. Verify 316L wetted parts and a duty point of 18 m³/h at 24 m head.',
      eligibility:'Demonstrate the specified duty point and material traceability.',risks:'Motor voltage and seal compatibility require clarification.',
      lot:'One complete lot of 24 pumps',delivery:'Confirm the destination and commissioning scope.',payment:'Payment milestones unknown.'},
    zh:{title:'不锈钢输送泵',summary:'循环水系统用离心泵 24 台。需核对 316L 过流部件，以及扬程 24 米时每小时 18 立方米的工况。',eligibility:'需提供性能曲线及材质追溯文件。',risks:'电机电压与密封适用性仍待澄清。',lot:'整批 24 台',delivery:'需确认交货地及调试范围。',payment:'付款节点未知。'}
  }]};
}
export function mapXml(items:Item[], part?:number){
  const ns='xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"';
  const size=500;
  const base=siteUrl+root;
  if(part===undefined) return '<sitemapindex '+ns+'>'+Array.from({length:Math.ceil(items.length/size)},(_,i)=>
    '<sitemap><loc>'+base+'/sitemap-'+(i+1)+'.xml</loc></sitemap>').join('')+'</sitemapindex>';
  return '<urlset '+ns+'>'+items.slice((part-1)*size,part*size).flatMap(r=>['','/zh'].map(lang=>
    '<url><loc>'+base+lang+'/'+r.id+'</loc><lastmod>'+r.checkedAt+'</lastmod></url>')).join('')+'</urlset>';
}
export const api = {openapi:'3.1.0',info:{title:'SeekAPI supplier opportunities · read only',version:'1.0.0'},
  paths:{[root+'/feed.json']:{get:{operationId:'listOpportunities',summary:'Current reviewed summaries or labelled synthetic examples',
    parameters:['country','category','id'].map(name=>({name,in:'query',schema:{type:'string'}})),
    responses:{200:{description:'Free. Check example, status, deadline and source before use.',content:{'application/json':{schema:{
      type:'object',required:['example','items'],properties:{example:{type:'boolean'},items:{type:'array',items:{type:'object',
        required:['id','status','deadline','checkedAt','en','zh','value'],properties:{id:{type:'string'},status:{enum:['example','open']},
        sourceUrl:{type:['string','null']},deadline:{type:'string',format:'date-time'},checkedAt:{type:'string',format:'date-time'},
        en:{type:'object'},zh:{type:'object'},value:{type:['object','null'],description:'minor uses cents or pence. Null means unknown.'}}}}}}}}},
    503:{description:'No current verified snapshot'}}}}}};
