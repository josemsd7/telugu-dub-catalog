import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {manifest,handle,catalog} from './src/core.mjs';
import {seriesCatalog} from './src/series-core.mjs';
import {titleMeta} from './src/title-meta.mjs';
import {refreshTitleMetadata,exportTitleMetadata} from './metadata.mjs';
import {exportStatic} from './export.mjs';
import {exportSeries} from './export-series.mjs';

const movie={id:'tt12345',type:'movie',name:'Catalog movie',poster:'https://example.org/movie.jpg',genres:['Tamil'],platforms:['Netflix'],ottReleaseDate:'2026-10-20',description:'Technical publisher verification for movie.'};
const series={id:'tt23456',type:'series',name:'Catalog series',poster:'https://example.org/series.jpg',genres:['Hindi'],platforms:['Prime Video'],ottReleaseDate:'2026-10-22',description:'Technical publisher verification for series.'};
const rawMovie={id:movie.id,type:'movie',name:'Movie',description:'Movie plot',country:'India',cast:['Actor One'],streams:[{url:'https://example.org/play'}]};
const rawSeries={id:series.id,type:'series',name:'Series',description:'Series plot',videos:[{id:'tt23456:1:1',title:'Premiere',season:1,episode:1,released:'2026-01-01T00:00:00Z',streams:[{url:'https://example.org/play'}]},{id:'tt99999:1:1',title:'Wrong series',season:1,episode:1,released:'2026-01-01T00:00:00Z'}]};
const checkedAt='2026-10-30T00:00:00Z';
const cache={entries:{'movie/tt12345':{checkedAt,meta:rawMovie},'series/tt23456':{checkedAt,meta:rawSeries}}};

test('manifest advertises scoped metadata for its own movie and series IDs without streams',()=>{
 const info=manifest([movie],[series]);
 assert.deepEqual(info.resources,['catalog',{name:'meta',types:['movie'],idPrefixes:['tt12345']},{name:'meta',types:['series'],idPrefixes:['tt23456']}]);
 assert.equal(info.resources.some(x=>x==='stream'||x.name==='stream'),false);
});
test('metadata preserves catalog identity and episode IDs and excludes inline streams',()=>{
 assert.equal(titleMeta(movie,rawMovie).name,'Catalog movie');
 assert.equal(titleMeta(movie,rawMovie).description,'Movie plot');
 assert.equal(titleMeta(movie,rawMovie).streams,undefined);
 const meta=titleMeta(series,rawSeries);assert.equal(meta.description,'Series plot');assert.equal(meta.videos.length,1);assert.equal(meta.videos[0].id,'tt23456:1:1');assert.equal(meta.videos[0].streams,undefined);
 assert.throws(()=>titleMeta(movie,rawSeries),/identity mismatch/);
 assert.throws(()=>titleMeta(series,{...rawSeries,videos:[]}),/episode.*unavailable/);
});
test('cached details survive an upstream outage and missing identities cannot be published',async()=>{
 const now=Date.parse(checkedAt)+8*86400000;
 const fetcher=async()=>new Response('',{status:503});
 const result=await refreshTitleMetadata([movie,series],cache,{now,fetcher});
 assert.equal(Object.keys(result.entries).length,2);assert.equal(result.warnings.length,2);
 await assert.rejects(refreshTitleMetadata([series],{},{now,fetcher}),/complete title details/);
});
test('the exported add-on supplies metadata and series episode routes declared in its manifest',async()=>{
 const directory=await mkdtemp(join(tmpdir(),'telugu-meta-')),dest=pathToFileURL(directory+'/');
 try{
  await exportStatic({checkedAt,movies:[movie]},dest,cache);await exportSeries({checkedAt,series:[series]},dest,cache);
  await exportTitleMetadata([movie,series],cache,dest);
  const info=JSON.parse(await readFile(join(directory,'manifest.json'),'utf8'));
  assert.ok(info.resources.some(r=>r.name==='meta'&&r.types.includes('movie')&&r.idPrefixes.includes(movie.id)));
  assert.ok(info.resources.some(r=>r.name==='meta'&&r.types.includes('series')&&r.idPrefixes.includes(series.id)));
  const detail=JSON.parse(await readFile(join(directory,'meta/series/tt23456.json'),'utf8'));
  assert.equal(detail.meta.id,series.id);assert.equal(detail.meta.description,'Series plot');assert.equal(detail.meta.videos[0].id,'tt23456:1:1');
  const movieDetail=JSON.parse(await readFile(join(directory,'meta/movie/tt12345.json'),'utf8')).meta;
  assert.equal(movieDetail.description,'Movie plot');
  for(const path of ['catalog/movie/telugu-dubbed.json','catalog/movie/telugu-dubbed/skip=0.json'])assert.equal(JSON.parse(await readFile(join(directory,path),'utf8')).metas[0].description,movieDetail.description);
  for(const path of ['catalog/series/telugu-dubbed-series.json','catalog/series/telugu-dubbed-series/skip=0.json'])assert.equal(JSON.parse(await readFile(join(directory,path),'utf8')).metas[0].description,detail.meta.description);
  const coverage=JSON.parse(await readFile(join(directory,'series/coverage.json'),'utf8'));
  assert.equal(coverage.accepted[0].description,series.description);
  assert.equal(JSON.parse(await readFile(join(directory,'meta/movie/tt12345.json'),'utf8')).meta.id,movie.id);
 }finally{await rm(directory,{recursive:true,force:true});}
});
test('local metadata routes are type-scoped and do not fetch unknown titles',async()=>{
 const token='abcdefghijklmnopqrstuvwxyz123456',store={get:async()=>({checkedAt,movies:[movie]}),getSeries:async()=>({checkedAt,series:[series]}),getDetails:async()=>cache};
 const request=path=>handle(new Request('https://example.org/'+token+path),{ADDON_TOKEN:token},store,{fetcher:async()=>{throw Error('Unexpected fetch');}});
 const info=await (await request('/manifest.json')).json();assert.ok(info.resources.some(x=>x.name==='meta'));
 assert.equal((await (await request('/meta/movie/tt12345.json')).json()).meta.id,movie.id);
 assert.equal((await (await request('/catalog/movie/telugu-dubbed.json')).json()).metas[0].description,'Movie plot');
 assert.equal((await (await request('/catalog/series/telugu-dubbed-series/skip=0.json')).json()).metas[0].description,'Series plot');
 assert.equal((await (await request('/meta/series/tt23456.json')).json()).meta.videos.length,1);
 assert.equal((await request('/meta/movie/tt23456.json')).status,404);
 assert.equal((await request('/meta/series/tt99999.json')).status,404);
 assert.equal((await request('/stream/movie/tt12345.json')).status,404);
});


