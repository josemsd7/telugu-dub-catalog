import {normalize} from './identity.mjs';

// Corrections backed by a public platform page, rather than choosing the newest
// namesake by default. A correction only applies to its listed release and ID.
const confirmedFilms=[{
  title:'Dhoomakethu',id:'tt38990864',year:'2026',platform:'Netflix',
  ottReleaseDate:'2026-10-23',originalLanguages:['Q36236'],
  cast:['Nikhila Vimal','Shine Tom Chacko'],
  sourceName:'Netflix public title page',sourceUrl:'https://www.netflix.com/in/title/83206696',
  checkedAt:'2026-10-29',
},{
  title:'Scene',id:'tt38192494',year:'2026',platform:'Netflix',
  ottReleaseDate:'2026-12-04',originalLanguages:['Q5885'],
  cast:['Suriya','Nazriya Nazim','Naslen'],directors:['Jithu Madhavan','Arun Appukkuttan'],
  countries:['india'],sourceName:'Netflix public title page and IMDb',
  sourceUrl:'https://www.netflix.com/in/title/82685003',
  identityUrl:'https://www.imdb.com/title/tt38192494/',checkedAt:'2026-12-05',
}];

export function confirmedRelease(row) {
  return confirmedFilms.find(f=>normalize(row.title)===normalize(f.title)
    &&row.ottReleaseDate===f.ottReleaseDate&&row.platforms?.includes(f.platform)
    &&(!row.movieYearHint||row.movieYearHint===f.year));
}

export function confirmedIdentity(row,meta) {
  const film=confirmedRelease(row);
  if(!film||meta.id!==film.id||meta.year!==film.year||normalize(meta.name)!==normalize(film.title))return null;
  if(!meta.cast?.some(name=>film.cast.some(known=>normalize(name)===normalize(known))))return null;
  return film;
}


// Only an independently verified exact IMDb ID with country and cast facts
// may supply a minimal fallback when the upstream metadata is incomplete.
export function confirmedMovieMetadata(film) {
  if(!film?.identityUrl||!film.countries?.length)return null;
  return {id:film.id,name:film.title,type:'movie',year:film.year,countries:film.countries,
    cast:film.cast,directors:film.directors||[],tmdbId:null,confirmedFallback:true};
}
export function confirmedMetadataForItem(item) {
  const film=confirmedFilms.find(f=>f.id===item.id&&f.title===item.canonicalName&&f.year===item.releaseInfo&&f.ottReleaseDate===item.ottReleaseDate);
  const meta=confirmedMovieMetadata(film);
  return meta&&{id:meta.id,type:'movie',name:meta.name,releaseInfo:meta.year,country:'India',cast:meta.cast,director:meta.directors};
}
