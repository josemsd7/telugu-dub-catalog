import {attachOfficial,OFFICIAL_SOURCES} from './official-sources.mjs';
import {languageDecisions} from './original-language.mjs';
import {releaseCheck,correctYear,conflictingEdition} from './release-checks.mjs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {VERSION,LANGUAGES,normalize,parallelMap,wikiQuery,wikiRecords,releaseDate,newestFirst} from './identity.mjs';
import {discoverSources,SOURCE_URL,SOURCE_NAME,SOURCES} from './discovery.mjs';
import {confirmedRelease,confirmedIdentity,confirmedMovieMetadata} from './confirmed-films.mjs';
import {enrichProviderRows} from './provider-facts.mjs';
import {indiaDate,RELEASE_TIME_ZONE} from './release-time.mjs';

export {SOURCE_URL};
const SIX_HOURS=6*3600000,WEEK=7*86400000,SEARCH_LIMIT=8;
const LANGUAGE_IDS={tamil:'Q5885',hindi:'Q1568',malayalam:'Q36236',kannada:'Q33673',marathi:'Q1571',bengali:'Q9610',punjabi:'Q5146',odia:'Q33810',english:'Q1860'};
const UA='TeluguDubCatalog/0.4 (personal catalog factual metadata; https://github.com/josemsd7/telugu-dub-catalog)';
const year=value=>String(value||'').match(/\d{4}/)?.[0]||null;
const stamp=(value,now,ttl)=>value?.checkedAt&&now-Date.parse(value.checkedAt)<ttl;
const safePoster=value=>{try{const u=new URL(value);return u.protocol==='https:'?u.href:undefined;}catch{return undefined;}};

export function parseSource(html,kind='ottreleasemovies',referenceDate=indiaDate()) {
  const result=spawnSync('python3',[fileURLToPath(new URL('./source_parser.py',import.meta.url)),kind,referenceDate],{input:html,encoding:'utf8',maxBuffer:4*1024*1024});
  if(result.error||result.status!==0)throw new Error(`Release parser failed: ${String(result.error?.message||result.stderr).slice(0,180)}`);
  const data=JSON.parse(result.stdout);
  if(!Array.isArray(data.rows)||!data.rows.length)throw new Error('Release source returned no rows');
  return data;
}

export function cleanTitle(title) {
  return String(title||'').replace(/\b(?:web\s*series|movie|film)\b/gi,' ').replace(/\([^)]*\b(?:telugu|tamil|hindi|kannada|malayalam|202\d)\b[^)]*\)/gi,' ').replace(/\b(?:season\s*\d+|\d+\s*-?\s*episodes?)\b/gi,' ').replace(/\bIII\b/g,'3').replace(/\bII\b/g,'2').replace(/\s+/g,' ').trim();
}
const titleKey=value=>normalize(cleanTitle(value).replace(/&/g,' and ').replace(/\band\b/gi,' '));
const phonetic=value=>titleKey(value).replace(/h/g,'').replace(/[gk]/g,'k').replace(/[td]/g,'t').replace(/[bp]/g,'p').replace(/[vw]/g,'v').replace(/(.)\1+/g,'$1');
const titleVariants=value=>{
  const full=cleanTitle(value),main=full.replace(/\([^)]*\)/g,' ').replace(/\s+/g,' ').trim();
  const aliases=[...full.matchAll(/\(([^)]+)\)/g)].map(x=>x[1]).filter(x=>!/^re\s*-?\s*release$/i.test(x)&&/[A-Za-z]{3}/.test(x));
  return [...new Set([main,...aliases,full].filter(Boolean))];
};
// Expand only an explicitly written initialism, not an arbitrary title prefix.
const initialism=value=>{
  const title=cleanTitle(value);
  const match=title.match(/^([A-Za-z](?:\s*\.\s*[A-Za-z]){1,5}\.?)\s*(?:[-:–—]\s*|\s+)(?=\p{L})/u)
    ||title.match(/^([A-Z]{2,6})\s*[-:–—]\s*(?=\p{L})/u);
  return match?titleKey(match[1]):null;
};
const identityTitle=row=>row.identityTitle||row.title;
const shortName=value=>titleKey(value).length<=3||/^[A-Z]{2,6}$/.test(cleanTitle(value));
export function titleScore(source,title) {
  if(conflictingEdition(cleanTitle(source),cleanTitle(title)))return 0;
  if(titleVariants(source).some(x=>titleKey(x)===titleKey(title)))return 100;
  if(titleVariants(source).some(x=>phonetic(x)===phonetic(title)))return 90;
  const prefix=source.split(':')[0];
  if(source.includes(':')&&!title.includes(':')&&titleKey(prefix).length>=6&&titleKey(prefix)===titleKey(title))return 80;
  return 0;
}