test('confirmed Scene details stay publishable even when the metadata provider returns a wrong match',async()=>{
 const item={id:'tt38192494',type:'movie',name:'Scene',canonicalName:'Scene',releaseInfo:'2026',ottReleaseDate:'2026-12-04',genres:['Tamil']};
 const result=await refreshTitleMetadata([item],{},{now:Date.parse('2026-12-05T20:00:00Z'),fetcher:async()=>Response.json({meta:{id:item.id,type:'movie',name:'Scene',releaseInfo:'2026',cast:['Wrong Name']}})});
 const details=result.entries['movie/'+item.id].meta;
 assert.deepEqual(details.cast,['Suriya','Nazriya Nazim','Naslen']);
 assert.equal(details.country,'India');
});

test('display synopsis accepts only exact title metadata and falls back to short reported OTT facts',()=>{
 const movieFallback='Telugu OTT release reported on 2026-10-20 — Netflix.';
 const seriesFallback='Telugu season release reported on 2026-10-22 — Prime Video.';
 assert.equal(catalog({movies:[movie]}).metas[0].description,movieFallback);
 assert.equal(seriesCatalog({series:[series]}).metas[0].description,seriesFallback);
 assert.equal(titleMeta(movie,{...rawMovie,description:'   '}).description,movieFallback);
 assert.equal(titleMeta(series,{...rawSeries,description:null}).description,seriesFallback);
 const wrong={entries:{'movie/tt12345':{meta:{...rawMovie,id:'tt99999',description:'Wrong plot'}}}};
 assert.equal(catalog({movies:[movie]},'',wrong).metas[0].description,movieFallback);
 const wrongType={entries:{'series/tt23456':{meta:{...rawSeries,type:'movie'}}}};
 assert.equal(seriesCatalog({series:[series]},'',wrongType).metas[0].description,seriesFallback);
 assert.equal(titleMeta(movie,{...rawMovie,imdb_id:'tt99999'}).description,movieFallback);
 assert.equal(titleMeta({...movie,ottReleaseDate:undefined,platforms:[]},{...rawMovie,description:''}).description,'Plot synopsis unavailable.');
 assert.equal(movie.description,'Technical publisher verification for movie.');
 assert.equal(series.description,'Technical publisher verification for series.');
});

