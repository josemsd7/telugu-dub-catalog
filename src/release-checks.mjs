// A publication date, a new provider card, or a production-year hint alone
// does not establish a new Telugu audio release. Record independently
// checked premieres by film, original year, Telugu premiere and service.
const premieres = [
  ['tt30429449','2024','2026-07-23','ETV Win','https://www.cinemaexpress.com/ott/news/2026/Jul/23/con-city-pallichattambi-and-more-south-cinemas-top-ott-releases-this-week'],
  ['tt14045766','2022','2026-05-28','ETV Win','https://www.hindustantimes.com/telugu/entertainment/ott-today-malayalam-musical-emotional-drama-meri-awas-suno-now-streaming-on-etv-win-ott-in-telugu-261779954807467-amp.html'],
  ['tt7892066','2024','2026-01-07','Aha','https://www.123telugu.com/?p=820296']
];
export function releaseCheck(row,meta){
  if(!/^(19|20)\d\d$/.test(meta.year))return {reason:'film_year_unconfirmed'};
  const age=Number(row.ottReleaseDate.slice(0,4))-Number(meta.year);
  if(age<0)return {reason:'future_film_year'};
  if(age<=1)return {};
  const record=premieres.find(([id,year,date,service])=>id===meta.id&&year===String(meta.year)
    &&date===row.ottReleaseDate&&row.platforms?.includes(service));
  if(record){
    const domain=url=>new URL(url).hostname.replace(/^www\./,'');
    try{
      const a=domain(record[4]),b=domain(row.sourceUrl);
      if(b&&a!==b&&!a.endsWith('.'+b)&&!b.endsWith('.'+a))
        return {verificationUrl:record[4],platforms:[record[3]]};
    }catch{}
  }
  return {reason:'older_film_relisted_as_new'};
}

// Corrections for stale pre-release Cinemeta years, bound to cast and IMDb ID.
const years={
  tt8142672:['2026','Jayasurya','https://www.zee5.com/movies/details/aadu-3/0-0-1z5950418'],
  tt24330430:['2025','Aadhi','https://www.zee5.com/embed/0-0-1z5942578'],
  tt24060892:['2025','Pawan Kalyan','https://www.netflix.com/title/81902063']
};
export function correctYear(meta){
  const fix=years[meta.id];
  if(!fix||!meta.cast?.includes(fix[1]))return meta;
  return {...meta,year:fix[0],yearSource:fix[2],released:meta.released?.startsWith(fix[0])?meta.released:null};
}

// Compare distinguishing parts before search aliases drop subtitles.
export function conflictingEdition(left,right){
  const parse=value=>{
    const text=String(value||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()
      .replace(/\bthird\b/g,'3rd').replace(/\bsecond\b/g,'2nd').replace(/\bfirst\b/g,'1st').replace(/\biii\b/g,'3').replace(/\bii\b/g,'2').replace(/\bthe\b/g,' ').trim();
    const key=s=>s.replace(/[^a-z0-9]+/g,'');
    const sub=text.split(/:|\s+[-–—]\s+/).slice(1).join(' ');
    return {full:key(text),side:text.match(/\bside\s+([ab])\b/)?.[1],
      part:text.match(/\b(?:part|chapter|vol(?:ume)?)\s*[-.]?\s*(\d+)\b/)?.[1]||text.match(/\s([2-9])(?:\s*[:–-]|$)/)?.[1],
      sub:key(sub)};
  };
  const a=parse(left),b=parse(right);
  if(a.full===b.full||[a.full,b.full].sort().join('|')==='mad2|madsquare')return false;
  if(a.side&&b.side&&a.side!==b.side)return true;
  if((a.part||'1')!==(b.part||'1'))return true;
  return !!(a.sub&&b.sub&&a.sub!==b.sub);
}

export function normalizedEpisodes(id,videos=[]){
  const seen=new Set(),out=[];
  for(const v of videos||[]){
    const season=v?.season,episode=v?.episode??v?.number,released=v?.released||v?.firstAired;
    if(!Number.isInteger(season)||season<0||!Number.isInteger(episode)||episode<0||!released||!Number.isFinite(Date.parse(released)))continue;
    const key=[id,season,episode].join(':');
    if((v.id&&v.id!==key)||seen.has(key))continue;
    seen.add(key);out.push({...v,id:key,episode,released});
  }
  return out;
}
