import test from 'node:test';
import assert from 'node:assert/strict';
import {languageDecisions} from './src/original-language.mjs';
import {refreshFromOtt} from './src/source-refresh.mjs';
import {LANGUAGES,normalize} from './src/identity.mjs';

const row={title:'Vrushakarma',ottReleaseDate:'2026-12-25',platforms:['ZEE5'],genreText:'Movie',
  sourceKey:'trendraja',sourceName:'Trendraja',sourceUrl:'https://trendraja.in/',languageText:'Telugu',castText:''};
const direct={...row,sourceKey:'123telugu',sourceName:'123telugu',sourceUrl:'https://www.123telugu.com/mnews/list.html',languageText:'Direct Telugu'};
const card={...direct,sourceKey:'91mobiles-movies',sourceName:'91mobiles movies',
  sourceUrl:'https://www.91mobiles.com/entertainment/vrushakarma-movie-222523',castText:'Naga Chaitanya Akkineni, Meenakshi Chaudhary, Jayaram'};
const meta={id:'tt28666886',name:row.title,tmdbId:'1395627',type:'movie',year:'2026',countries:['india'],
  cast:['Naga Chaitanya Akkineni','Meenakshi Chaudhary','Sparsh Shrivastava']};
const facts={title:row.title,countries:['india'],languageIds:['Q1568'],sourceUrl:'https://www.themoviedb.org/movie/1395627'};
const decide=(rows,film=meta,wiki={},listing=row,others=[])=>languageDecisions(
  [[{row:listing,meta:film},...others]],rows,{[film.id]:wiki},{[film.tmdbId]:facts}).get(film.id);

test('a matched pair resolves the movie once and preserves the TMDB evidence',()=>{
  const result=decide([row,direct,card]);
  assert.deepEqual(result.urls,[direct.sourceUrl,card.sourceUrl]);
  assert.deepEqual(result.conflictingLanguageIds,['Q1568']);
  assert.equal(decide([row,row]),undefined);
  assert.equal(decide([direct,direct]).reason,'original_language_conflict');
  assert.equal(decide([card,row]).reason,'original_language_conflict');
});
test('reject weak evidence, duplicate casts, mismatched events, namesakes and authoritative conflicts',()=>{
  for(const patch of [{languageText:'Telugu'},{tentative:true},{castText:'Jayaram, Jayaram'},
    {castText:'Meenakshi Chaudhary, Unknown'},{platforms:['Netflix']},{ottReleaseDate:'2026-12-26'},
    {sourceUrl:direct.sourceUrl},{title:'Vrushakarma 2'},{movieYearHint:'2025'}]){
    assert.equal(decide([direct,{...card,...patch}])?.urls,undefined);
  }
  for(const patch of [{year:'2024'},{year:'2025'},{id:'invalid'},{type:'series'},{countries:['usa']}]){
    assert.equal(decide([direct,card],{...meta,...patch})?.urls,undefined);
  }
  assert.equal(decide([direct,card],meta,{languages:['Q1568']})?.urls,undefined);
  assert.equal(decide([direct,card],meta,{}, {...row,providerOriginalLanguageIds:['Q1568']})?.urls,undefined);
  assert.equal(decide([direct,card],meta,{},row,[{row,meta:{...meta,id:'tt12345678'}}])?.urls,undefined);
});
test('Fight Maha requires its exact ETV Win listing and corroborating actors',()=>{
  const film={...meta,name:'Fight Maha',id:'tt39281522',tmdbId:'1808013',cast:[]};
  const listing={...row,title:film.name,ottReleaseDate:'2026-10-22',platforms:['ETV Win']};
  const platform={...listing,sourceKey:'etv-official',sourceUrl:'https://www.etvwin.com/movies/fight-maha/SgMYj9WUXQ',
    metadataYearHint:'2026',castText:'Akhil Raj, Sunil, Sreevani Gopichand'};
  const check=p=>languageDecisions([[{row:listing,meta:film}]],[p],{},{1808013:{...facts,title:film.name,languageIds:['Q1860']}}).get(film.id);
  assert.equal(check(platform).urls.length,3);
  assert.equal(check({...platform,castText:'Sunil'})?.urls,undefined);
  assert.equal(check({...platform,sourceUrl:row.sourceUrl})?.urls,undefined);
});
test('refresh applies the decision to every publisher listing without changing a separate dub',async()=>{
  const originals=!!LANGUAGES.Q8097,checkedAt='2026-12-25T01:00:00.000Z';
  const other={...meta,id:'tt1234567',name:'Other Title',tmdbId:'1234567'};
  const previous={sourceSearchCache:{},sourceMetadataCache:{},identities:{},sourceOriginalLanguageCache:{}};
  for(const movie of [meta,other]){
    previous.sourceSearchCache[normalize(movie.name)]={hits:[movie],schemaVersion:2,checkedAt,verified:true};
    previous.sourceMetadataCache[movie.id]={...movie,checkedAt};
    previous.identities[movie.id]={items:[],languages:[],countries:[],tmdbIds:[],years:[],checkedAt};
    previous.sourceOriginalLanguageCache[movie.tmdbId]={...facts,title:movie.name,checkedAt};
  }
  const source={rows:[row,direct,...(originals?[card]:[]),{...row,title:other.name}]};
  const data=await refreshFromOtt(previous,{source,languageCards:{rows:[card]},now:Date.parse(checkedAt),fetcher:async()=>{throw Error('offline')}});
  assert.deepEqual(data.movies.map(x=>x.id),[originals?meta.id:other.id]);
  if(originals){
    assert.deepEqual(data.movies[0].genres,['Telugu']);
    assert.equal(data.movies[0].originalLanguageResolution.urls.length,2);
  }else assert.ok(data.audit.some(x=>x.title===row.title&&x.sourceName===row.sourceName&&x.reason==='original_telugu'));
  assert.deepEqual(data.sourceOriginalLanguageCache[meta.tmdbId].languageIds,['Q1568']);
});