test('IMDb ratings use matching cached metadata in movie and series previews and detail routes',async()=>{
 const ratedMovie={...rawMovie,imdb_id:movie.id,imdbRating:'7.4'};
 const ratedSeries={...rawSeries,imdbRating:8.1};
 const ratings={entries:{'movie/tt12345':{checkedAt,meta:ratedMovie},'series/tt23456':{checkedAt,meta:ratedSeries}}};
 const m={checkedAt,movies:[movie]},s={checkedAt,series:[series]};
 assert.equal(catalog(m,'',ratings).metas[0].imdbRating,'7.4');
 assert.equal(seriesCatalog(s,'',ratings).metas[0].imdbRating,'8.1');
 assert.equal(titleMeta(movie,ratedMovie).imdbRating,'7.4');
 assert.equal(titleMeta(series,ratedSeries).imdbRating,'8.1');
 const directory=await mkdtemp(join(tmpdir(),'telugu-ratings-')),dest=pathToFileURL(directory+'/');
 try{
  await exportStatic(m,dest,ratings);await exportSeries(s,dest,ratings);await exportTitleMetadata([movie,series],ratings,dest);
  for(const [type,id,cat,value] of [['movie',movie.id,'telugu-dubbed','7.4'],['series',series.id,'telugu-dubbed-series','8.1']]){
   for(const p of [`catalog/${type}/${cat}.json`,`catalog/${type}/${cat}/skip=0.json`])assert.equal(JSON.parse(await readFile(join(directory,p),'utf8')).metas[0].imdbRating,value);
   assert.equal(JSON.parse(await readFile(join(directory,`meta/${type}/${id}.json`),'utf8')).meta.imdbRating,value);
  }
 }finally{await rm(directory,{recursive:true,force:true});}
 const token='abcdefghijklmnopqrstuvwxyz123456',store={get:async()=>m,getSeries:async()=>s,getDetails:async()=>ratings};
 const request=async path=>(await handle(new Request('https://example.org/'+token+path),{ADDON_TOKEN:token},store)).json();
 assert.equal((await request('/catalog/movie/telugu-dubbed.json')).metas[0].imdbRating,'7.4');
 assert.equal((await request('/catalog/series/telugu-dubbed-series/skip=0.json')).metas[0].imdbRating,'8.1');
 assert.equal((await request('/meta/movie/tt12345.json')).meta.imdbRating,'7.4');
 assert.equal((await request('/meta/series/tt23456.json')).meta.imdbRating,'8.1');
});

test('IMDb rating is omitted when missing, unverified, malformed, or outside the 1–10 scale',()=>{
 const data={movies:[{...movie,imdbRating:'9.9'}]};
 assert.equal(catalog(data).metas[0].imdbRating,undefined);
 for(const imdbRating of [undefined,null,'',0,'0.0','N/A','7.2/10','NaN',Infinity,'10.1',-2,{},true]){
  const raw={...rawMovie,imdbRating};
  assert.equal(titleMeta(movie,raw).imdbRating,undefined);
  assert.equal(catalog(data,'',{entries:{'movie/tt12345':{meta:raw}}}).metas[0].imdbRating,undefined);
 }
 for(const raw of [{...rawMovie,id:'tt99999',imdbRating:'9.0'},{...rawMovie,type:'series',imdbRating:'9.0'},{...rawMovie,imdb_id:'tt99999',imdbRating:'9.0'}]){
  assert.equal(catalog(data,'',{entries:{'movie/tt12345':{meta:raw}}}).metas[0].imdbRating,undefined);
 }
 assert.equal(titleMeta(movie,{...rawMovie,imdb_id:'tt99999',imdbRating:'9.0'}).imdbRating,undefined);
 assert.equal(seriesCatalog({series:[series]},'',{entries:{'series/tt23456':{meta:{...rawSeries,imdbRating:'N/A'}}}}).metas[0].imdbRating,undefined);
 assert.equal(titleMeta(series,{...rawSeries,imdbRating:10}).imdbRating,'10');
});

