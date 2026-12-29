// Review applies only to independent bilingual summaries. No source text is returned by the parser.
import {createHash} from 'node:crypto';
import {scanReader} from './hk-scan-reader';
import {SaxesParser} from 'saxes';

export const provenance={
  attribution:'Source data from the Government of the Hong Kong Special Administrative Region, Government Logistics Department and Correctional Services Department via DATA.GOV.HK. The Government and relevant organisations own the intellectual property rights in the data and all copies. Independent summaries by SeekAPI, without government endorsement.',
  attributionZh:'資料來源為香港特別行政區政府政府物流服務署及懲教署經 DATA.GOV.HK 提供的公開資料。政府及有關機構擁有原資料及所有複本的知識產權。SeekAPI 獨立編寫摘要，未獲政府背書。',
  dataset:'https://data.gov.hk/en-data/dataset/hk-gld-gldetb-gldetb-tendernotice', terms:'https://data.gov.hk/en/terms-and-conditions', xml:'https://pcms2.gld.gov.hk/iportal/TenderNotice.xml',
  reviewedAt:'2026-12-28T11:40:12Z', reviewUntil:'2027-01-04T11:40:12Z',
};
export const categories=['printing-paper','fabric'] as const;
const sha=(s:string)=>createHash('sha256').update(s).digest('hex');
const official='https://pcms2.gld.gov.hk/iprod/#/STA00303?tenderReferenceNumber=';
const paper={category:categories[0],buyer:'Government Logistics Department',buyerZh:'政府物流服務署'};
const reviewed=[
  {...paper,ref:'A0600222026',pin:'60a669431e0648629375f9b3cf906d0c1f5ab2d94cc26235a93bbd9473fc732f',
    en:{title:'Recycled white woodfree paper · 80 and 100 g/m²',quantity:'2 groups · volume unspecified',use:'Printing forms and booklets over 24 months.',
      delivery:'On demand. The English listing uses the later of 16 weeks after order and the date specified on the order. The Chinese listing refers to the tender documents. Confirm before quoting.'},
    zh:{title:'再造白色道林紙（書紙） · 每平方米 80 及 100 克',quantity:'2 個組別，實物量待核',use:'供印製表格及小冊子，合約期 24 個月。',
      delivery:'按需下單。英文摘要列明按下單後 16 週或訂單指定日期，取較後者。中文摘要要求參閱標書，報價前須確認。'}},
  {...paper,ref:'A0600422026',pin:'25356fae3c62353a0d97bc01690167b4ec104d3e459c108e37db9330efc23a5e',
    en:{title:'Two-side coated art paper · 128 g/m²',quantity:'2 items · volume unspecified',use:'Matt and gloss finishes for newsletters and reports over 18 months.',
      delivery:'On demand. The English listing uses the later of 12 weeks after order and the date specified on the order. The Chinese listing refers to the tender documents. Confirm before quoting.'},
    zh:{title:'雙面塗料美術紙 · 每平方米 128 克',quantity:'2 個項目，實物量待核',use:'啞面及光面，供印製刊物及報告，合約期 18 個月。',
      delivery:'按需下單。英文摘要列明按下單後 12 週或訂單指定日期，取較後者。中文摘要要求參閱標書，報價前須確認。'}},
  {ref:'PTCSQ00626',pin:'277116e1c822e0dfc0430735edaa547d2122ed7dcfd62f0cde1d95f2e1351871',
    category:categories[1],buyer:'Correctional Services Department',buyerZh:'懲教署',
    en:{title:'Assorted-colour casement cloth',quantity:'700,000 metres',use:'Fabric for making X-ray and maternity gowns for the Hospital Authority. Confirm fibre content, width and colour breakdown.',
      delivery:'Consult the tender documents for delivery conditions.'},
    zh:{title:'雜色細棉布',quantity:'700,000 米',use:'供製作醫院管理局用的 X 光袍及產科袍等衣物。成分、幅寬及分色數量待確認。',delivery:'交貨條件須參閱招標文件。'}},
].map(x=>({...x,id:sha('hk_gld_etb:'+x.ref).slice(0,24),sourceUrl:official+x.ref}));
export const ids=reviewed.map(x=>x.id);
const fields=["ClosingDateTime","DeliveryScheduleChinese","DeliveryScheduleEnglish","DownloadOnly","ETApplicationChinese","ETApplicationEnglish","ETQtyDescriptionChinese","ETQtyDescriptionEnglish","IssueDateTime","IssuingDepartmentNameChinese","IssuingDepartmentNameEnglish","Link","NewAddendumIndicator","ReqDepartmentNameChinese","ReqDepartmentNameEnglish","RevClosingDateIndicator","Status","SubjectChinese","SubjectEnglish","TenderNo"];
const ignored=new Set(['TelephoneNumber','Fax','Email','NewTenderIndicator']);
const header=['DepartmentEnglish','DepartmentChinese','Website','GenerationDate'];
const max=2*1024*1024;
const age=14*3600000;
function check(value:unknown):asserts value {if(!value)throw Error('GLD recheck required');}
function hkt(s:string){
  check(/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(s));
  const local=s.replace(' ','T');
  check(new Date(local+'Z').toISOString()===local+'.000Z');
  return local+'+08:00';
}
type Evidence={fingerprint:string,issued:string,deadline:string,status:string,hold:boolean};
export type Snapshot={generatedAt:string,checkedAt:string,records:Map<string,Evidence>; bodyDigest?:string; scan?:{ids:string[];observedAt:string}};

