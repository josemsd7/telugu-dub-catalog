import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {indiaDate} from './release-time.mjs';
import {normalize} from './identity.mjs';

const DAY=86400000;
export const weekly=[
  {key:'otthits',name:'OTT Hits',url:'https://otthits.com/',type:'both'},
  {key:'cinebuds',name:'Cinebuds',url:'https://cinebuds.com/telugu-movies-digital-release-dates/',type:'movie'},
  {key:'tollywooddesk',name:'Tollywood Desk',url:'https://tollywooddesk.com/ott/telugu-dubbed/',type:'movie'},
  {key:'svteluguott',name:'SV Telugu OTT',url:'https://svteluguott.in/browse/latest-ott',type:'movie'},
  {key:'svteluguott-series',name:'SV Telugu OTT series',url:'https://svteluguott.in/web-series',type:'series'}
];
export function parseWeekly(html,source,now){
  if(typeof html!=='string'||html.length>6000000)throw Error('Unexpected release page size');
  const result=spawnSync('python3',[fileURLToPath(new URL('./weekly_parser.py',import.meta.url)),source.key,source.url,indiaDate(now)],
    {input:html,encoding:'utf8',maxBuffer:1024*1024,timeout:8000});
  if(result.error||result.status!==0)throw Error('Release page parsing failed');
  const data=JSON.parse(result.stdout);
  if(!Array.isArray(data.rows)||data.rows.length>500)throw Error('Unexpected release page layout');
  return data;
}
const eventKey=r=>[normalize(r.title),r.genreText,...r.platforms,r.ottReleaseDate].join('|');
const agrees=(r,s)=>normalize(r.title)===normalize(s.title)&&s.ottReleaseDate===r.ottReleaseDate
  &&s.platforms?.some(p=>r.platforms.includes(p))&&!s.tentative&&/telugu/i.test(s.languageText)&&!/subtitles/i.test(s.languageText);

// A new adapter must first reproduce another publisher's dated Telugu listing.
// A second mention alone is never proof of an older film's Telugu premiere.
export async function addWeekly(base,previous,{now=Date.now(),fetcher=fetch,type,onProgress,sources=weekly}){
  const checkedAt=new Date(now).toISOString(),start=indiaDate(now-365*DAY);
  const known=base.rows.slice();
  for(const source of sources.filter(x=>x.type==='both'||x.type===type)){
    const {key,name,url}=source;
    const old=previous.sourceSnapshots?.[key];
    const prior=previous.sourceStatus?.find(x=>x.key===key);
    const saved=(old?.rows||[]).filter(r=>r.ottReleaseDate>=start&&r.ottReleaseDate<=indiaDate(now));
    async function page(target){
      const res=await fetcher(target,{headers:{Accept:'text/html','User-Agent':'TeluguCatalog/1.0 (public release metadata)'},signal:AbortSignal.timeout(18000)});
      if(!res.ok)throw Error('HTTP '+res.status);
      if(res.url&&new URL(res.url).origin!==new URL(url).origin)throw Error('Unexpected redirect');
      return parseWeekly(await res.text(),source,now);
    }
    let snapshot,problem,attemptedAt=checkedAt,pagesFetched=0;
    try{
      if(prior&&/^HTTP (403|429)/.test(prior.error)&&now-Date.parse(prior.attemptedAt)<DAY){
        attemptedAt=prior.attemptedAt;throw Error(prior.error);
      }
      const first=await page(url);pagesFetched++;
      const rows=first.rows.slice();
      const archives=[...(old?.archives||[])].filter(path=>first.weeks.includes(path));
      for(const path of first.weeks){
        if(archives.includes(path)||!/^week\/\d{4}-\d{2}-\d{2}\/$/.test(path))continue;
        try{
          const extra=await page(new URL(path,url).href);pagesFetched++;
          if(extra.rows.length){rows.push(...extra.rows);archives.push(path);}
        }catch(e){if(/HTTP (403|429)/.test(e.message))break;}
      }
      if(!rows.length)throw Error('No eligible dated Telugu listings');
      if(!saved.length&&!rows.some(r=>known.some(s=>agrees(r,s))))throw Error('No matching dated publisher release yet');
      // Keep published releases when a weekly list rotates. Prefer a current
      // card over an older copy of the same title, service and date.
      const combined=new Map();
      for(const r of [...saved,...rows]){
        if((r.genreText==='Series')!==(type==='series'))continue;
        if(!r.castText&&normalize(r.title).length<=3&&!known.some(s=>agrees(r,s)))continue;
        combined.set(eventKey(r),r);
      }
      if(!combined.size)throw Error('No eligible '+type+' listings');
      snapshot={checkedAt,archives,rows:[...combined.values()].map((r,i)=>({...r,sourceKey:key,sourceName:name,sourceRank:i}))};
    }catch(error){
      problem=String(error.message||error).slice(0,150);
      if(saved.length)snapshot={...old,rows:saved};
    }
    const state=problem?(snapshot?'cached':'unavailable'):'ok';
    if(snapshot){base.snapshots[key]=snapshot;base.rows.push(...snapshot.rows);}
    base.statuses.push({key,name,url,checkedAt:snapshot?.checkedAt||null,attemptedAt,state,pagesFetched,rowCount:snapshot?.rows.length||0,error:problem});
    onProgress?.(name+' '+type+' '+state+' '+(snapshot?.rows.length||0)+(problem?' ('+problem+')':''));
  }
  base.sourceRowCount=base.rows.length;
  return base;
}