test('ratings retain verified prior cache on temporary failure but use fresh valid scores',async()=>{
 const now=Date.parse(checkedAt)+8*86400000;
 const rated={entries:{'movie/tt12345':{checkedAt,meta:{...rawMovie,imdbRating:'7.4'}}}};
 const failed=await refreshTitleMetadata([movie],rated,{now,fetcher:async()=>new Response('',{status:503})});
 assert.equal(failed.entries['movie/tt12345'].meta.imdbRating,'7.4');
 const fresh=await refreshTitleMetadata([movie],rated,{now,fetcher:async()=>Response.json({meta:{...rawMovie,imdbRating:'7.5'}})});
 assert.equal(fresh.entries['movie/tt12345'].meta.imdbRating,'7.5');
 const missing=await refreshTitleMetadata([movie],rated,{now,fetcher:async()=>Response.json({meta:{...rawMovie,imdbRating:''}})});
 assert.equal(titleMeta(movie,missing.entries['movie/tt12345'].meta).imdbRating,undefined);
 const scene={id:'tt38192494',type:'movie',name:'Scene',canonicalName:'Scene',releaseInfo:'2026',ottReleaseDate:'2026-12-04',genres:['Tamil']};
 const prior={entries:{'movie/tt38192494':{checkedAt,meta:{id:scene.id,type:scene.type,imdbRating:'7.1'}}}};
 const sceneFailed=await refreshTitleMetadata([scene],prior,{now,fetcher:async()=>new Response('',{status:503})});
 assert.equal(sceneFailed.entries['movie/tt38192494'].meta.imdbRating,'7.1');
});


// Each reviewed record must survive the presentation path used by Stremio/Nuvio.
import {REVIEWED_PLOTS} from './src/reviewed-plots.mjs';
import {synopsisForItem,reviewedSynopsis} from './src/synopsis.mjs';

test('reviewed synopsis fallback is scoped to exact accepted ID, type, title and catalog year; valid upstream plots win',()=>{
  assert.equal(REVIEWED_PLOTS.length,15);
  assert.equal(new Set(REVIEWED_PLOTS.map(r=>r.type+'/'+r.id)).size,15);
  for(const row of REVIEWED_PLOTS){
    assert.match(row.id,/^tt\d+$/);
    assert.match(row.sourceUrl,/^https:\/\//);
    assert.ok(row.cast.length>=2);
    for(const year of row.catalogYears){
      const item={id:row.id,type:row.type,name:row.title,releaseInfo:year,ottReleaseDate:'2026-10-23',platforms:['Netflix']};
      const raw={id:row.id,type:row.type,description:'  '};
      assert.equal(reviewedSynopsis(item),row.synopsis);
      assert.equal(synopsisForItem(item,raw),row.synopsis);
      assert.equal(titleMeta(item,raw).description,row.synopsis);
      assert.equal(catalog({movies:[item]}).metas[0].description,row.synopsis);
      assert.equal(synopsisForItem(item,{...raw,description:'Current exact-ID plot'}),'Current exact-ID plot');
      assert.equal(synopsisForItem(item,{...raw,imdb_id:'tt99999',description:'Wrong film'}),row.synopsis);
      for(const mismatch of [{id:'tt99999'},{type:'series'},{name:'Other film'},{releaseInfo:'1968'}])assert.equal(reviewedSynopsis({...item,...mismatch}),'');
    }
  }
});

test('a later blank exact-ID upstream description retains the prior verified plot',async()=>{
  const now=Date.parse(checkedAt)+8*86400000;
  const result=await refreshTitleMetadata([movie],cache,{now,fetcher:async()=>Response.json({meta:{...rawMovie,description:''}})});
  assert.equal(result.entries['movie/'+movie.id].meta.description,rawMovie.description);
  const fresh=await refreshTitleMetadata([movie],cache,{now,fetcher:async()=>Response.json({meta:{...rawMovie,description:'A fresh exact plot'}})});
  assert.equal(fresh.entries['movie/'+movie.id].meta.description,'A fresh exact plot');
});
