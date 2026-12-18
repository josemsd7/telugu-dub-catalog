import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {releaseCheck} from './src/release-checks.mjs';
import {seriesReleaseDate} from './src/series-order.mjs';
import {indiaDate} from './src/release-time.mjs';

const originals=process.argv[2]==='original';
const seen=new Set();
for(const [file,key,type] of [['catalog','movies','movie'],['series','series','series']]){
  const data=JSON.parse(readFileSync(new URL('./data/'+file+'.json',import.meta.url)));
  const today=indiaDate(data.checkedAt);
  let previous=today;
  assert.ok(data[key].length);
  for(const item of data[key]){
    const label=type+' '+item.id+' '+item.name;
    assert.ok(/^tt\d+$/.test(item.id)&&!seen.has(item.id)&&item.type===type,label);
    seen.add(item.id);
    assert.ok(item.originalLanguageIds.length&&item.originalLanguageIds.includes('Q8097')===originals,label);
    assert.ok(item.ottReleaseDate&&item.ottReleaseDate<=today,label);
    const date=type==='movie'?item.ottReleaseDate:seriesReleaseDate(item);
    assert.ok(date<=previous,label+' out of order or upcoming');
    previous=date;
    if(type==='movie'){
      assert.equal(item.ottReleaseDate,item.releaseListings.map(x=>x.ottReleaseDate).sort()[0],label);
      for(const row of item.releaseListings){
        const proof=releaseCheck(row,{id:item.id,year:item.releaseInfo});
        assert.ok(!proof.reason,label+' '+proof.reason);
        if(proof.verificationUrl){
          assert.equal(row.verificationUrl,proof.verificationUrl,label);
          assert.deepEqual(row.platforms,proof.platforms,label);
        }
      }
    }
  }
  console.log('Validated',data[key].length,key);
}