// This operator-only receipt may narrow the reviewed set. It cannot add
// summaries, enable indexing or open the closed production route.
export function bindScan(s:Snapshot,raw:string|undefined,required:boolean):Snapshot {
  if(raw===undefined&&!required)return s;
  check(raw&&raw.length<512);
  const proof=JSON.parse(raw);
  const {schema,observedAt,sha256,ids:allowed}=proof;
  check(schema==='hk-gld-preview-v1' && typeof sha256==='string' && /^[0-9a-f]{64}$/.test(sha256)
    && sha256===s.bodyDigest && typeof observedAt==='string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(observedAt)
    && new Date(observedAt).toISOString()===observedAt.replace('Z','.000Z')
    && Date.parse(observedAt)>=Math.max(Date.parse(s.generatedAt),Date.parse(provenance.reviewedAt))
    && Date.parse(observedAt)<=Date.parse(s.checkedAt)
    && Array.isArray(allowed)&&allowed.length>0&&allowed.every((id,i)=>ids.includes(id)&&(!i||id>allowed[i-1]))
    && JSON.stringify({schema,observedAt,sha256,ids:allowed})===raw);
  return {...s,scan:{ids:allowed,observedAt}};
}
function receiptExpiry(s:Snapshot){
  if(!s.scan)return Infinity;
  const t=Date.parse(s.scan.observedAt), day=86400000, offset=8*3600000;
  return Math.min(t+180*60000,(Math.floor((t+offset)/day)+1)*day-offset);
}

