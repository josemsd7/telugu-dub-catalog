import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseSource} from './src/source-refresh.mjs';
import {cleanSeriesTitle,seriesSeason,seriesSourceReason,parseSeriesFacts,mergeSeriesListings,refreshSeries,assessSeries} from './src/series-refresh.mjs';
import {seriesCatalog} from './src/series-core.mjs';
import {manifest,catalog,handle} from './src/core.mjs';
import {exportStatic} from './export.mjs';
import {exportSeries} from './export-series.mjs';
import {cachePosters} from './posters.mjs';
const row={title:'Example Season 2',ottReleaseDate:'2026-10-10',dateText:'10 Oct 2026',languageText:'Hindi to Telugu',genreText:'Series',castText:'Actor One',platforms:['Netflix'],sourceName:'Test source',sourceUrl:'https://example.org/release',sourceRank:0};
const listing=(date,season)=>({sourceName:'Test',sourceUrl:'https://example.org/',ottReleaseDate:date,season,platforms:['Netflix']});
const show={id:'tt12345',type:'series',name:'Example',genres:['Hindi'],poster:'https://example.org/poster.jpg',releaseListings:[listing('2026-10-10',2)]};
const movie={id:'tt77777',type:'movie',name:'Movie',genres:['Hindi'],ottReleaseDate:'2026-10-09'};

