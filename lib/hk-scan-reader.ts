// Server-side, preview-only. Never derive an upstream URL or credentials from a page request.
import {randomBytes} from 'node:crypto';

const path='/internal/hk-gld/v1/receipt';
function expect(valid:unknown):asserts valid {if(!valid)throw Error('Scan unavailable');}

export function scanReader(env:NodeJS.ProcessEnv,request:typeof fetch=fetch) {
  const url=env.OPPORTUNITY_HK_RECEIPT_URL, token=env.OPPORTUNITY_HK_RECEIPT_TOKEN;
  const fixture=env.OPPORTUNITY_HK_SCAN, offline=env.OPPORTUNITY_HK_OFFLINE;
  const local=!env.VERCEL && env.VERCEL_ENV!=='production';
  // Isolated CLI checks only. No missing or partial live config can choose a fixture.
  if(local && offline==='1' && url===undefined && token===undefined){
    expect(fixture!==undefined || env.OPPORTUNITY_HK_SCAN_REQUIRED===undefined);
    return async()=>fixture;
  }
  expect(env.VERCEL_ENV==='preview' && offline===undefined && fixture===undefined);
  expect(url && token && /^[a-f0-9]{64}$/.test(token));
  const origin=new URL(url);
  const loopback=local && origin.protocol==='http:' && origin.hostname==='127.0.0.1'
    && Number(origin.port)>=1024;
  const remote=origin.protocol==='https:' && !origin.port &&
    /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.seekapi\.ai$/.test(origin.hostname);
  expect((remote||loopback) && url===origin.origin+path);

  return async()=>{
    const nonce=randomBytes(16).toString('hex');
    const res=await request(url,{method:'GET',cache:'no-store',redirect:'error',credentials:'omit',
      signal:AbortSignal.timeout(4000),headers:{'Accept':'application/json','Accept-Encoding':'identity',
        'Authorization':'Bearer '+token,'X-SeekAPI-Nonce':nonce}});
    const reader=res.body?.getReader();
    try{
      const size=Number(res.headers.get('content-length'));
      expect(res.status===200 && res.url===url && !res.redirected &&
        res.headers.get('x-seekapi-nonce')===nonce && res.headers.get('cache-control')==='no-store' &&
        res.headers.get('content-type')==='application/json' && !res.headers.has('content-encoding') &&
        Number.isInteger(size) && size>0 && size<512 && reader);
      const bytes=new Uint8Array(size);
      let offset=0;
      for(;;){
        const part=await reader.read();
        if(part.done)break;
        expect(offset+part.value.byteLength<=size);
        bytes.set(part.value,offset);
        offset+=part.value.byteLength;
      }
      expect(offset===size);
      return new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);
    }finally{await reader?.cancel();}
  };
}
