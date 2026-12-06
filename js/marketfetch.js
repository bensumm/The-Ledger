/* marketfetch.js — the shared browser fetch layer (A2).
   ONE timeout-guarded jget() plus a SINGLE cached single-item series/quote store (timeseries,
   24h, guide series). Mirrors the pipeline's marketfetch.mjs convention. Kept separate from
   market.js so quote.js can reuse the same jget/fetchTs without importing market.js — that
   import-cycle avoidance is exactly why the ~6 hand-rolled AbortController timeout bodies and
   the two fetchTs/fetchTimeseries copies existed; this module removes the duplication.
   The cache is a module-local Map — never reassigned, so the STATE-object rule (see the header
   comment in js/state.js) doesn't apply; a plain module const is correct here. */
import { API, APP_VERSION } from './state.js';

// User-Agent is a forbidden header in browsers (silently dropped); set for parity with the
// node scripts so both fetch layers read the same. 15s abort ceiling on every request.
const UA='TheCoffer/'+APP_VERSION+' (bensumm; github.com/bensumm/The-Ledger)';
export async function jget(url){
  const ctrl=new AbortController(), to=setTimeout(()=>ctrl.abort(),15000);
  try{ const r=await fetch(url,{signal:ctrl.signal, headers:{'User-Agent':UA}}); if(!r.ok) throw new Error('http '+r.status); return roundAverages(await r.json()); }
  finally{ clearTimeout(to); }
}
function roundAverages(j){
  const d=j&&j.data, rows=Array.isArray(d)?d:(d&&typeof d==='object'?Object.values(d):[]);
  for(const p of rows){ if(!p||typeof p!=='object') continue; if(typeof p.avgHighPrice==='number') p.avgHighPrice=Math.round(p.avgHighPrice); if(typeof p.avgLowPrice==='number') p.avgLowPrice=Math.round(p.avgLowPrice); }
  return j;
}

const tsCache=new Map();   // one shared cache: id:step timeseries, v24:id 24h, g<id> guide series
export function clearTsCache(){ tsCache.clear(); }   // backup-import reset (was: delete every key)
// cache-through helper: stores the RESOLVED value (not the promise), matching the old
// "cache only after success" semantics — a failed fetch is not memoized.
export async function cached(key, fn){ if(tsCache.has(key)) return tsCache.get(key); const v=await fn(); tsCache.set(key,v); return v; }

const TS_LOOKBACK={'5m':'24h','1h':'7d','6h':'30d'}, TS_STEP_S={'5m':300,'1h':3600,'6h':21600};
export const fetchTs=(id,step)=>cached(id+':'+step, async()=>{
  const j=await jget(API+'/timeseries?id='+id+'&lookback='+TS_LOOKBACK[step]);
  if(j.timestep!==TS_STEP_S[step]) throw new Error('wiki v2 timestep changed: '+step+' served '+j.timestep+'s');
  return j.data||[];
});
const vol24Day=(nowMs=Date.now())=>(Math.floor(nowMs/86400e3)-1)*86400;
export async function jget24h(){
  const j=await jget(API+'/24h?timestamp='+vol24Day());
  return (j&&j.data&&Object.keys(j.data).length)?j:jget(API+'/24h?timestamp='+(vol24Day()-86400));
}
export async function fetch24h(id){
  const key='v24:'+id; if(tsCache.has(key)) return tsCache.get(key);
  const j=await jget24h(); const v=(j.data&&(j.data[id]||j.data[String(id)]))||null; if(v) tsCache.set(key,v); return v;   // only memoize a real value
}