export function parseListing(xml:string,checkedAt:string):Snapshot {
  check(Buffer.byteLength(xml)<=max);
  const meta:Record<string,string>=Object.create(null),seen=new Set<string>(),records=new Map<string,Evidence>();
  let row:Record<string,string>=Object.create(null), names=new Set<string>(),path:string[]=[],value='';
  const parser=new SaxesParser();
  const read=(chunk:string)=>{
    const name=path[path.length-1];
    if(path.length===3&&ignored.has(name))return;
    if(path.length===3||path.length===2&&header.includes(name))value+=chunk;
    else check(!chunk.trim());
  };
  parser.on('doctype',()=>check(false));parser.on('text',read);parser.on('cdata',read);
  parser.on('opentag',({name,attributes})=>{
    check(!Object.keys(attributes).length);
    if(!path.length)check(name==='TenderNoticeList');
    else if(path.length===1){
      if(name==='TenderNoticeRecord'){row=Object.create(null);names=new Set();}
      else check(header.includes(name)&&!(name in meta));
    }else{
      check(path.length===2&&path[1]==='TenderNoticeRecord'&&!names.has(name)&&(fields.includes(name)||ignored.has(name)));
      names.add(name);
    }
    value='';path.push(name);
  });
  parser.on('closetag',()=>{
    const name=path.pop()!;
    if(path.length===2){if(!ignored.has(name))row[name]=value;}
    else if(path.length===1&&name!=='TenderNoticeRecord')meta[name]=value;
    else if(name==='TenderNoticeRecord'){
      const ref=row.TenderNo;
      check(ref&&!seen.has(ref)&&row.Link?.startsWith(official)&&decodeURIComponent(row.Link.slice(official.length))===ref);
      seen.add(ref);
      check(['I','L','S'].includes(row.Status)&&row.SubjectEnglish&&row.ReqDepartmentNameEnglish);
      const issued=hkt(row.IssueDateTime),deadline=hkt(row.ClosingDateTime);
      if(!reviewed.some(x=>x.ref===ref))return;
      const fingerprint=sha(JSON.stringify(fields.map(k=>[k,row[k]?.trim()])));
      records.set(ref,{fingerprint,issued,deadline,status:row.Status,
        hold:names.size!==fields.length+ignored.size||[row.NewAddendumIndicator,row.RevClosingDateIndicator,row.DownloadOnly].some(x=>x!=='N')});
    }
  });
  parser.write(xml).close();
  check(meta.DepartmentEnglish==='Government Logistics Department'&&meta.Website==='https://pcms2.gld.gov.hk/iprod'&&seen.size>0);
  return {generatedAt:hkt(meta.GenerationDate),checkedAt,records};
}
export function inWindow(now:number){return Date.parse(provenance.reviewedAt)<=now&&now<Date.parse(provenance.reviewUntil);}
export function screen(snapshot:Snapshot,now:number){
  const generated=Date.parse(snapshot.generatedAt), checked=Date.parse(snapshot.checkedAt);
  const expires=receiptExpiry(snapshot);
  check(now<expires&&inWindow(now)&&generated>=Date.parse('2026-12-28T13:56:23+08:00')&&generated<=checked&&checked<=now&&now-checked<90000&&now-generated<age);
  const gone=new Set<string>();
  const items=reviewed.flatMap(({pin,...copy})=>{
    const record=snapshot.records.get(copy.ref);
    if(!record)return [];
    if(record.status==='L'||Date.parse(record.deadline)<=now){gone.add(copy.id);return [];}
    if(snapshot.scan&&!snapshot.scan.ids.includes(copy.id))return [];
    if(record.status!=='I'||record.hold||record.fingerprint!==pin||Date.parse(record.issued)>generated)return [];
    // Only public facts. Never join a customer, bid or matching ledger into this route.
    const {id,ref,category,buyer,buyerZh,sourceUrl}=copy;
    const facts=({title,quantity,use,delivery}:typeof copy.en)=>({title,quantity,use,delivery});
    return [{id,ref,category,buyer,buyerZh,sourceUrl,en:facts(copy.en),zh:facts(copy.zh),country:'HK',timezone:'Asia/Hong_Kong',issued:record.issued,deadline:record.deadline,
      status:'issued',eligibility:null,independentLot:null,payment:null,value:null,fee:null,
      gates:{freePreview:true,paid:false,outreach:false},...provenance,generatedAt:snapshot.generatedAt,checkedAt:snapshot.checkedAt,
      validUntil:new Date(Math.min(Date.parse(record.deadline),Date.parse(provenance.reviewUntil),generated+age,checked+90000,expires)).toISOString()}];
  });
  return {items,gone};
}
// Keep only reviewed hashes, times and state. Never fall back to an old response on failure.
async function refresh():Promise<Snapshot>{
  const response=await fetch(provenance.xml,{redirect:'error',cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(18000)});
  check(response.status===200&&response.url===provenance.xml&&/^(?:text|application)\/xml(\s*;|$)/i.test(response.headers.get('content-type')||'')&&response.body);
  const reader=response.body.getReader(), decoder=new TextDecoder('utf-8',{fatal:true});
  const digest=createHash('sha256');
  let data='',bytes=0;
  try{
    for(;;){
      const part=await reader.read();
      if(part.done)break;
      bytes+=part.value.byteLength;check(bytes<=max);
      digest.update(part.value);
      data+=decoder.decode(part.value,{stream:true});
    }
    return {...parseListing(data+decoder.decode(),new Date().toISOString()),bodyDigest:digest.digest('hex')};
  }finally{await reader.cancel();}
}
// A hold is sticky across refreshes within the running instance. A shared
// revocation log and new approval are required before public distribution.
export function guard(){
  let high=0;
  const holds=new Map<string,Evidence|undefined>();
  return (snapshot:Snapshot,now:number)=>{
    const generation=Date.parse(snapshot.generatedAt);
    check(generation>=high);
    const {items}=screen(snapshot,now);
    high=generation;
    for(const x of reviewed){
      const row=snapshot.records.get(x.ref);
      if(!items.some(y=>y.id===x.id)&&(!holds.has(x.ref)||row?.status==='L'))holds.set(x.ref,row);
    }
    const records=new Map(snapshot.records);
    for(const [ref,row] of holds)if(row)records.set(ref,row);else records.delete(ref);
    return {...snapshot,records};
  };
}
// Share only the verified public XML projection. Never cache affirmative scan authority.
// A slow source fetch is followed by a second read to catch a superseding failure.
export function createListing(readXML=refresh,clock=Date.now){
  const verify=guard();
  let lastScan=0;
  const withdrawn=new Set<string>();
  let cache:Snapshot|undefined,pending:Promise<Snapshot>|undefined;
  return async(read=scanReader(process.env))=>{
    let raw=await read();
    const sampled=raw===undefined ? 0 : Date.parse(JSON.parse(raw).observedAt);
    const now=clock();
    check(Number.isFinite(sampled) && sampled<=now && sampled>=lastScan);
    if(!cache || now-Date.parse(cache.checkedAt)>=90000 || sampled>Date.parse(cache.checkedAt)){
      pending??=readXML().then(s=>verify(s,clock())).finally(()=>{pending=undefined;});
      cache=await pending;
      if(raw!==undefined){
        const again=await read();
        check(again!==undefined && Date.parse(JSON.parse(again).observedAt)>=sampled);
        raw=again;
      }
    }
    const bound=bindScan(cache,raw,raw!==undefined);
    screen(bound,clock());
    if(bound.scan){
      // Reject an earlier response arriving late or an unexplained expansion.
      // Only a new reviewed version can re-admit a withdrawn ID.
      const observed=Date.parse(bound.scan.observedAt);
      check(observed>=lastScan && !bound.scan.ids.some(id=>withdrawn.has(id)));
      lastScan=observed;
      for(const id of ids)if(!bound.scan.ids.includes(id))withdrawn.add(id);
    }
    return bound;
  };
}
export const listing=createListing();
