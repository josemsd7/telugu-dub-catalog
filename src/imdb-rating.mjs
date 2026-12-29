// Cinemeta ratings are display metadata, never catalog eligibility evidence.
export function imdbRatingFields(item,raw) {
  if(raw?.id!==item.id||raw?.type!==item.type||(raw.imdb_id&&raw.imdb_id!==item.id))return {};
  if(!['string','number'].includes(typeof raw.imdbRating))return {};
  const rating=String(raw.imdbRating).trim();
  if(!/^\d+(?:\.\d+)?$/.test(rating)||Number(rating)<1||Number(rating)>10)return {};
  return {imdbRating:rating};
}

export function cachedImdbRatingFields(item,cache) {
  return imdbRatingFields(item,cache?.entries?.[item.type+'/'+item.id]?.meta);
}
