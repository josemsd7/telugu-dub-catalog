import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {parallelMap,normalize} from './identity.mjs';
import {PLATFORM_SOURCES,discoverPlatforms} from './platform-sources.mjs';
// Public platform data can corroborate an existing publisher row. Undated
// pages never introduce listings or change a reported premiere.
export function attachOfficial(source,official,start){
 if(!official)return source;
 const byTitle=new Map();
 for(const fact of official.rows){
  const key=normalize(fact.title);
  if(!key||fact.tentative)continue;
  const group=byTitle.get(key)||[];group.push(fact);byTitle.set(key,group);
 }
 const rows=source.rows.map(row=>{
  if(!row.ottReleaseDate)return row;
  const matches=(byTitle.get(normalize(row.title))||[]).filter(f=>
    f.platforms?.some(p=>row.platforms?.includes(p))&&
    (f.ottReleaseDate?f.ottReleaseDate===row.ottReleaseDate:
      [f.movieYearHint,f.metadataYearHint,f.filmReleaseYear].includes(row.movieYearHint||row.ottReleaseDate.slice(0,4)))&&
    (!f.movieYearHint||!row.movieYearHint||f.movieYearHint===row.movieYearHint)&&
    !(/series|season|show/i.test(row.genreText)&&f.genreText==='Movie')&&
    !(/movie|film/i.test(row.genreText)&&f.genreText==='Series'));
  if(matches.length!==1)return row;
  const fact=matches[0];
  return {...row,castText:row.castText||fact.castText||'',officialUrl:fact.sourceUrl,
    officialOriginals:fact.providerOriginalLanguageIds||[],officialCast:fact.castText};
 });
 const dated=official.rows.filter(f=>f.ottReleaseDate&&f.ottReleaseDate>=start&&f.audioEvidence&&f.castText
   &&['zee5-official','aha-official','sun-official','etv-official'].includes(f.sourceKey));
 return {...source,rows:[...rows,...dated],statuses:[...(source.statuses||[]),...official.statuses],
   snapshots:{...source.snapshots,...official.snapshots}};
}
const LEGACY_SOURCES=[{key:'zee5-official',name:'ZEE5 official',url:'https://www.zee5.com/web-series/lang/telugu',pages:['https://www.zee5.com/web-series/lang/telugu','https://www.zee5.com/movies/lang/telugu','https://www.zee5.com/global/collections/trending-originals-on-zee5-in-telugu/0-8-7641']},{key:'aha-official',name:'Aha official',url:'https://www.aha.video/',pages:['https://www.aha.video/','https://www.aha.video/movies','https://www.aha.video/shows']}];
export const OFFICIAL_SOURCES=[...LEGACY_SOURCES,...PLATFORM_SOURCES];
export function parseOfficial(html,kind,url){
  const r=spawnSync('python3',[fileURLToPath(new URL('./official_parser.py',import.meta.url)),kind,url],{input:html,encoding:'utf8',maxBuffer:8*1024*1024});
  if(r.error||r.status!==0)throw Error(String(r.stderr||r.error?.message||'Official metadata parser failed').slice(0,200));return JSON.parse(r.stdout);
}
export async function discoverOfficial(previous={},options={}){
 const now=options.now||Date.now(),checkedAt=new Date(now).toISOString(),fetcher=options.fetcher||fetch,snapshots={},statuses=[],cache={...(previous.officialDetailCache||{})};let fresh=0;
 const platformPromise=discoverPlatforms(previous,options);
 async function page(url){const r=await fetcher(url,{headers:{Accept:'text/html','User-Agent':'TeluguDubCatalog/1.1 (public factual catalog metadata)'},signal:AbortSignal.timeout(20000)});if(!r.ok)throw Error('HTTP '+r.status);return r.text();}
 for(const s of LEGACY_SOURCES){
  const errors=[],old=previous.sourceSnapshots?.[s.key];let rows=[],pagesFetched=0;
  for(const url of s.pages){try{const html=await page(url);pagesFetched++;if(s.key==='zee5-official')rows.push(...parseOfficial(html,'zee5',url).rows);else rows.push(...parseOfficial(html,'aha-list',url).cards);}catch(e){errors.push(url+': '+e.message);}}
  if(s.key==='aha-official'){
   const cards=[...new Map(rows.map(x=>[x.sourceUrl,x])).values()];rows=[];
   if(cards.length>60)errors.push('Public detail fetch capped at 60 titles');
   rows=(await parallelMap(cards.slice(0,60),2,async card=>{try{let d=cache[card.sourceUrl];if(!d||now-Date.parse(d.checkedAt)>6*3600000){d={...parseOfficial(await page(card.sourceUrl),'aha-detail',card.sourceUrl),checkedAt};cache[card.sourceUrl]=d;}return {...d,title:card.title};}catch(e){errors.push(card.title+': '+e.message);return null;}})).filter(Boolean);
  }
  const hasFreshRows=rows.length>0;
  if(hasFreshRows){fresh++;rows=[...new Map([...(old?.rows||[]),...rows].map(x=>[x.sourceUrl,x])).values()];snapshots[s.key]={checkedAt,rows};}
  else if(old?.rows?.length){rows=old.rows;snapshots[s.key]=old;}
  statuses.push({key:s.key,name:s.name,url:s.url,state:hasFreshRows?(errors.length?'partial':'ok'):rows.length?'cached':'unavailable',checkedAt:hasFreshRows?checkedAt:old?.checkedAt||null,attemptedAt:checkedAt,rowCount:rows.length,pagesFetched,errors,coverage:'Only metadata visible in public server-rendered pages; full platform libraries are not guaranteed.'});
  options.onProgress?.(`${s.name}: ${rows.length} public title records; ${errors.length} source limits/errors`);
 }
 const platforms=await platformPromise;
 return {rows:[...Object.values(snapshots).flatMap(x=>x.rows),...platforms.rows],snapshots:{...snapshots,...platforms.snapshots},statuses:[...statuses,...platforms.statuses],cache:{...platforms.cache,...Object.fromEntries(Object.entries(cache).filter(([url])=>!platforms.cache[url]?.platformSchema))},freshSourceCount:fresh+platforms.freshSourceCount};
}
