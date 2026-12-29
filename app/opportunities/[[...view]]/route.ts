import {hkResponse} from '@/lib/hk-opportunity-page';
import snapshot from '@/data/opportunities.json';
import {isPublicProduction,siteUrl} from '@/lib/site';
import {api,available,exampleSnapshot,mapXml,readSnapshot,root,type Mode,type Snapshot} from '@/lib/opportunities';
import {page} from '@/lib/opportunity-page';

export const dynamic='force-dynamic';
type Context={params:Promise<{view?:string[]}>};
export async function GET(req:Request,ctx:Context) {
  const url=new URL(req.url), parts=(await ctx.params).view??[];
  const local=!process.env.VERCEL && process.env.VERCEL_ENV!=='production' && process.env.OPPORTUNITY_LOCAL==='1';
  const mode:Mode=local?'local':process.env.VERCEL_ENV==='preview'?'preview':
    isPublicProduction && process.env.OPPORTUNITY_APPROVED?'published':'closed';
  const demo=mode!=='published';
  function response(status:number,body:string,type='text/plain',index=false,extra:Record<string,string>={}){
    return new Response(body,{status,headers:{'Content-Type':type+'; charset=utf-8','Cache-Control':'no-store',
      'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',
      'Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
      ...(!index?{'X-Robots-Tag':'noindex, nofollow, noarchive'}:{}),...extra}});
  }
  if(mode==='closed') return response(404,'Not found');
  if(parts[0]==='hk'||parts[0]==='zh'&&parts[1]==='hk'){
    if(mode!=='preview'&&mode!=='local')return response(404,'Not found');
    return hkResponse(parts,url,response);
  }
  let s:Snapshot, set:ReturnType<typeof readSnapshot>;
  try {
    s=mode==='preview'?exampleSnapshot():local?JSON.parse(process.env.OPPORTUNITY_SAMPLE||'null'):snapshot;
    set=readSnapshot(s,mode,mode==='preview'?Date.parse('2030-01-02T12:00:00Z'):Date.now());
  }catch{return response(503,'Review pending');}
  const zh=parts[0]==='zh';
  if(parts.length>(zh?2:1)) return response(404,'Not found');
  const key=parts[zh?1:0]||'';
  if(set.gone.has(key))return response(410,'This lot is no longer available.');
  if(!demo && !available(s,process.env.OPPORTUNITY_REVIEWED_AT||'',process.env.OPPORTUNITY_APPROVED||'',Date.now())){
    return response(503,'Pending source recheck','text/plain',false,{'Retry-After':'3600'});
  }
  const q=url.searchParams;
  const rows=set.active.filter(r=>(!q.get('country')||r.country===q.get('country'))&&
    (!q.get('category')||r.category===q.get('category')));
  if(!zh){
    if(key==='openapi.json')return response(200,JSON.stringify(api),'application/json');
    if(key==='feed.json'){
      const items=rows.filter(r=>!q.get('id')||q.get('id')===r.id).map(r=>({...r,
        status:demo?'example':'open',sourceUrl:demo?null:r.sourceUrl,canonical:demo?null:siteUrl+root+'/'+r.id}));
      return response(200,JSON.stringify({example:demo,items,...(demo?{}:{attribution:'Contains public sector information licensed under the Open Government Licence v3.0.',license:'https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/'})}),'application/json');
    }
    const match=key.match(/^sitemap(?:-([1-9]\d{0,5}))?\.xml$/);
    if(match){
      const part=match[1]?Number(match[1]):undefined;
      if(part && (demo||part>Math.ceil(set.active.length/500)))return response(404,'Not found');
      return response(200,mapXml(demo?[]:set.active,part),'application/xml',!demo);
    }
  }
  if(key){
    const target=Object.hasOwn(s.aliases,key)?s.aliases[key]:undefined;
    if(target && set.active.some(r=>r.id===target))return response(301,'Moved','text/plain',false,{Location:root+(zh?'/zh':'')+'/'+target});
    if(!set.ids.has(key))return response(404,'Not found');
    if(!set.active.some(r=>r.id===key))return response(503,'Pending source recheck');
  }
  const display=key?set.active.filter(r=>r.id===key):rows;
  const index=!demo && display.length>0 && !url.search;
  return response(200,page(set.active,display,key,zh,mode,q,index),'text/html',index);
}
