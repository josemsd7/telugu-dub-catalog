import test from 'node:test';
import assert from 'node:assert/strict';
import {weekly,parseWeekly,addWeekly} from './src/weekly.mjs';
import {releaseCheck} from './src/release-checks.mjs';
const now=Date.parse('2026-12-18T01:00:00Z');
const [hits,cine,desk,sv,shows]=weekly;
const parse=(s,h)=>parseWeekly(h,s,now).rows;
function card(name='Test Movie',kind='Movie',lang='Telugu Dubbed'){
  const title='title/test-release/';
  const item={'@type':kind==='Series'?'TVSeries':'Movie',name,inLanguage:'te',datePublished:'2026-12-18',url:hits.url+title,actor:[{name:'Actor One'}]};
  const data={'@type':'ItemList',name:'Telugu OTT releases this week',itemListElement:[{item}]};
  return '<script type="application/ld+json">'+JSON.stringify(data)+'</script><article class="card"><a data-platform="Netflix"><span class="status-badge now">Streaming now</span></a><h3 class="card-title"><a href="'+title+'">'+name+'</a></h3><span class="tag">'+kind+'</span><span class="tag">'+lang+'</span><span class="meta">Netflix · Dec 18</span></article>';
}
test('OTT Hits reconciles the card with structured identity, genre, audio and IST date',()=>{
  const html=card();
  assert.equal(parse(hits,html)[0].castText,'Actor One');
  assert.equal(parse(hits,card('Example','Series','Telugu'))[0].genreText,'Series');
  assert.equal(parseWeekly(html,hits,Date.parse('2026-12-17T18:29:59Z')).rows.length,0);
  for(const bad of [html.replace('Dec 18','Dec 19'),html.replace('Streaming now','Coming soon'),html.replace('Telugu Dubbed','Telugu subtitles'),html.replace('Test Movie','Other Movie'),html.replace('Netflix ·','Aha ·'),html.replace('inLanguage":"te','inLanguage":"hi')])assert.deepEqual(parse(hits,bad),[]);
});
test('Cinebuds requires dated Telugu language evidence and a known platform',()=>{
  const html='<title>Telugu Movies OTT Release Dates</title><table id="tablepress-1"><th>Movie</th><th>Digital Streaming Rights</th><th>Digital Streaming Date</th><tr><td>Scene (Telugu)</td><td>Netflix</td><td>04 Dec 2026</td></tr></table>';
  assert.equal(parse(cine,html)[0].title,'Scene');
  for(const bad of [html.replace('(Telugu)',''),html.replace('Netflix','TBA'),html.replace('04 Dec','31 Feb'),html.replace('04 Dec','20 Dec')])assert.deepEqual(parse(cine,bad),[]);
});
test('Tollywood Desk observation dates never become release dates',()=>{
 const html='<a href="/ott/telugu-dubbed/scene/">04 Dec 2026 Scene Tamil film · Telugu on Netflix Reported date</a>';
 assert.equal(parse(desk,html)[0].languageText,'Tamil to Telugu');
 assert.deepEqual(parse(desk,html.replace('Reported date','On listing')),[]);
 assert.deepEqual(parse(desk,html.replace('Reported date','· reported streaming by this date Reported streaming')),[]);
});
test('SV movie and series cards must identify Telugu availability',()=>{
 const html='<a href="/movie/scene">Scene (Tamil film - TeluguDub) Netflix - 04 Dec 2026</a>';
 assert.equal(parse(sv,html)[0].title,'Scene');
 assert.deepEqual(parse(sv,html.replace('TeluguDub','Telugu subs')),[]);
 const show='<a href="/show/akka">Netflix Out Now View Details 30 Oct 2026 Hindi drama. Akka (Hindi Series - Telugu Dub)30 Oct 2026</a>';
 assert.equal(parse(shows,show)[0].title,'Akka');
 assert.deepEqual(parse(shows,show.replace('Out Now','Coming Soon')),[]);
});
test('first activation requires independent event overlap, caches only valid rows and preserves the older film gate',async()=>{
 const opts={type:'movie',now,sources:[hits],fetcher:async()=>new Response(card())};
 const base=()=>({rows:[],statuses:[],snapshots:{}});
 const empty=await addWeekly(base(),{},opts);
 assert.equal(empty.rows.length,0);
 const known={...base(),rows:parse(hits,card()).map(r=>({...r,sourceUrl:'https://other.example/film'}))};
 const first=await addWeekly(known,{},opts);
 assert.equal(first.statuses[0].state,'ok');
 assert.equal(first.snapshots.otthits.rows.length,1);
 assert.ok(releaseCheck(first.rows[1],{year:'1995',id:'tt0000001'}).reason);
 const cached=await addWeekly(base(),{sourceSnapshots:first.snapshots},{...opts,fetcher:async()=>new Response('',{status:429})});
 assert.equal(cached.statuses[0].state,'cached');
 assert.equal(cached.rows.length,1);
 const unavailable=await addWeekly(base(),{},{...opts,fetcher:async()=>new Response('Challenge',{status:403})});
 assert.equal(unavailable.rows.length,0);
});
test('series discovery loads the weekly series adapter independently of table source keys',async()=>{
  const {discoverSources}=await import('./src/discovery.mjs');
  const html=card('Demo Show','Series','Telugu');
  const known=parse(hits,html)[0];
  const result=await discoverSources({}, {now,sources:[{key:'sacnilk-series',name:'Sacnilk',url:'https://example.com'}],
    parsePage:()=>({rows:[{...known,sourceUrl:'https://example.com/series'}]}),
    fetcher:async url=>new Response(url===hits.url?html:'')});
  assert.equal(result.snapshots.otthits.rows[0].title,'Demo Show');
  assert.equal(result.rows.length,2);
});
