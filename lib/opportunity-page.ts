import {siteUrl} from './site';
import {root,type Item,type Mode} from './opportunities';

export const esc=(x:unknown)=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'","&#39;");
export const css=`
*{box-sizing:border-box}body{background:#f5f6f8;color:#131720;font:16px/1.6 system-ui,sans-serif;margin:0;overflow-wrap:anywhere}
nav,main,footer{width:min(1080px,92%);margin:auto}nav,footer,.line,form{display:flex;align-items:center;justify-content:space-between;gap:15px;flex-wrap:wrap}
nav,footer{padding:21px 0}nav{border-bottom:1px solid #d7dae1}nav b{font-size:20px;letter-spacing:-.04em}
a{color:#3747bb;text-underline-offset:4px}nav a,.card{text-decoration:none;color:inherit}nav a:hover,.card:hover h2{text-decoration:underline}
main{padding:40px 0 24px}h1,h2,p,dl,dd{margin:0}h1{font-size:clamp(32px,5.5vw,60px);line-height:1.13;letter-spacing:-.045em;max-width:22em;margin:15px 0}h2{font-size:22px;line-height:1.28;margin-bottom:8px}
p{max-width:73ch;color:#49546a}small,dt,footer{color:#536178;font-size:14px}dt{padding-top:15px}dd{border-bottom:1px solid #e6e9ef;padding:4px 0 13px}
aside,.card,section{border-radius:18px;padding:clamp(18px,3vw,30px);background:white;border:1px solid #dee3eb}
.card{display:block;margin:15px 0}.card:hover{border-color:#6b74ea}.card h2{color:#3747bb;margin-top:16px}.tag{background:#e3e8ff;color:#293899;padding:4px 10px;border-radius:6px;font-size:13px}
.grid{display:grid;grid-template-columns:1.7fr 1fr;gap:18px;margin:25px 0}.grid>*{min-width:0}aside{color:white;background:#131827;align-self:start}aside p,aside small{color:#cdd3e0}aside a{color:white}
.note{background:#fff2d6;color:#694600;font-weight:600;padding:9px 4%;text-align:center;font-size:14px}
form{justify-content:flex-start;margin:25px 0}select,button,.btn{color:inherit;background:white;border:1px solid #cbd0dc;font:inherit;padding:10px 14px;border-radius:10px;max-width:100%}
button,.btn{color:white;background:#1a2243;cursor:pointer;text-decoration:none}aside .btn{background:#e1e5ff;color:#1f2b7b;display:block;text-align:center;margin:16px 0}
footer{border-top:1px solid #d7dae1;margin-top:20px}.muted{font-size:14px;margin:18px 0}time{font-variant-numeric:tabular-nums}
@media(max-width:720px){.grid{grid-template-columns:1fr}nav,form{gap:9px}nav{font-size:14px}main{padding-top:24px}select{flex:1 1 130px}footer{justify-content:flex-start}}`;
export function page(all:Item[], rows:Item[], id:string, zh:boolean, mode:Mode, query:URLSearchParams, index:boolean){
  const t=(en:string,cn:string)=>zh?cn:en;
  const demo=mode!=='published';
  const lang=t('en','zh-CN');
  const base=root+(zh?'/zh':'');
  const tail=id?'/'+id:'';
  const canonical=siteUrl+base+tail;
  const item=id?rows[0]:null;
  const copy=(x:Item)=>zh?x.zh:x.en;
  const title=item?copy(item).title:t('Procurement opportunities','采购商机');
  const intro=item?copy(item).summary:t('Check the specifications, eligibility and closing time for each lot. Follow the original notice for updates.','按标段核对规格、准入条件与截止时间。最新要求以采购方原公告为准。');
  const when=(x:Item)=>'<time datetime="'+esc(x.deadline)+'">'+esc(new Date(x.deadline).toLocaleString(lang,{timeZone:x.timezone,dateStyle:'medium',timeStyle:'short'}))+'</time> · '+esc(x.timezone);
  const facts=(x:Item)=>'<div class="line"><span class="tag">'+esc(x.country)+' · '+esc(x.category)+'</span><small>'+t('Closes ','截止 ')+when(x)+'</small></div>';
  const field=(k:string,v:string)=>'<dt>'+k+'</dt><dd>'+esc(v)+'</dd>';
  const filter=(key:'country'|'category',label:string)=>'<select aria-label="'+label+'" name="'+key+'"><option value="">'+label+'</option>'+
    [...new Set(all.map(x=>x[key]))].sort().map(x=>'<option'+(query.get(key)===x?' selected':'')+'>'+esc(x)+'</option>').join('')+'</select>';
  let body='';
  if(item){
    const x=item,c=copy(x),v=x.value;
    const amount=v?new Intl.NumberFormat(lang,{style:'currency',currency:v.currency,currencyDisplay:'code'}).format(v.minor/100)
      +' · '+(v.kind==='official'?t('Buyer estimate','买方估计'):t('Independent estimate','独立推估'))+' · '+v.confidence+' · '+v.asOf+' · '+v.basis:t('Unknown · no automatic quote','金额未知，暂不自动报价');
    body=facts(x)+'<div class="grid"><section><h2>'+t('Lot requirements','标段要求')+'</h2><dl>'+
      (x.buyer?field(t('Buyer','采购方'),x.buyer):'')+field(t('Quantity','数量'),x.quantity+' '+x.unit)+field(t('Quote scope','报价范围'),c.lot)+field(t('Eligibility','参与资格'),c.eligibility)+field(t('Risks','风险'),c.risks)+field(t('Delivery','交付'),c.delivery)+field(t('Payment','付款'),c.payment)+field(t('Indicative value','货值参考'),amount)+
      '</dl><p class="muted">'+(demo?t('Illustrative timeline','演示时间'):t('Source checked','核验于'))+' · '+esc(x.checkedAt)+'</p>'+
      (demo?'':'<a rel="noreferrer" href="'+esc(x.sourceUrl)+'">'+t('Read the free official notice ↗','免费查看官方原文 ↗')+'</a>')+
      '</section><aside><h2>'+t('Supplier decision brief','供应商决策包')+'</h2><p>'+t('An independent review of model fit, eligibility evidence, delivery risks and clarification questions.','独立核对型号适配性、资格证明、交付风险及需要向采购方澄清的问题。')+'</p>'+
      (mode==='local'&&v?'<a class="btn" href="/sandbox/review/'+x.id+'">'+t('Try a test order','试用模拟订单')+'</a>':'<p class="muted">'+t('Ordering is unavailable.','暂未开放购买。')+'</p>')+
      '<small>'+t('SeekAPI is independent of the buyer. No award is guaranteed.','SeekAPI 独立提供分析，不代理采购方，不保证中标。')+'</small></aside></div>';
  }else{
    body='<form method="get">'+filter('country',t('All countries','全部国家'))+filter('category',t('All categories','全部品类'))+'<button>'+t('Filter','筛选')+'</button><a href="'+base+'">'+t('Reset','重置')+'</a></form><small>'+rows.length+' '+t('results · earliest deadline first','项结果 · 按截止时间排序')+'</small>'+
    (rows.map(x=>'<a class="card" href="'+base+'/'+x.id+'">'+facts(x)+'<h2>'+esc(copy(x).title)+' →</h2><p>'+esc(copy(x).summary)+'</p></a>').join('')||'<p>'+t('No matching lots.','没有符合条件的标段。')+'</p>');
  }
  const meta=index?'<link rel="canonical" href="'+canonical+'">'+['en','zh-CN','x-default'].map(k=>'<link rel="alternate" hreflang="'+k+'" href="'+siteUrl+root+(k==='zh-CN'?'/zh':'')+tail+'">').join('')+
    '<script type="application/ld+json">'+JSON.stringify({'@context':'https://schema.org','@type':item?'WebPage':'CollectionPage',name:title,description:intro,inLanguage:lang,url:canonical,...(item?{citation:item.sourceUrl,dateModified:item.checkedAt}:{})}).replaceAll('<','\\u003c')+'</script>':'<meta name="robots" content="noindex,nofollow,noarchive">';
  return '<!doctype html><html lang="'+lang+'"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+(demo?t('Example · ','演示 · '):'')+esc(title)+' | SeekAPI</title><meta name="description" content="'+esc(intro)+'">'+meta+'<style>'+css+'</style></head><body>'+
    (demo?'<div class="note">'+t('Fictional example · No live tender or payment','虚构演示 · 非真实采购 · 不收款')+'</div>':'')+
    '<nav><a href="'+base+'"><b>SeekAPI</b> / '+t('Suppliers','供应商')+'</a><a href="'+root+(zh?'':'/zh')+tail+'">'+t('简体中文','English')+'</a></nav>'+
    '<main>'+(id?'<a href="'+base+'">← '+t('All opportunities','全部商机')+'</a>':'')+'<h1>'+esc(title)+'</h1><p style="margin-bottom:22px">'+esc(intro)+'</p>'+body+'</main>'+
    '<footer>SeekAPI Technology Limited '+(demo?'<a href="'+base+'/hk">'+t('Hong Kong · free notice preview','香港免费公告预览')+'</a>':'')+'<a href="'+root+'/feed.json">JSON feed</a><a href="'+root+'/openapi.json">OpenAPI</a>'+
    (demo?'':'<span>Contains public sector information licensed under the <a href="https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/">Open Government Licence v3.0</a>.</span>')+'</footer></body></html>';
}
