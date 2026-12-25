import {discover91Movies,NINETYONE_MOVIES} from './src/movie-discovery.mjs';
import {discoverOfficial} from './src/official-sources.mjs';
import {mkdir,readFile,writeFile,rename} from 'node:fs/promises';
import {refresh,status} from './src/core.mjs';
const dir=new URL('./data/',import.meta.url);await mkdir(dir,{recursive:true});
const file=new URL('catalog.json',dir);let previous={};try{previous=JSON.parse(await readFile(file,'utf8'));}catch{}
const begin=Date.now();
const cards=discover91Movies(previous);
const official=await discoverOfficial(previous).catch(error=>{
  console.warn('Platform discovery failed: '+error.message);
  return {rows:[],snapshots:Object.fromEntries(Object.entries(previous.sourceSnapshots||{}).filter(([k])=>k.endsWith('-official'))),statuses:[],cache:previous.officialDetailCache};
});
// These movie cards supply language evidence only, never new dubbed releases.
const languageCards=await cards;
const result=await refresh(previous,{official,languageCards,onProgress:message=>console.log(message)});
if(languageCards.snapshot)result.sourceSnapshots[NINETYONE_MOVIES.key]=languageCards.snapshot;
result.sourceStatus.push({...languageCards.status,role:'original-language evidence only',movieCount:0});
result.officialDetailCache=official.cache;
await writeFile(new URL('catalog.json.tmp',dir),JSON.stringify(result));await rename(new URL('catalog.json.tmp',dir),file);
const report={...status(result),durationSeconds:(Date.now()-begin)/1000,examples:result.movies.slice(0,12).map(x=>({id:x.id,name:x.name,year:x.releaseInfo,ottReleaseDate:x.ottReleaseDate,platforms:x.platforms,originalLanguage:x.genres,originalLanguageEvidence:x.originalLanguageEvidence}))};
await writeFile(new URL('./validation-live.json',import.meta.url),JSON.stringify(report,null,2));
console.log(JSON.stringify(report,null,2));
if(!result.movies.length)process.exitCode=1;
