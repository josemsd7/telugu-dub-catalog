import test from 'node:test';
import assert from 'node:assert/strict';
import {releaseCheck,normalizedEpisodes,correctYear} from './src/release-checks.mjs';
import {titleScore} from './src/source-refresh.mjs';

test('late Telugu releases require independent evidence for the exact ID, year, date and platform',()=>{
  const row={ottReleaseDate:'2026-01-07',platforms:['Aha','Other'],sourceUrl:'https://trendraja.in/releases'};
  const meta={id:'tt7892066',year:'2024'};
  const proof=releaseCheck(row,meta);
  assert.deepEqual(proof.platforms,['Aha']);
  assert.match(proof.verificationUrl,/123telugu/);
  for(const change of [{ottReleaseDate:'2026-01-08'},{platforms:['Netflix']},{sourceUrl:proof.verificationUrl},{sourceUrl:'https://123telugu.com/other'}]){
    assert.equal(releaseCheck({...row,...change},meta).reason,'older_film_relisted_as_new');
  }
  assert.ok(releaseCheck(row,{...meta,id:'tt123456'}).reason);
  assert.ok(releaseCheck(row,{...meta,year:'1995'}).reason);
  assert.ok(releaseCheck(row,{id:meta.id}).reason);
  assert.deepEqual(releaseCheck(row,{year:'2025'}),{});
});
test('keep editions distinct while allowing equivalent subtitles',()=>{
  for(const [a,b] of [['Devara','Devara 2'],['Sapta Sagaradaache Ello - Side B','Saptha Sagaradaache Ello - Side A'],['Baahubali: The Torch Bearer','Baahubali: The Epic']])assert.equal(titleScore(a,b),0);
  assert.ok(titleScore('HIT: The Third Case','HIT: The Third Case'));
});
test('correct stale film years only for the matching cast and remove conflicting timestamps',()=>{
  const m={id:'tt8142672',year:'2020',released:'2020-01-01',cast:['Jayasurya']};
  assert.equal(correctYear(m).year,'2026');
  assert.equal(correctYear(m).released,null);
  assert.equal(correctYear({...m,cast:[]}).year,'2020');
});
test('both episode schemas resolve to one ID and foreign IDs are ignored',()=>{
  const v={season:1,number:2,firstAired:'2026-10-01'};
  const out=normalizedEpisodes('tt12345',[v,{season:1,episode:2,released:v.firstAired},{...v,id:'tt99999:1:3',number:3}]);
  assert.deepEqual(out.map(x=>[x.id,x.episode,x.released]),[['tt12345:1:2',2,v.firstAired]]);
});