test('series parser reads season and audio fields without admitting movie cards',()=>{
 const html='<a href="/series/34/season/2" data-languages="Hindi,Telugu" data-platforms="Netflix"><img alt="Example"><b>Oct 10, 2026</b><h3>Example</h3></a><a href="/movie/Other" data-languages="Telugu" data-platforms="Netflix"><img alt="Other"></a><a href="?page=125">125</a>';
 const p=parseSource(html,'sacnilk-series');assert.equal(p.rows.length,1);assert.equal(p.totalPages,125);assert.equal(p.rows[0].season,2);assert.equal(p.rows[0].genreText,'Series');assert.equal(p.rows[0].languageText,'Hindi,Telugu');
 assert.deepEqual(parseSource(html,'sacnilk').rows.map(x=>x.title),['Other']);
});
test('series filters require audio and exclude films, future releases and uncertain dates',()=>{
 assert.equal(seriesSourceReason(row,'2026-10-27'),null);
 assert.equal(seriesSourceReason({...row,season:1},'2026-10-27'),'conflicting_season');
 assert.equal(seriesSourceReason({...row,title:'A Film',genreText:'Film'},'2026-10-27'),'not_a_series');
 assert.equal(seriesSourceReason({...row,languageText:'Hindi, Telugu subtitles'},'2026-10-27'),'subtitles_not_audio');
 assert.equal(seriesSourceReason({...row,languageText:'Direct Telugu'},'2026-10-27'),'original_telugu');
 assert.equal(seriesSourceReason({...row,languageText:'Hindi to Telugu ~'},'2026-10-27'),'tentative');
 assert.equal(seriesSourceReason({...row,ottReleaseDate:'2026-11-01'},'2026-10-27'),'upcoming');
 assert.equal(seriesSourceReason({...row,languageText:'Korean to Telugu'},'2026-10-27'),'non_indian_language');
 assert.equal(cleanSeriesTitle('Example (Season 2) Web Series'),'Example');assert.equal(cleanSeriesTitle('Example : Season 2'),'Example');assert.equal(seriesSeason({title:'Example S3'}),3);
});
test('TV facts verify the TV ID and never accept a movie with the same numeric ID',()=>{
 const html='<link rel="canonical" href="https://www.themoviedb.org/tv/12"><meta property="og:title" content="Example"><p>Original Language Hindi</p><script type="application/ld+json">{"@type":"TVSeries","url":"https://www.themoviedb.org/tv/12","countryOfOrigin":[{"@type":"Country","name":"India"}]}</script>';
 const facts=parseSeriesFacts(html,12);assert.deepEqual(facts.languageIds,['Q1568']);assert.deepEqual(facts.countries,['india']);
 assert.throws(()=>parseSeriesFacts(html,13),/ID mismatch/);assert.throws(()=>parseSeriesFacts(html.replaceAll('/tv/','/movie/'),12),/ID mismatch/);
});
test('series merge seasons into one show, use earliest report per season, and retain evidence',()=>{
 const result=mergeSeriesListings([{...show,releaseListings:[listing('2026-01-10',1),listing('2026-10-12',2)]},{...show,releaseListings:[listing('2026-10-10',2)]}]);
 assert.equal(result.length,1);assert.equal(result[0].ottReleaseDate,'2026-10-10');assert.deepEqual(result[0].reportedSeasons,[1,2]);assert.equal(result[0].releaseListings.length,3);assert.match(result[0].description,/does not confirm every season/);
});
test('movie and series endpoints cannot mix their datasets',async()=>{
 const shows=mergeSeriesListings([show]),m={checkedAt:'2026-10-27T00:00:00Z',movies:[movie]},s={checkedAt:m.checkedAt,series:[...shows,movie]};
 assert.deepEqual(catalog(m).metas.map(x=>x.type),['movie']);assert.deepEqual(seriesCatalog(s).metas.map(x=>x.type),['series']);
 assert.equal(manifest().catalogs.length,2);
 const token='abcdefghijklmnopqrstuvwxyz123456';
 const request=path=>handle(new Request('https://example.org/'+token+path),{ADDON_TOKEN:token},{get:async()=>m,getSeries:async()=>s});
 assert.equal((await (await request('/catalog/series/telugu-dubbed-series.json')).json()).metas[0].type,'series');
 assert.equal((await (await request('/catalog/movie/telugu-dubbed.json')).json()).metas[0].type,'movie');
 assert.equal((await request('/catalog/movie/telugu-dubbed-series.json')).status,404);
 assert.throws(()=>seriesCatalog(s,'skip=-1'),/Invalid skip/);
});
test('refresh rejects a film returned from series metadata and unconfirmed seasons',async()=>{
 const now=Date.parse('2026-10-27T00:00:00Z');
 for(const type of ['movie','series']){
  const fetcher=async url=>new Response(JSON.stringify(url.includes('/catalog/')?{metas:[{id:'tt12345',name:'Example',type:'series'}]}:{meta:{id:'tt12345',name:'Example',type,country:'India',cast:['Actor One'],moviedb_id:12,videos:[{season:1,released:'2026-01-10T00:00:00Z'}]}}),{headers:{'Content-Type':'application/json'}});
  await assert.rejects(refreshSeries({},{now,source:{rows:[row]},fetcher}),/No verified series/);
 }
});
test('static export provides two separate typed routes, pagination, and series coverage',async()=>{
 const directory=await mkdtemp(join(tmpdir(),'series-catalog-')),dest=pathToFileURL(directory+'/');
 try{
  const checkedAt='2026-10-27T00:00:00Z';await exportStatic({checkedAt,movies:[{...movie,platforms:[]}]},dest);await exportSeries({checkedAt,series:mergeSeriesListings([show])},dest);
  const info=JSON.parse(await readFile(join(directory,'manifest.json'),'utf8'));
  assert.deepEqual(info.catalogs.map(x=>[x.type,x.id,x.extra]),[['movie','telugu-dubbed',[{name:'skip'}]],['series','telugu-dubbed-series',[{name:'skip'}]]]);
  const read=async path=>JSON.parse(await readFile(join(directory,path),'utf8'));
  assert.equal((await read('catalog/movie/telugu-dubbed.json')).metas[0].id,movie.id);
  assert.equal((await read('catalog/series/telugu-dubbed-series.json')).metas[0].id,show.id);
  assert.deepEqual((await read('catalog/series/telugu-dubbed-series/skip=100.json')).metas,[]);
  assert.equal((await read('series/status.json')).verifiedSeriesCount,1);
  const png=Buffer.from(await readFile(new URL('./src/fallback-poster.base64',import.meta.url),'utf8'),'base64');
  await cachePosters({movies:[show]},dest,'https://example.org/',{catalogType:'series',catalogId:'telugu-dubbed-series',statusPath:'series/status.json',fetcher:async()=>new Response(png,{headers:{'content-type':'image/png'}})});
  assert.match((await read('catalog/series/telugu-dubbed-series.json')).metas[0].poster,/https:\/\/example.org\/posters\//);
  assert.equal((await read('catalog/movie/telugu-dubbed.json')).metas[0].id,movie.id);
 }finally{await rm(directory,{recursive:true,force:true});}
});
test('Nuvio Desktop Home can finish short catalogs and pagination ends after the final item',async()=>{
 const directory=await mkdtemp(join(tmpdir(),'desktop-home-catalog-')),dest=pathToFileURL(directory+'/');
 try{
  const checkedAt='2026-10-31T00:00:00Z';
  for(const count of [27,63,127]){
   const movies=Array.from({length:count},(_,i)=>({...movie,id:`tt${700000+i}`,name:`Movie ${i}`,platforms:[]}));
   const series=Array.from({length:count},(_,i)=>({...show,id:`tt${800000+i}`,name:`Show ${i}`,platforms:[]}));
   await exportStatic({checkedAt,movies},dest);await exportSeries({checkedAt,series},dest);
   for(const [type,id] of [['movie','telugu-dubbed'],['series','telugu-dubbed-series']]){
    const route=`catalog/${type}/${id}`;
    const read=async skip=>JSON.parse(await readFile(join(directory,skip==null?route+'.json':`${route}/skip=${skip}.json`),'utf8'));
    // The desktop Home preview follows returned counts until it has 64 items
    // or reaches an empty page. Any missing page rejects the complete shelf.
    let items=[],nextSkip=null,pages=0;
    do{
     const page=await read(nextSkip);items.push(...page.metas.slice(0,64-items.length));
     nextSkip=page.metas.length?(nextSkip||0)+page.metas.length:null;pages++;
    }while(nextSkip!=null&&items.length<64&&pages<4);
    assert.equal(items.length,Math.min(count,64));
    assert.equal(pages,count<64?2:1);
    const loaded=[];let offset=null;
    do{const page=await read(offset);loaded.push(...page.metas);offset=page.metas.length?(offset||0)+page.metas.length:null;}while(offset!=null);
    assert.equal(loaded.length,count);assert.equal(new Set(loaded.map(x=>x.id)).size,count);
   }
  }
 }finally{await rm(directory,{recursive:true,force:true});}
});

test('series identities choose the Indian namesake and verified season before testing ambiguity',async()=>{
 const checkedAt='2026-10-27T00:00:00Z',now=Date.parse(checkedAt),r={...row,title:'Example Season 2'};
 const india={id:'tt12345',name:'Example',type:'series',countries:['india'],schemaVersion:4,year:'2020',releaseInfo:'2020-',cast:['Actor One'],directors:[],tmdbId:'12',seasons:[1,2],checkedAt};
 const foreign={...india,id:'tt99999',countries:['united states']};
 const previous={searchCache:{example:{hits:[{id:india.id,name:india.name},{id:foreign.id,name:foreign.name}],checkedAt}},metadataCache:{[india.id]:india,[foreign.id]:foreign},identities:{[india.id]:{items:['Q12345'],languages:['Q1568'],countries:['Q668'],tmdbIds:['12'],checkedAt}}};
 const result=await refreshSeries(previous,{now,source:{rows:[r]},fetcher:async()=>{throw new Error('Unexpected fetch');}});
 assert.equal(result.series.length,1);assert.equal(result.series[0].id,india.id);assert.deepEqual(result.series[0].reportedSeasons,[2]);
});

test('a linked Netflix subtitle supplies cast to distinguish Akka from older namesakes',async()=>{
 const checkedAt='2026-10-31T12:00:00Z',now=Date.parse(checkedAt),providerUrl='https://www.netflix.com/in/title/81772075';
 const target={id:'tt29625288',name:'Akka',type:'series',countries:['india'],schemaVersion:4,year:'2026',releaseInfo:'2026–',firstSeasonReleaseDate:'2026-10-30',cast:['Keerthy Suresh','Radhika Apte','Tanvi Azmi'],tmdbId:'243555',seasons:[1],checkedAt};
 const namesakes=['tt12434596','tt38095993'].map((id,i)=>({...target,id,year:i?'2020':'2014',cast:[],seasons:[],firstSeasonReleaseDate:null}));
 const all=[...namesakes,target],empty={items:[],languages:[],countries:[],tmdbIds:[],checkedAt};
 const previous={searchCache:{akka:{hits:all.map(({id,name})=>({id,name})),checkedAt}},metadataCache:Object.fromEntries(all.map(m=>[m.id,m])),identities:Object.fromEntries(all.map(m=>[m.id,empty])),providerFactsCache:{[providerUrl]:{title:'Akka: The Protectors',cast:target.cast,type:'TVSeries',sourceUrl:providerUrl,checkedAt,schemaVersion:2,originalLanguages:['Hindi'],audioLanguages:['Hindi','Telugu']}}};
 previous.originalLanguageCache={'243555':{title:'Akka',languageIds:['Q5885'],countries:['india'],sourceUrl:'https://www.themoviedb.org/tv/243555',checkedAt}};
 const r={...row,title:'Akka',ottReleaseDate:'2026-10-30',castText:'',providerUrl};
 const options={now,source:{rows:[r]},fetcher:async()=>{throw Error('Unexpected fetch');}};
 const first=await refreshSeries(previous,options);
 assert.deepEqual(first.series.map(x=>x.id),[target.id]);
 assert.equal(first.series[0].firstSeasonReleaseDate,'2026-10-30');
 assert.deepEqual(first.series[0].originalLanguageIds,['Q1568']);
 assert.equal(first.series[0].originalLanguageSourceUrl,providerUrl);
 assert.deepEqual(first.series[0].conflictingOriginalLanguageIds,['Q5885']);
 const second=await refreshSeries(first,{...options,now:now+1000});
 assert.deepEqual(second.series.map(x=>x.id),[target.id]);
 const sparse=structuredClone(previous);
 delete sparse.metadataCache[namesakes[0].id];
 const recovered=await refreshSeries(sparse,options);
 assert.deepEqual(recovered.series.map(x=>x.id),[target.id]);
 assert.ok(recovered.refreshWarnings.some(x=>x.includes(namesakes[0].id)));
 const stale=structuredClone(first);
 stale.metadataCache[target.id].checkedAt='2026-10-01T00:00:00Z';
 const retained=await refreshSeries(stale,options);
 assert.deepEqual(retained.series.map(x=>x.id),[target.id]);
 assert.equal(retained.metadataCache[target.id].checkedAt,'2026-10-01T00:00:00Z');
 const unrelated={...previous,providerFactsCache:{[providerUrl]:{...previous.providerFactsCache[providerUrl],title:'Akka Returns: The Protectors'}}};
 await assert.rejects(refreshSeries(unrelated,options),/No verified series/);
 const match={meta:target,titleScore:100,castMatches:3};
 const evidence={...r,providerOriginalLanguages:['Hindi'],providerAudioLanguages:['Hindi','Telugu'],providerLanguageSourceUrl:providerUrl};
 const facts=previous.originalLanguageCache['243555'];
 assert.equal(assessSeries(evidence,{...match,castMatches:1},empty,facts).reason,'original_language_conflict');
 assert.equal(assessSeries(evidence,match,{...empty,languages:['Q5885']},facts).reason,'original_language_conflict');
 assert.equal(assessSeries(evidence,match,empty,{...facts,languageIds:['Q8097']}).reason,'original_telugu');
 assert.equal(assessSeries({...evidence,providerOriginalLanguages:['Telugu']},match,empty,facts).reason,'original_telugu');
});

test('a lone English-original public field cannot relabel an Indian regional original',()=>{
 const match={meta:{name:'Example',countries:['india'],cast:['Actor One'],tmdbId:'12'},titleScore:100,castMatches:1};
 const facts={title:'Example',countries:['india'],languageIds:['Q1860'],sourceUrl:'https://www.themoviedb.org/tv/12'};
 assert.equal(assessSeries(row,match,{items:[],languages:[],countries:[],tmdbIds:[]},facts).reason,'original_language_conflict');
 const generic={...row,languageText:'Hindi, Tamil, Telugu'};
 assert.equal(assessSeries(generic,match,{items:[],languages:[],countries:[],tmdbIds:[]},facts).reason,'english_original_uncorroborated');
 assert.equal(assessSeries({...row,languageText:'English to Telugu'},match,{items:[],languages:[],countries:[],tmdbIds:[]},facts).reason,null);
});
test('a name-only source card cannot override a conflicting host on another release source',async()=>{
 const checkedAt='2026-10-27T00:00:00Z',now=Date.parse(checkedAt);
 const meta={id:'tt12345',name:'Example',type:'series',countries:['india'],schemaVersion:4,year:'2020',releaseInfo:'2020-',cast:['Different Host'],directors:[],tmdbId:'12',seasons:[1,2],checkedAt};
 const previous={searchCache:{example:{hits:[{id:meta.id,name:meta.name}],checkedAt}},metadataCache:{[meta.id]:meta},identities:{[meta.id]:{items:['Q12345'],languages:['Q1568'],countries:['Q668'],tmdbIds:['12'],checkedAt}}};
 const source={rows:[{...row,castText:''},{...row,title:'Example Telugu',castText:'Actor One',languageText:'Telugu'}]};
 await assert.rejects(refreshSeries(previous,{now,source,fetcher:async()=>{throw new Error('Unexpected fetch');}}),/No verified series/);
});

test('91mobiles requires a series detail page with explicit Telugu streaming audio',async()=>{
 const {parse91,rowsFrom91}=await import('./src/ninetyone.mjs');
 const url='https://www.91mobiles.com/entertainment/example-series-12';
 const page=labels=>`<meta property="og:url" content="https://www.91mobiles.com//entertainment/example-series-12"><script type="application/ld+json">{"@type":"TVSeries"}</script><h1>Example (UA-13+)</h1><ul><li>Language(s): हिन्दी (Hindi)</li><li>Cast(s): Actor One</li></ul>${labels.map(x=>`<a data-category="detail-watch" data-action="stream">Sony Liv [${x}]</a>`).join('')}<a class="card-accordion-head" title="Season 2 : E 1 - Premiere |10 Oct 2026"></a><a class="card-accordion-head" title="Season 2 : E 2 - Next |25 Oct 2026"></a><a class="card-accordion-head" title="Season 2 : E 3 - Future |03 Nov 2026"></a>`;
 const facts=parse91(page(['Telugu','Hindi']),'detail');assert.equal(facts.sourceUrl,url);assert.deepEqual(facts.teluguPlatforms,['SonyLIV']);
 const rows=rowsFrom91({...row,title:'Example',sourceUrl:url},facts,'2026-10-27');
 assert.equal(rows[0].languageText,'Hindi to Telugu');assert.equal(rows[0].lastAiredDate,'2026-10-25');assert.equal(rows[0].latestEpisode.episode,2);
 assert.deepEqual(parse91(page(['Hindi']),'detail').teluguPlatforms,[]);
 assert.deepEqual(parse91(page(['Telugu subtitles']),'detail').teluguPlatforms,[]);
 assert.throws(()=>rowsFrom91({...row,title:'Other',sourceUrl:url},facts,'2026-10-27'),/identity mismatch/);
 assert.throws(()=>parse91(page(['Telugu']).replace('TVSeries','Movie'),'detail'),/not a series/);
});
test('91mobiles list parser reads actual cards and never treats the Telugu category as audio proof',async()=>{
 const {parse91}=await import('./src/ninetyone.mjs');
 const html='<div class="pro_item card_box"><h3><a href="/entertainment/example-season-2-series-12">Example : Season 2</a></h3><div class="imdb_box"><p>Hindi | 10 Oct 2026</p></div><div class="movi_det"><label>Top Cast</label><p>Actor One</p></div></div><div id="list-loadmore-btn" data-total-records="48" data-num-records="24"></div>';
 const p=parse91(html);assert.equal(p.totalRecords,48);assert.equal(p.rows[0].originalLanguageText,'Hindi');assert.equal(p.rows[0].ottReleaseDate,'2026-10-10');assert.equal(p.rows[0].languageText,undefined);assert.equal(p.rows[0].castText,'Actor One');
});
test('episode facts stay season-specific while sorting uses first-season premieres',async()=>{
 const checkedAt='2026-10-27T00:00:00Z',now=Date.parse(checkedAt),r={...row,title:'Example Season 2'};
 const meta={id:'tt12345',name:'Example',type:'series',countries:['india'],schemaVersion:4,year:'2020',releaseInfo:'2020-',cast:['Actor One'],directors:[],tmdbId:'12',seasons:[1,2,3],seasonLatestDates:{1:'2026-10-26',2:'2026-10-25',3:'2026-12-01'},checkedAt};
 const previous={searchCache:{example:{hits:[{id:meta.id,name:meta.name}],checkedAt}},metadataCache:{[meta.id]:meta},identities:{[meta.id]:{items:['Q12345'],languages:['Q1568'],countries:['Q668'],tmdbIds:['12'],checkedAt}}};
 const options={now,source:{rows:[r]},fetcher:async()=>{throw new Error('Unexpected fetch');}};
 let result=await refreshSeries(previous,options);assert.equal(result.series[0].latestAiredDate,'2026-10-25');
 const schedule={...row,title:'Example',season:2,sourceKey:'91mobiles',sourceName:'91mobiles',sourceUrl:'https://www.91mobiles.com/entertainment/example-series-12',languageText:'Hindi',lastAiredDate:'2026-10-26'};
 result=await refreshSeries(previous,{...options,source:{rows:[r,schedule]}});assert.equal(result.series[0].latestAiredDate,'2026-10-26');assert.equal(result.series[0].releaseListings.length,1);assert.notEqual(result.series[0].releaseListings[0].sourceName,'91mobiles');assert.equal(result.series[0].releaseListings[0].airDateSource,schedule.sourceUrl);
 result=await refreshSeries(previous,{...options,source:{rows:[{...r,title:'Example',genreText:'Series'}]}});assert.equal(result.series[0].latestAiredDate,'2026-10-10');
 result=await refreshSeries(previous,{...options,source:{rows:[{...r,title:'Example Season 3',lastAiredDate:'2026-12-01'}]}});assert.equal(result.series[0].latestAiredDate,'2026-10-10');
 const ordered=seriesCatalog({series:[{...result.series[0],id:'tt33333',name:'New release',firstSeasonReleaseDate:'2026-10-24',ottReleaseDate:'2026-10-24',latestAiredDate:'2026-10-24'},{...result.series[0],id:'tt44444',name:'Recent episode',firstSeasonReleaseDate:'2021-01-01',ottReleaseDate:'2026-01-01',latestAiredDate:'2026-10-26'}]});assert.equal(ordered.metas[0].name,'New release');
});
test('a failed 91mobiles request retains its factual snapshot and reports cached status',async()=>{
 const {discover91}=await import('./src/ninetyone.mjs');
 const previous={sourceSnapshots:{'91mobiles':{checkedAt:'2026-10-26T00:00:00Z',rows:[{...row,lastAiredDate:'2026-10-26'}]}}};
 const result=await discover91(previous,{now:Date.parse('2026-10-27T00:00:00Z'),fetcher:async()=>new Response('',{status:503})});
 assert.equal(result.fresh,false);assert.equal(result.status.state,'cached');assert.equal(result.rows.length,1);
});
test('91mobiles can update series while other publishers are unavailable',async()=>{
 const {discoverSeriesSources}=await import('./src/series-refresh.mjs');
 const url='https://www.91mobiles.com/entertainment/example-series-12';
 const card='<div class="pro_item card_box"><h3><a href="/entertainment/example-series-12">Example</a></h3><div class="imdb_box"><p>Hindi | 10 Oct 2026</p></div></div><div id="list-loadmore-btn" data-total-records="1" data-num-records="24"></div>';
 const facts={title:'Example',sourceUrl:url,originalLanguageText:'Hindi',castText:'Actor One',teluguPlatforms:['Netflix'],listedAudioLanguages:['Hindi','Telugu'],episodes:[{season:1,episode:1,releasedDate:'2026-10-10'}],checkedAt:'2026-10-27T00:00:00Z'};
 const result=await discoverSeriesSources({ninetyOneDetailCache:{[url]:facts}},{now:Date.parse(facts.checkedAt),fetcher:async u=>u.includes('list_ajax.php')?Response.json({response:card,total_records:1}):new Response('',{status:503})});
 assert.equal(result.rows.length,1);assert.equal(result.statuses.find(x=>x.key==='91mobiles').state,'ok');assert.equal(result.statuses.find(x=>x.key==='svteluguott-series').state,'unavailable');
});
test('91mobiles uses the canonical public page when pagination is unavailable and reports partial coverage',async()=>{
 const {discover91,NINETYONE}=await import('./src/ninetyone.mjs');
 const url='https://www.91mobiles.com/entertainment/example-series-12',checkedAt='2026-10-27T00:00:00Z';
 const card='<div class="pro_item card_box"><h3><a href="/entertainment/example-series-12">Example</a></h3><div class="imdb_box"><p>Hindi | 10 Oct 2026</p></div></div><div id="list-loadmore-btn" data-total-records="48" data-num-records="24"></div>';
 const facts={title:'Example',sourceUrl:url,originalLanguageText:'Hindi',castText:'Actor One',teluguPlatforms:['Netflix'],listedAudioLanguages:['Hindi','Telugu'],episodes:[{season:1,episode:1,releasedDate:'2026-10-10'}],checkedAt};
 const requests=[];
 const result=await discover91({ninetyOneDetailCache:{[url]:facts}},{now:Date.parse(checkedAt),fetcher:async u=>{requests.push(u);return u===NINETYONE.url?new Response(card):new Response('',{status:403});}});
 assert.equal(result.fresh,true);assert.equal(result.status.state,'partial');assert.equal(result.status.publicHtmlFallback,true);assert.equal(result.status.pagesFetched,1);assert.equal(result.status.pagesAvailable,2);assert.equal(result.rows.length,1);assert.equal(requests.length,2);assert.match(result.status.errors[0],/Pagination unavailable/);
});


test('first-season premieres keep older shows below new series despite new seasons or episodes',()=>{
 const fresh={...show,id:'tt33333',name:'Fresh series',firstSeasonReleaseDate:'2026-10-15',firstSeasonReleaseYear:'2026',releaseListings:[{...listing('2026-10-15',1),lastAiredDate:'2026-10-22'}]};
 const old={...show,id:'tt44444',name:'Long-running series',firstSeasonReleaseDate:'2021-01-29',firstSeasonReleaseYear:'2021',releaseListings:[{...listing('2026-10-30',7),lastAiredDate:'2026-10-30'}]};
 const merged=mergeSeriesListings([old,fresh]);
 assert.deepEqual(merged.map(x=>x.name),['Fresh series','Long-running series']);
 assert.equal(merged[1].ottReleaseDate,'2026-10-30');
 assert.match(merged[1].description,/First season release: 2021-01-29/);
 const updated=mergeSeriesListings([fresh,{...old,releaseListings:[...old.releaseListings,{...listing('2026-11-01',8),lastAiredDate:'2026-11-02'}]}]);
 assert.equal(updated[0].name,'Fresh series');
 const unknown={...show,id:'tt55555',name:'Unknown premiere',latestAiredDate:'2026-11-02',ottReleaseDate:'2026-11-01'};
 const yearOnly={...show,id:'tt66666',name:'Year only',firstSeasonReleaseYear:'2024',releaseListings:[listing('2026-10-30',4)]};
 const approximate=mergeSeriesListings([yearOnly])[0];
 assert.equal(approximate.firstSeasonReleasePrecision,'year');assert.match(approximate.description,/2024 \(exact date unavailable\)/);
 assert.deepEqual(seriesCatalog({series:[unknown,approximate,...updated]}).metas.map(x=>x.name),['Fresh series','Year only','Long-running series','Unknown premiere']);
});

test('refresh records season 1 episode 1 as the premiere when matching a later Telugu season',async()=>{
 const checkedAt='2026-10-30T00:00:00Z',now=Date.parse(checkedAt),id='tt12345';
 const previous={searchCache:{example:{hits:[{id,name:'Example'}],checkedAt}},identities:{[id]:{items:['Q123'],languages:['Q1568'],countries:['Q668'],tmdbIds:[],checkedAt}}};
 const result=await refreshSeries(previous,{now,source:{rows:[row]},fetcher:async url=>{
  assert.match(url,/\/meta\/series\/tt12345\.json$/);
  return Response.json({meta:{id,name:'Example',type:'series',country:'India',cast:['Actor One'],releaseInfo:'2020–',released:'2020-02-01T00:00:00Z',videos:[{season:1,episode:1,released:'2020-01-02T00:00:00Z'},{season:2,episode:1,released:'2026-10-10T00:00:00Z'}]}});
 }});
 assert.equal(result.series[0].firstSeasonReleaseDate,'2020-01-02');assert.equal(result.series[0].firstSeasonReleaseYear,'2020');
 assert.equal(result.series[0].ottReleaseDate,'2026-10-10');assert.equal(result.datePolicy,'first_season_release_desc');
});
