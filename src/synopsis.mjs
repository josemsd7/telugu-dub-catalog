import {REVIEWED_PLOTS} from './reviewed-plots.mjs';

// Presentation only: the source snapshots keep their original verification
// descriptions, full release listings and coverage evidence unchanged.
const norm=value=>String(value||'').normalize('NFKD').toLowerCase().replace(/[^a-z0-9]/g,'');
const exact=(item,raw)=>raw?.id===item.id&&raw?.type===item.type&&(!raw.imdb_id||raw.imdb_id===item.id);
const reviewed=new Map(REVIEWED_PLOTS.map(record=>[record.type+'/'+record.id,record]));

export function exactSynopsis(item,raw) {
  return exact(item,raw)&&typeof raw.description==='string'?raw.description.trim():'';
}

export function reviewedSynopsis(item) {
  const record=reviewed.get(item.type+'/'+item.id);
  if(!record||!record.catalogYears.includes(String(item.releaseInfo||'').slice(0,4)))return '';
  const titles=[record.title,...(record.aliases||[])].map(norm);
  if(!titles.includes(norm(item.name))&&!titles.includes(norm(item.canonicalName)))return '';
  return record.synopsis;
}

export function synopsisForItem(item,raw) {
  const synopsis=exactSynopsis(item,raw)||reviewedSynopsis(item);
  if(synopsis)return synopsis;

  const platforms=Array.isArray(item.platforms)?item.platforms.filter(x=>typeof x==='string'&&x.trim()):[];
  const date=/^\\d{4}-\\d{2}-\\d{2}$/.test(item.ottReleaseDate||'')?item.ottReleaseDate:'';
  if(!date&&!platforms.length)return 'Plot synopsis unavailable.';
  const label=item.type==='series'?'Telugu season release':'Telugu OTT release';
  return label+' reported'+(date?' on '+date:'')+(platforms.length?' — '+platforms.join(', '):'')+'.';
}

export function cachedSynopsis(item,cache) {
  return synopsisForItem(item,cache?.entries?.[item.type+'/'+item.id]?.meta);
}
