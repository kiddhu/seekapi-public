import {root} from './opportunities';
import {esc,css} from './opportunity-page';
import {categories,ids,inWindow,listing,provenance as p,screen} from './hk-gld';

type Respond=(status:number,body:string,type?:string,index?:boolean,extra?:Record<string,string>)=>Response;
type Rows=ReturnType<typeof screen>['items'];
const hk=root+'/hk';
const link=(url:string,label:string)=>'<a href="'+esc(url)+'">'+esc(label)+'</a>';
const when=(date:string)=>'<time datetime="'+esc(date)+'">'+esc(date.slice(0,16).replace('T',' '))+' HKT</time>';
function atom(rows:Rows,self:string,updated:string){
  // Relative links resolve against the requested preview. No production canonical, secrets or access tokens.
  return '<?xml version="1.0" encoding="utf-8"?><feed xmlns="http://www.w3.org/2005/Atom" xml:lang="en">'+
    '<id>urn:seekapi:hk:'+esc(self)+'</id><title>SeekAPI · Hong Kong · free preview</title><updated>'+updated+'</updated>'+
    '<link rel="self" href="'+esc(self)+'"/><link rel="license" href="'+p.terms+'"/><link rel="related" href="'+p.dataset+'"/>'+
    '<author><name>SeekAPI Technology Limited</name></author><rights>'+esc(p.attribution)+'</rights>'+
    rows.map(x=>'<entry><id>urn:seekapi:hk:'+x.id+'</id><updated>'+x.reviewedAt+'</updated><published>'+x.issued+'</published>'+
      '<title>'+esc(x.ref+' · '+x.en.title)+'</title><link href="'+hk+'/'+x.id+'"/><link rel="via" href="'+esc(x.sourceUrl)+'"/>'+
      '<summary>'+esc(x.buyer+' · '+x.en.quantity+' · '+x.en.use+' Closes '+x.deadline+'. Check the official notice before acting. Eligibility and value unverified. No orders.')+
      '</summary><rights>'+esc(p.attribution)+'</rights></entry>').join('')+'</feed>';
}
export async function hkResponse(parts:string[],url:URL,respond:Respond,read=listing,clock=Date.now){
  const zh=parts[0]==='zh', key=parts[zh?2:1]||'', q=url.searchParams, category=q.get('category')??'';
  const t=(en:string,cn:string)=>zh?cn:en;
  const detail=ids.includes(key), json=key==='feed.json', rss=key==='atom.xml', follow=key==='follow';
  if(parts.length>(zh?3:2)||zh&&(json||rss)||key&&!detail&&!json&&!rss&&!follow)return respond(404,'Not found');
  if(q.size&&(detail||q.size!==1||!categories.some(x=>x===category)))return respond(400,'Unknown filter');
  const wait=()=>respond(503,t('Waiting for source and review checks. Orders disabled.','正等候核實來源及複核。暫停接單。'),'text/plain',false,{'Retry-After':'900'});
  if(!inWindow(clock()))return wait();
  let result:ReturnType<typeof screen>,source:Awaited<ReturnType<typeof read>>;
  try{source=await read();result=screen(source,clock());}catch{return wait();}
  if(result.gone.has(key))return respond(410,t('Closed or cancelled.','已截止或取消。'));
  const rows=result.items.filter(x=>detail?key===x.id:!category||x.category===category);
  if(detail&&!rows.length||!result.items.length)return wait();
  const filter=category?'?category='+category:'', feed=hk+'/atom.xml'+filter;
  if(json)return respond(200,JSON.stringify({...p,preview:true,verification:source.scan?'source_and_receipt':'source_only',generatedAt:source.generatedAt,checkedAt:source.checkedAt,...(source.scan?{scanObservedAt:source.scan.observedAt}:{}),
    warning:'Only recently flagged changes are visible. Recheck the official notice. Eligibility, payment and split bidding unverified.',
    items:rows}),'application/json');
  if(rss)return respond(200,atom(rows,feed,source.generatedAt),'application/atom+xml');

  const item=detail?rows[0]:null,lang=zh?'zh-Hant':'en',base=zh?root+'/zh/hk':hk;
  const scope=item?'?category='+item.category:filter;
  const other=(zh?hk:root+'/zh/hk')+(key?'/'+key:'')+filter;
  const label=(s:string)=>s==='fabric'?t('Fabric','布料'):s==='printing-paper'?t('Printing paper','印刷用紙'):t('All categories','全部品類');
  const copy=(x:Rows[number])=>zh?x.zh:x.en;
  const buyer=(x:Rows[number])=>zh?x.buyerZh:x.buyer;
  const facts=(x:Rows[number])=>'<div class="line"><span class="tag">'+esc(x.ref)+' · '+label(x.category)+'</span><small>'+t('Closes ','截標 ')+when(x.deadline)+'</small></div>';
  const title=item?copy(item).title:follow?t('Follow Hong Kong notices','訂閱香港採購公告'):t('Hong Kong goods tenders','香港貨物採購公告');
  const field=(name:string,value:string)=>'<dt>'+name+'</dt><dd>'+esc(value)+'</dd>';
  const warning=t('Check the official notice for eligibility, changes and separate bidding rights. Recent change flags do not cover all amendments.','准入、補遺及分項報價權須查閱官方公告。近期變更標記未涵蓋全部補遺。');
  const subscribe=link(base+'/follow'+scope,t('Follow ','訂閱')+label(item?.category||category));
  let content='';
  if(item){
    const c=copy(item);
    content=facts(item)+'<div class="grid"><section><h2>'+esc(buyer(item))+'</h2><p>'+esc(c.use)+'</p><dl>'+
      field(t('Quantity','數量'),c.quantity)+field(t('Delivery','交貨'),c.delivery)+
      field(t('Value and payment','貨值及付款'),t('Unknown. No service fee quoted.','未披露，暫不報服務費。'))+
      field(t('Eligibility and bidding scope','資格及報價範圍'),warning)+
      '<dt>'+t('Issued','發出')+'</dt><dd>'+when(item.issued)+'</dd></dl></section><aside><h2>'+t('Check with the issuer','核對官方資料')+'</h2>'+
      '<p>'+t('The XML lists this notice as issued. Confirm current status and full terms before acting. SeekAPI does not represent the buyer or guarantee an award.','公開 XML 列為已發出。行動前請確認最新狀態及完整條款。SeekAPI 不代表買方，亦不保證中標。')+'</p>'+
      '<a class="btn" href="'+esc(item.sourceUrl)+'">'+t('Official notice ↗','官方公告 ↗')+'</a>'+subscribe+'</aside></div>';
  }else{
    content='<div class="line" style="margin:24px 0">'+['',...categories].map(k=>k===category?'<b class="tag">'+label(k)+'</b>':link(base+(follow?'/follow':'')+(k?'?category='+k:''),label(k))).join('')+'</div>'+
      (follow?'<section><h2>'+label(category)+' · Atom</h2><p>'+
        t('Copy this feed link to a reader with preview access. Remove it there to stop. The feed contains English summaries. We collect no email or send messages. Reader copies may outlive a notice. Recheck each link.',
        '請將下方連結加入有預覽權限的閱讀器，移除即可取消。訂閱內容為英文摘要。無須提供電郵，我們不會寄信。閱讀器可能保留過期內容，請逐項重查。')+
        '</p><p style="margin-top:12px">'+link(feed,t('Open Atom feed','開啟 Atom 訂閱源'))+'</p></section>':'<p>'+warning+'</p><p style="margin-top:12px">'+subscribe+'</p>')+
      '<p class="muted">'+rows.length+t(' reviewed notices · value unknown',' 項已核對公告 · 貨值未披露')+'</p>'+
      rows.map(x=>'<a class="card" href="'+base+'/'+x.id+'">'+facts(x)+'<h2>'+esc(copy(x).title)+' →</h2><b>'+esc(buyer(x))+' · '+esc(copy(x).quantity)+'</b><p>'+esc(copy(x).use)+'</p></a>').join('');
  }
  const body='<!doctype html><html lang="'+lang+'"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
    '<meta name="robots" content="noindex,nofollow,noarchive"><title>'+esc(title)+' | SeekAPI</title><style>'+css+'</style>'+
    '<link rel="alternate" type="application/atom+xml" title="Hong Kong (English)" href="'+hk+'/atom.xml'+scope+'"></head>'+
    '<body><div class="note">'+t('Free preview · No orders or outreach','免費預覽 · 暫停接單及外聯')+'</div>'+
    '<nav><a href="'+base+'"><b>SeekAPI</b> / '+t('Hong Kong','香港')+'</a>'+link(other,t('繁體中文','English'))+'</nav><main>'+
    (key?link(base,t('← All notices','← 全部公告')):'')+'<h1>'+esc(title)+'</h1>'+content+
    '<p class="muted">'+t('XML generated ','XML 生成於 ')+when(source.generatedAt)+t(' · Checked ',' · 核對於 ')+esc(source.checkedAt)+
    (source.scan?t(' · Scan receipt matched · Scanned ',' · 已比對掃描回執，掃描於 ')+esc(source.scan.observedAt):t(' · Official feed only',' · 僅核對官方資料源'))+
    t(' · Review expires ',' · 複核有效至 ')+esc(p.reviewUntil)+'</p></main><footer><p>'+esc(t(p.attribution,p.attributionZh))+'</p>'+
    link(p.dataset,'DATA.GOV.HK')+link(p.xml,t('Official XML','官方 XML'))+link(p.terms,t('Terms of use','使用條款'))+link(hk+'/feed.json'+scope,'JSON')+'</footer></body></html>';
  return respond(200,body,'text/html');
}
