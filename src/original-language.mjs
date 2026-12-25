import {normalize} from './identity.mjs';
import {releaseCheck} from './release-checks.mjs';

const telugu='Q8097';
const direct=row=>row.languageText==='Direct Telugu'&&!row.tentative&&row.ottReleaseDate
  &&!/(series|season|episodes?|show)/i.test(row.genreText||'');
const eventKey=row=>normalize(row.title)+'|'+row.ottReleaseDate;
const castNames=text=>new Set((text||'').split(/[,;|]/).map(normalize).filter(name=>name.length>=4));
const matchesCast=(names,text)=>{
  const listed=castNames(text);
  return new Set(names.map(normalize).filter(name=>listed.has(name))).size>=2;
};

// Cinemeta currently omits this film's cast. The certificate lists Akhil,
// Sunil and Sreevani. Require the exact ETV Win title and matching cast.
function reviewedEvidence(meta,rows){
  if(meta.id!=='tt39281522'||meta.tmdbId!=='1808013'||meta.year!=='2026'||normalize(meta.name)!=='fightmaha')return;
  const cast=['Akhil Raj','Sunil','Sreevani Gopichand'];
  if(meta.cast?.length&&!matchesCast(cast,meta.cast.join(',')))return;
  const platform=rows.find(r=>r.sourceKey==='etv-official'&&r.sourceUrl==='https://www.etvwin.com/movies/fight-maha/SgMYj9WUXQ'
    &&!r.tentative&&r.metadataYearHint===meta.year&&normalize(r.title)==='fightmaha'&&matchesCast(cast,r.castText));
  if(platform)return {name:'CBFC and The Times of India',urls:[
    'https://cbfcindia.gov.in/cbfcAdmin/search-result.php?recid=Q0EwNzAyMDkyMDI1MDAwMTY%3D',
    'https://timesofindia.indiatimes.com/entertainment/Telugu/movie-details/Fight-Maha/movieshow/132331415.cms',platform.sourceUrl]};
}

// Use the same evidence in both movie catalogs. Availability-only rows can
// identify the release but never count as an original-language declaration.
export function languageDecisions(groups,rows,identities,factsById){
  const events=new Map(),decisions=new Map();
  for(const row of rows){
    if(!direct(row))continue;
    const key=eventKey(row);
    if(!events.has(key))events.set(key,[]);
    events.get(key).push(row);
  }
  const veto=new Set();
  for(const group of groups){
    for(const {meta,row} of group){
      if(group.some(other=>other.meta.id!==meta.id&&other.meta.year===meta.year&&normalize(other.meta.name)===normalize(meta.name))
        ||row.providerOriginalLanguageConflict||[row.providerOriginalLanguageIds,row.officialOriginals].some(ids=>ids?.length&&!ids.includes(telugu))
        ||row.providerOriginalLanguages?.some(x=>x.toLowerCase()!=='telugu')
        ||/\bto telugu\b|telugu dubbed/i.test(row.languageText))veto.add(meta.id);
    }
  }
  for(const group of groups){
    for(const {meta,row} of group){
      const {id}=meta, facts=factsById[meta.tmdbId],wiki=identities[id];
      if(decisions.get(id)?.urls||meta.type!=='movie'||!/^tt\d+$/.test(id)||!meta.countries?.includes('india')
        ||!facts?.languageIds?.length||facts.languageIds.includes(telugu)||wiki?.languages?.length
        ||normalize(meta.name)!==normalize(row.title)||releaseCheck(row,meta).reason)continue;
      const peers=(events.get(eventKey(row))||[]).filter(r=>!r.movieYearHint||r.movieYearHint===meta.year);
      const direct123=peers.find(r=>r.sourceKey==='123telugu'&&r.sourceUrl?.startsWith('https://www.123telugu.com/')
        &&r.platforms?.some(p=>row.platforms?.includes(p)));
      const reviewed=reviewedEvidence(meta,rows);
      const card=peers.find(r=>r.sourceKey==='91mobiles-movies'
        &&/^https:\/\/www\.91mobiles\.com\/entertainment\/[^/?#]+-movie-\d+$/.test(r.sourceUrl)
        &&r.platforms?.some(p=>row.platforms?.includes(p)&&(!direct123||direct123.platforms.includes(p)))
        &&matchesCast(meta.cast||[],r.castText));
      if(!direct123&&!reviewed&&!card)continue;
      // A conflicting direct label alone cannot establish a Telugu original.
      decisions.set(id,{reason:'original_language_conflict'});
      if((meta.year!==row.ottReleaseDate.slice(0,4)&&!peers.some(p=>p.movieYearHint===meta.year))
        ||veto.has(id)||wiki?.items?.length>1||wiki?.tmdbIds?.length&&!wiki.tmdbIds.includes(meta.tmdbId)
        ||wiki?.years?.length&&!wiki.years.includes(meta.year)
        ||normalize(facts.title)!==normalize(meta.name))continue;
      const proof=reviewed||(direct123&&card&&{name:'123telugu and 91mobiles original-language listings',urls:[direct123.sourceUrl,card.sourceUrl]});
      if(proof)decisions.set(id,{...proof,conflictingSource:facts.sourceUrl,conflictingLanguageIds:facts.languageIds});
    }
  }
  return decisions;
}