export function sourceReason(row,today) {
  if(!row.ottReleaseDate)return 'missing_ott_date';
  if(row.tentative)return 'tentative_or_subtitles_only';
  if(row.ottReleaseDate>today)return 'upcoming';
  if(/\b(series|season|episodes?|reality|sitcom|show)\b/i.test(row.title+' '+row.genreText))return 'not_a_movie';
  if(!/telugu/i.test(row.languageText))return 'telugu_audio_not_listed';
  if(/subtitles?/i.test(row.languageText))return 'subtitles_not_audio';
  if(/direct\s*telugu|telugu\s*original/i.test(row.languageText))return 'original_telugu';
  if(/\b(korean?|koria|chinese|mandarin|japanese|spanish|french|turkish|arabic)\b/i.test(row.languageText))return 'non_indian_language';
  return null;
}

export function languageHint(row) {
  const match=row.languageText.match(/\b(Tamil|Hindi|Malayalam|Kannada|Marathi|Bengali|Punjabi|Odia|English)\s*(?:to|→|->)\s*Telugu\b/i);
  return match?LANGUAGE_IDS[match[1].toLowerCase()]:null;
}

export function parseMovieFacts(html,tmdbId) {
  if(!/^\d+$/.test(String(tmdbId)))throw new Error('Invalid TMDB movie ID');
  const result=spawnSync('python3',[fileURLToPath(new URL('./tmdb_parser.py',import.meta.url))],{input:html,encoding:'utf8',maxBuffer:1024*1024});
  if(result.error||result.status!==0)throw new Error('Public movie page lacks unambiguous original-language facts');
  const facts=JSON.parse(result.stdout);
  const expected=`https://www.themoviedb.org/movie/${tmdbId}`;
  const canonical=new URL(facts.canonical),pageId=canonical.pathname.match(/^\/movie\/(\d+)(?:-[^/]+)?\/?$/)?.[1];
  if(canonical.origin!=='https://www.themoviedb.org'||canonical.search||canonical.hash||pageId!==String(tmdbId))throw new Error('Original-language movie ID mismatch');
  const ids={...LANGUAGE_IDS,telugu:'Q8097'};
  const languageId=ids[facts.originalLanguage.toLowerCase()];
  if(!languageId)throw new Error('Unrecognized original language');
  const structured=facts.structured;
  const countries=(structured?.countries||[]).map(x=>String(x).trim().toLowerCase());
  let poster;
  try{const image=new URL(structured?.image);if(image.origin==='https://image.tmdb.org'&&/^\/t\/p\/(?:original|w\d+)\/[^/]+$/.test(image.pathname)){image.pathname=image.pathname.replace(/^\/t\/p\/[^/]+\//,'/t/p/w342/');poster=image.href;}}catch{}
  return {title:facts.title,languageIds:[languageId],sourceUrl:expected,countries,poster,schemaVersion:2};
}

function matchingPageTitle(a,b) {
  if(titleScore(a,b)>0)return true;
  // Allow one transliteration vowel in a long title already bound to the same
  // numeric movie ID, for example "Rathiri" versus "Rathri".
  const values=[titleKey(a),titleKey(b)].sort((x,y)=>y.length-x.length),[longer,shorter]=values;
  if(shorter.length<8||longer.length!==shorter.length+1)return false;
  return [...longer].some((letter,i)=>/[aeiou]/.test(letter)&&longer.slice(0,i)+longer.slice(i+1)===shorter);
}

export function assessFilm(row,match,identity,facts) {
  const meta=match.meta;
  const confirmed=confirmedIdentity(row,meta);
  const providerVerified=meta.type==='movie'&&row.castEvidenceUrl&&row.castEvidenceUrl===row.providerLanguageSourceUrl
    &&row.castEvidenceUrl===row.providerUrl&&row.providerAudioLanguages?.some(x=>x.toLowerCase()==='telugu')
    &&(row.providerCast||[]).filter(name=>[...(meta.cast||[]),...(meta.directors||[])].some(x=>normalize(x)===normalize(name))).length>=2;
  const providerLanguages=providerVerified?(row.providerOriginalLanguages||[]).map(x=>({...LANGUAGE_IDS,telugu:'Q8097'})[x.toLowerCase()]).filter(Boolean):[];
  // An expanded title borrowed from a different publisher still needs two
  // independent matching cast/director facts on the chosen movie ID.
  if(row.providerAliasFromPeer&&!providerVerified)return {reason:'provider_alias_identity_unconfirmed'};
  // A very short, uncorroborated listing can return an ancient namesake as
  // its only search result. Check identity separately from the release evidence.
  if(shortName(row.title)&&meta.year&&Number(row.ottReleaseDate.slice(0,4))-Number(meta.year)>=5
    &&row.movieYearHint!==meta.year&&match.castMatches===0&&!confirmed)return {reason:'short_title_old_identity_unconfirmed'};
  const officialLanguages=row.officialOriginals||row.providerOriginalLanguageIds||[];
  if(officialLanguages.includes('Q8097'))return {reason:'original_telugu'};
  if(providerLanguages.includes('Q8097'))return {reason:'original_telugu'};
  const providerCountries=providerVerified?(row.providerCountries||[]):[];
  if(identity?.items.length>1)return {reason:'ambiguous_identity'};
  if(facts&&!matchingPageTitle(meta.name,facts.title))return {reason:'original_language_identity_conflict'};
  if(identity?.languages.includes('Q8097')||facts?.languageIds.includes('Q8097'))return {reason:'original_telugu'};
  const countries=meta.countries||[];
  if(countries.length&&!countries.includes('india'))return {reason:'non_indian_film'};
  if(identity?.countries.length&&!identity.countries.includes('Q668'))return {reason:'country_conflict'};
  if(facts?.countries?.length&&!facts.countries.includes('india'))return {reason:'country_conflict'};
  if(!countries.includes('india')&&!identity?.countries.includes('Q668')&&!facts?.countries?.includes('india')&&!confirmed?.countries?.includes('india')&&!providerCountries.includes('india'))return {reason:'indian_origin_unconfirmed'};
  if(identity?.tmdbIds.length&&meta.tmdbId&&!identity.tmdbIds.includes(meta.tmdbId))return {reason:'identity_conflict'};
  if((meta.cast?.length||meta.directors?.length)&&row.castText&&match.castMatches===0)return {reason:'cast_mismatch'};
  if(match.titleScore===0)return {reason:'title_mismatch'};
  const confirmedLanguages=confirmed?.originalLanguages||[];
  const hint=languageHint(row),wikiLanguages=identity?.languages||[],pageLanguages=facts?.languageIds||[];
  if(wikiLanguages.length&&pageLanguages.some(id=>!wikiLanguages.includes(id)))return {reason:'original_language_conflict'};
  if(confirmedLanguages.length&&[...wikiLanguages,...pageLanguages].some(id=>!confirmedLanguages.includes(id)))return {reason:'original_language_conflict'};
  if(providerLanguages.length&&[...wikiLanguages,...pageLanguages,...confirmedLanguages].some(id=>!providerLanguages.includes(id)))return {reason:'original_language_conflict'};
  if(providerCountries.length&&!providerCountries.includes('india'))return {reason:'country_conflict'};
  const languages=wikiLanguages.length?wikiLanguages:pageLanguages.length?pageLanguages:confirmedLanguages.length?confirmedLanguages:providerLanguages;
  if(hint&&languages.length&&!languages.includes(hint))return {reason:'original_language_conflict'};
  const originalLanguages=languages.length?languages:hint?[hint]:[];
  if(officialLanguages.length&&originalLanguages.some(id=>!officialLanguages.includes(id)))return {reason:'original_language_conflict'};
  if(!originalLanguages.length)return {reason:'original_language_unconfirmed'};
  if(meta.type==='movie'){
    const {reason}=releaseCheck(row,meta);
    if(reason)return {reason};
  }
  return {reason:null,originalLanguages,originalEvidence:wikiLanguages.length?'Wikidata original-language metadata':pageLanguages.length?'TMDB public original-language field':confirmedLanguages.length?confirmed.sourceName:providerLanguages.length?'Netflix public original-audio label':'Publisher explicit dubbing-direction label',originalSourceUrl:!wikiLanguages.length?(pageLanguages.length?facts.sourceUrl:confirmed?.sourceUrl||(providerLanguages.length?row.providerLanguageSourceUrl:undefined)):undefined,countryEvidence:meta.confirmedFallback&&confirmed?confirmed.sourceName:countries.includes('india')?'Cinemeta country metadata':identity?.countries.includes('Q668')?'Wikidata country metadata':facts?.countries?.includes('india')?'TMDB public countryOfOrigin field':confirmed?.countries?.includes('india')?confirmed.sourceName:'Netflix public countryOfOrigin field',countrySourceUrl:meta.confirmedFallback&&confirmed?confirmed.sourceUrl:!countries.includes('india')&&!identity?.countries.includes('Q668')?(facts?.sourceUrl||confirmed?.sourceUrl||row.providerLanguageSourceUrl):undefined};
}

async function response(url,fetcher) {
  const result=await fetcher(url,{headers:{Accept:'application/json,text/html;q=0.9','User-Agent':UA},signal:AbortSignal.timeout(18000)});
  if(!result.ok)throw new Error(`Metadata HTTP ${result.status}`);
  return result;
}

function metadata(m,checkedAt) {
  return {id:m.id,name:String(m.name||'').slice(0,300),type:m.type||'movie',countries:String(m.country||'').split(',').map(x=>x.trim().toLowerCase()).filter(Boolean),year:year(m.releaseInfo||m.year||m.released),released:releaseDate(m.released),poster:safePoster(m.poster),tmdbId:m.moviedb_id?String(m.moviedb_id):null,cast:(m.cast||[]).map(String).slice(0,30),directors:(Array.isArray(m.director)?m.director:[m.director]).filter(Boolean).map(String),checkedAt,schemaVersion:3};
}

export async function refreshFromOtt(previous={},options={}) {
  const fetcher=options.fetcher||fetch,now=options.now||Date.now(),checkedAt=new Date(now).toISOString(),today=indiaDate(now);
  const base=options.source||await discoverSources(previous,{fetcher,now,parsePage:parseSource,onProgress:options.onProgress});
  const source=attachOfficial(base,options.official,indiaDate(now-365*86400000));
  if(!Array.isArray(source.rows)||!source.rows.length)throw new Error('Release source empty; preserving last successful catalog');
  const counts={},audit=[],warnings=[];
  const record=(row,reason)=>{counts[reason]=(counts[reason]||0)+1;audit.push({title:row.title,ottReleaseDate:row.ottReleaseDate,platforms:row.platforms,sourceName:row.sourceName||'OTTReleaseMovies',sourceUrl:row.sourceUrl,reason});};
  let eligible=[];
  for(const row of source.rows){const reason=sourceReason(row,today);if(reason)record(row,reason);else eligible.push(row);}
  eligible.sort((a,b)=>b.ottReleaseDate.localeCompare(a.ottReleaseDate)||a.sourceRank-b.sourceRank);
  options.onProgress?.(`Source: ${source.rows.length} release rows; ${eligible.length} candidates after source filters`);
  const searchCache={...(previous.sourceSearchCache||{})},metaCache={...(previous.sourceMetadataCache||{})},identities={...(previous.identities||{})},originalCache={...(previous.sourceOriginalLanguageCache||{})};
  const providerEvidence=await enrichProviderRows(eligible,previous.sourceProviderFactsCache,{fetcher,now,titleScore});
  eligible=providerEvidence.rows;warnings.push(...providerEvidence.warnings);
  const linked=eligible.filter(r=>r.providerUrl&&r.providerCast?.length>=2&&r.castEvidenceUrl===r.providerUrl);
  eligible=eligible.map(row=>{
    if(row.providerUrl)return row;
    const sameEvent=linked.filter(p=>p.ottReleaseDate===row.ottReleaseDate
      &&p.platforms?.some(v=>row.platforms?.includes(v))
      &&(!p.movieYearHint||!row.movieYearHint||p.movieYearHint===row.movieYearHint));
    const key=titleKey(row.title);
    const exact= sameEvent.filter(p=>titleKey(p.title)===key);
    const aliases=sameEvent.filter(p=>initialism(p.title)===key
      &&initialism(providerEvidence.cache[p.providerUrl]?.title)===key
      &&p.providerAudioLanguages?.some(v=>v.toLowerCase()==='telugu'));
    const peers=[...exact,...aliases];
    // No propagation across ambiguous provider pages or contradictory cast.
    if(new Set(peers.map(p=>p.providerUrl)).size!==1)return row;
    const p=peers[0],isAlias=titleKey(p.title)!==key;
    if(row.castText&&(!isAlias||!p.providerCast.some(name=>normalize(name).length>=4&&normalize(row.castText).includes(normalize(name)))))return row;
    return {...row,castText:[row.castText,p.providerCast.join(', ')].filter(Boolean).join(', '),
      ...(isAlias?{identityTitle:p.title,providerAliasFromPeer:true}:{}),
      providerUrl:p.providerUrl,castEvidenceUrl:p.castEvidenceUrl,
      providerEvidenceFromPeer:true,providerCast:p.providerCast,providerCountries:p.providerCountries,providerOriginalLanguages:p.providerOriginalLanguages,
      providerAudioLanguages:p.providerAudioLanguages,providerLanguageSourceUrl:p.providerLanguageSourceUrl};
  });
  const failedMetadata=new Map(),failedSearches=new Map();
  if(!options.retryFailedLookups&&stamp(previous,now,3600000))for(const warning of previous.refreshWarnings||[]){
    const clean=warning.replace(/Cached lookup failure: /g,''),index=clean.lastIndexOf(': ');
    if(index<0)continue;
    const label=clean.slice(0,index),message=clean.slice(index+2);
    if(!/^(Metadata HTTP|The operation|fetch failed)/.test(message))continue;
    if(/^tt\d+$/.test(label))failedMetadata.set(label,message);else failedSearches.set(titleKey(label),message);
  }
  const searchPromises=new Map(),metaPromises=new Map();
  async function search(row) {
    const title=identityTitle(row),key=titleKey(title),cached=searchCache[key];
    if(stamp(cached,now,cached?.schemaVersion===2&&cached?.verified&&cached?.hits.length?WEEK:SIX_HOURS)){
      const hits=cached.hits.filter(x=>titleScore(identityTitle(row),x.name)>0).slice(0,SEARCH_LIMIT);
      searchCache[key]={...cached,hits};
      if(hits.length||cached.hits.length===0)return hits;
    }
    if(failedSearches.has(key))throw new Error('Cached lookup failure: '+failedSearches.get(key));
    if(!searchPromises.has(key))searchPromises.set(key,(async()=>{
      let hits=[];
      const queries=titleVariants(title).slice(0,2).map(x=>x.includes(':')?x.split(':')[0].trim():x);
      for(const query of [...new Set(queries)]){
        const url='https://v3-cinemeta.strem.io/catalog/movie/top/search='+encodeURIComponent(query)+'.json';
        const data=await (await response(url,fetcher)).json();
        if(!Array.isArray(data.metas))throw new Error('Invalid movie search response');
        hits=data.metas.filter(x=>/^tt\d+$/.test(x.id||'')&&(!x.type||x.type==='movie')&&titleScore(identityTitle(row),x.name)>0).slice(0,SEARCH_LIMIT).map(m=>({id:m.id,name:String(m.name||''),year:year(m.releaseInfo),poster:safePoster(m.poster)}));
        if(hits.length)break;
      }
      searchCache[key]={hits,checkedAt,schemaVersion:2};return hits;
    })());
    return searchPromises.get(key);
  }
  async function getMeta(hit) {
    const cached=metaCache[hit.id];if(stamp(cached,now,cached?.cast?.length&&cached?.countries?.length?WEEK:SIX_HOURS))return cached;
    if(failedMetadata.has(hit.id)){
      warnings.push(`Cached lookup failure: ${hit.id}: ${failedMetadata.get(hit.id)}`);
      return cached||{...hit,type:'movie',countries:[],cast:[],directors:[],released:null};
    }
    if(!metaPromises.has(hit.id))metaPromises.set(hit.id,(async()=>{
      try{
        const data=await (await response(`https://v3-cinemeta.strem.io/meta/movie/${hit.id}.json`,fetcher)).json();
        if(!data.meta||data.meta.id!==hit.id)throw new Error('Invalid film identity response');
        const result=metadata(data.meta,checkedAt);metaCache[hit.id]=result;return result;
      }catch(error){
        warnings.push(`${hit.id}: ${String(error.message||error).slice(0,100)}`);
        return cached||{...hit,type:'movie',countries:[],cast:[],directors:[],released:null};
      }
    })());
    return metaPromises.get(hit.id);
  }
  let done=0;
  const candidateGroups=(await parallelMap(eligible,4,async row=>{
    try{
      const confirmed=confirmedRelease(row),fallback=confirmedMovieMetadata(confirmed);
      let hits;
      try{hits=await search(row);}catch(error){if(!fallback)throw error;hits=[];}
      if(fallback)hits=[{id:fallback.id,name:fallback.name,year:fallback.year,poster:hits.find(x=>x.id===fallback.id)?.poster},...hits.filter(x=>x.id!==fallback.id)];
      hits=hits.filter(x=>titleScore(identityTitle(row),x.name)>0&&(!confirmed||x.id===confirmed.id)).slice(0,SEARCH_LIMIT);
      const matches=[];
      for(const hit of hits){
        let meta=correctYear(await getMeta(hit));
        if(fallback&&hit.id===fallback.id&&(meta.type!=='movie'||!confirmedIdentity(row,meta))){
          // Independently verified exact IMDb ID, not a title-only guess.
          meta={...fallback,poster:hit.poster};
        }
        if(confirmed&&!confirmedIdentity(row,meta))continue;
        if(meta.type!=='movie'||(meta.year&&Number(meta.year)>Number(row.ottReleaseDate.slice(0,4)))||(row.movieYearHint&&meta.year&&row.movieYearHint!==meta.year))continue;
        const castText=normalize(row.castText),castMatches=[...new Set([...(meta.cast||[]),...(meta.directors||[])].map(normalize))].filter(x=>x.length>=4&&castText.includes(x)).length;
        const score=titleScore(identityTitle(row),meta.name);
        if(score===0)continue;
        matches.push({row,meta,titleScore:score,castMatches,score:score+Math.min(castMatches,4)*15});
      }
      if(!matches.length){record(row,'no_matching_movie_id');return null;}
      return matches;
    }catch(error){warnings.push(`${row.title}: ${String(error.message||error).slice(0,100)}`);record(row,'movie_lookup_failed');return null;}
    finally{done++;if(done%25===0)options.onProgress?.(`Matched ${done}/${eligible.length} source candidates`);}
  })).filter(Boolean);
  const resolved=candidateGroups.flat();
  const ids=[...new Set(resolved.map(x=>x.meta.id))];
  const pending=ids.filter(id=>!stamp(identities[id],now,identities[id]?.languages.length?WEEK:SIX_HOURS));
  const batches=[];for(let i=0;i<pending.length;i+=70)batches.push(pending.slice(i,i+70));
  await parallelMap(batches,2,async batch=>{
    try{
      const data=await (await response('https://query.wikidata.org/sparql?'+new URLSearchParams({query:wikiQuery(batch),format:'json'}),fetcher)).json();
      if(!Array.isArray(data.results?.bindings))throw new Error('Invalid original-language response');
      const found=wikiRecords(data.results.bindings,checkedAt);
      for(const id of batch)identities[id]=found[id]||{items:[],names:[],languages:[],countries:[],tmdbIds:[],years:[],checkedAt};
    }catch(error){warnings.push('Original-language lookup: '+String(error.message||error).slice(0,120));}
  });
  // Public facts fill missing original-language or country fields for matched
  // film IDs. Confirmed foreign films and Telugu originals remain excluded.
  const needFacts=new Map();
  for(const match of resolved){
    const {meta,row}=match,identity=identities[meta.id],reason=assessFilm(row,match,identity).reason;
    const needsCountry=!meta.countries?.includes('india')&&!identity?.countries.includes('Q668');
    if(((!identity?.languages.length&&!confirmedIdentity(row,meta))||needsCountry)&&/^\d+$/.test(meta.tmdbId||'')&&(!reason||reason==='original_language_unconfirmed'||reason==='indian_origin_unconfirmed'))needFacts.set(meta.tmdbId,{meta,needsCountry});
  }
  let checkedOriginalCount=0;
  await parallelMap([...needFacts.keys()],2,async id=>{
    try{
      const needsCountry=needFacts.get(id).needsCountry,cached=originalCache[id];
      if(stamp(cached,now,needsCountry&&!cached?.countries?.length?SIX_HOURS:WEEK)&&(!needsCountry||cached.schemaVersion===2))return;
      const html=await (await response(`https://www.themoviedb.org/movie/${id}?language=en-US`,fetcher)).text();
      originalCache[id]={...parseMovieFacts(html,id),checkedAt};
    }catch(error){warnings.push(`TMDB ${id}: ${String(error.message||error).slice(0,100)}`);}
    finally{checkedOriginalCount++;if(checkedOriginalCount%25===0)options.onProgress?.(`Original-language checks ${checkedOriginalCount}/${needFacts.size}`);}
  });
  options.onProgress?.(`Checked original-language fallback for ${needFacts.size} Indian films`);
  const evidence=[...source.rows,...(options.official?.rows||[]),...(options.languageCards?.rows||[])];
  const decisions=languageDecisions(candidateGroups,evidence,identities,originalCache);
  const byId=new Map();let acceptedListingCount=0;
  for(const group of candidateGroups){
    const row=group[0].row;
    const ranked=group.map(match=>({...match,assessment:assessFilm(row,match,identities[match.meta.id],originalCache[match.meta.tmdbId])})).sort((a,b)=>b.score-a.score);
    // Never substitute a weaker namesake when a stronger cast match fails.
    const maxCast=Math.max(...ranked.map(x=>x.castMatches));
    const plausible=maxCast>0?ranked.filter(x=>x.castMatches===maxCast):ranked;
    const topScore=Math.max(...plausible.map(x=>x.titleScore));
    const top=plausible.filter(x=>x.titleScore===topScore);
    const valid=top.filter(x=>!x.assessment.reason);
    if(!valid.length){record(row,top[0].assessment.reason);continue;}
    if((maxCast===0&&row.castText&&plausible.length>1)||top.length>1&&(maxCast===0||valid.length!==1)){record(row,'ambiguous_movie_match');continue;}
    const {meta,assessment}=valid[0];
    // Reject the entire matched identity, including availability-only listings.
    // Do this after ranking so a weaker namesake cannot replace it.
    const decision=decisions.get(meta.id);
    if(decision){record(row,decision.reason||'original_telugu');continue;}
    acceptedListingCount++;
    const languages=assessment.originalLanguages.map(x=>LANGUAGES[x]||'Other');
    const posters=[...new Set([meta.poster,`https://images.metahub.space/poster/small/${meta.id}/img`,originalCache[meta.tmdbId]?.poster].filter(Boolean))];
    const verified=releaseCheck(row,meta);
    const platforms=verified.platforms||row.platforms;
    const listing={verificationUrl:verified.verificationUrl,yearSource:meta.yearSource,sourceName:row.sourceName||'OTTReleaseMovies',sourceUrl:row.sourceUrl,title:row.title,ottReleaseDate:row.ottReleaseDate,platforms,providerUrl:row.providerUrl,dateYearInferred:row.dateYearInferred,castEvidenceUrl:row.castEvidenceUrl||row.officialUrl,providerEvidenceFromPeer:row.providerEvidenceFromPeer,identityTitle:row.identityTitle};
    const old=byId.get(meta.id);
    if(old){
      old.platforms=[...new Set([...old.platforms,...platforms])];
      const existingListing=old.releaseListings.find(x=>x.sourceUrl===listing.sourceUrl&&x.ottReleaseDate===listing.ottReleaseDate&&x.title===listing.title);
      if(existingListing)existingListing.platforms=[...new Set([...existingListing.platforms,...platforms])];
      else old.releaseListings.push(listing);
      if(row.ottReleaseDate<old.ottReleaseDate)old.ottReleaseDate=row.ottReleaseDate;
      continue;
    }
    byId.set(meta.id,{id:meta.id,type:'movie',name:row.providerAliasFromPeer?meta.name:cleanTitle(row.title),canonicalName:meta.name,poster:posters[0],posterCandidates:posters,releaseInfo:meta.year||undefined,released:meta.released||undefined,genres:languages,
      description:'',releaseListings:[listing],countryEvidence:assessment.countryEvidence,countrySourceUrl:assessment.countrySourceUrl,
      links:[{name:'OTT release source',category:'Source',url:row.sourceUrl},...(assessment.originalSourceUrl?[{name:'Original language',category:'Source',url:assessment.originalSourceUrl}]:[])],ottReleaseDate:row.ottReleaseDate,platforms,sourceTitle:row.title,sourceUrl:row.sourceUrl,originalLanguageIds:assessment.originalLanguages,originalLanguageEvidence:assessment.originalEvidence,originalLanguageSourceUrl:assessment.originalSourceUrl,sourceRank:row.sourceRank});
  }
  for(const movie of byId.values()){
    movie.sourceNames=[...new Set(movie.releaseListings.map(x=>x.sourceName))];
    movie.releaseDateConflicts=movie.platforms.flatMap(platform=>{
      const entries=movie.releaseListings.filter(x=>x.platforms.includes(platform)),dates=[...new Set(entries.map(x=>x.ottReleaseDate))].sort();
      return dates.length>1?[{platform,dates}]:[];
    });
    movie.description=`Earliest Telugu OTT date reported by these sources: ${movie.ottReleaseDate}${movie.platforms.length?' — '+movie.platforms.join(', '):''}. Original language: ${movie.genres.join(', ')}. Telugu audio is reported by ${movie.sourceNames.join(', ')}; audio tracks and regional availability are not independently checked.${movie.releaseDateConflicts.length?' Some sources report different dates; see the release source links.':''}`;
    const sources=[...new Map(movie.releaseListings.map(x=>[x.sourceUrl,x])).values()];
    movie.links=[...sources.map(x=>({name:x.sourceName,category:'OTT release source',url:x.sourceUrl})),...(movie.originalLanguageSourceUrl?[{name:'Original language',category:'Source',url:movie.originalLanguageSourceUrl}]:[])];
    for(const url of new Set(movie.releaseListings.map(x=>x.castEvidenceUrl).filter(Boolean)))if(!movie.links.some(x=>x.url===url))movie.links.push({name:'Platform title details',category:'Identity source',url});
    for(const url of new Set(movie.releaseListings.flatMap(x=>[x.verificationUrl,x.yearSource]).filter(Boolean)))movie.links.push({name:'Independent release evidence',category:'Source',url});
    const correction=confirmedRelease({title:movie.name,ottReleaseDate:movie.ottReleaseDate,platforms:movie.platforms,movieYearHint:movie.releaseInfo});
    if(correction?.id===movie.id&&correction.identityUrl)movie.links.push({name:'Verified IMDb identity',category:'Identity source',url:correction.identityUrl});
    if(movie.countrySourceUrl&&!movie.links.some(x=>x.url===movie.countrySourceUrl))movie.links.push({name:'Country of origin',category:'Source',url:movie.countrySourceUrl});
  }
  const movies=newestFirst([...byId.values()]);
  if(!movies.length)throw new Error('No verified films from release source; preserving the last successful catalog');
  const keep=new Set(ids),searchKeys=new Set(eligible.map(x=>titleKey(identityTitle(x))));
  const verifiedKeys=new Set(movies.flatMap(m=>m.releaseListings.map(l=>titleKey(identityTitle(l)))));
  for(const key of searchKeys)if(searchCache[key])searchCache[key]={...searchCache[key],verified:verifiedKeys.has(key)};
  return {version:VERSION,checkedAt,releaseTimeZone:RELEASE_TIME_ZONE,movies,candidateCount:eligible.length,sourceRowCount:source.rows.length,sourceName:SOURCE_NAME,sourceUrl:SOURCE_URL,sourceUrls:[...new Set((source.statuses||[]).filter(x=>x.rowCount>0).map(x=>x.url).filter(Boolean))],sortOrder:'source_ott_release_date_desc',datePolicy:'earliest_reported_telugu_ott_date',acceptedListingCount,duplicatesMerged:acceptedListingCount-movies.length,releaseDateConflictCount:movies.filter(x=>x.releaseDateConflicts.length).length,sourceStatus:(source.statuses||[]).map(x=>({...x,movieCount:movies.filter(m=>m.sourceNames.includes(x.name)).length})),sourceSnapshots:source.snapshots||previous.sourceSnapshots||{},coverageWindowStart:source.windowStart||null,coverageHistoryDays:source.historyDays||null,counts,refreshWarnings:warnings,audit,
    sourceProviderFactsCache:providerEvidence.cache,sourceSearchCache:Object.fromEntries(Object.entries(searchCache).filter(([k])=>searchKeys.has(k))),sourceMetadataCache:Object.fromEntries(Object.entries(metaCache).filter(([id])=>keep.has(id))),identities:Object.fromEntries(Object.entries(identities).filter(([id])=>keep.has(id))),sourceOriginalLanguageCache:Object.fromEntries(Object.entries(originalCache).filter(([id])=>needFacts.has(id))),
    limits:['Films over one calendar year older than the listing require independent evidence of a new Telugu OTT release on the stated platform.','Public platform pages supplement publisher data. OTT dates and Telugu audio are reported by OTTReleaseMovies, Trendraja, Sacnilk and 123telugu; actual audio tracks and regional subscriptions are not inspected.','Discovery covers a rolling 365 days of release listings. Older archive rows are not part of this latest-releases catalog. Future and tentative dates, series, Telugu originals and non-Indian films are excluded.','Duplicate film IDs are merged. Sorting uses the earliest reported Telugu OTT date across accepted listings; conflicting platform dates remain visible in coverage data.','Original language uses Wikidata, the matching TMDB page, an exact cast-corroborated public platform page or an independently confirmed IMDb identity; a publisher dubbing-direction label is the final fallback. Unknown or conflicting originals are excluded.','Film identities evaluate all bounded search candidates before selection using cast, country, year and original-language checks, including exact linked platform evidence. Unmatched or ambiguous titles remain excluded, audited and retried.','A failed source uses its last successful recent snapshot while other sources update. If all release sources fail, publication stops and the previous deployment is preserved.','Additional weekly sources must pass page and release checks. Source status records availability. Combined coverage is not a guarantee of every platform or every Telugu dub.']};
}


