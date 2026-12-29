// Presentation only: the source snapshots keep their original verification
// descriptions, full release listings and coverage evidence unchanged.
export function synopsisForItem(item,raw) {
  const exact=raw?.id===item.id&&raw?.type===item.type&&(!raw.imdb_id||raw.imdb_id===item.id);
  const synopsis=exact&&typeof raw.description==='string'?raw.description.trim():'';
  if(synopsis)return synopsis;

  const platforms=Array.isArray(item.platforms)?item.platforms.filter(x=>typeof x==='string'&&x.trim()):[];
  const date=/^\d{4}-\d{2}-\d{2}$/.test(item.ottReleaseDate||'')?item.ottReleaseDate:'';
  if(!date&&!platforms.length)return 'Plot synopsis unavailable.';
  const label=item.type==='series'?'Telugu season release':'Telugu OTT release';
  return label+' reported'+(date?' on '+date:'')+(platforms.length?' — '+platforms.join(', '):'')+'.';
}

export function cachedSynopsis(item,cache) {
  return synopsisForItem(item,cache?.entries?.[item.type+'/'+item.id]?.meta);
}
