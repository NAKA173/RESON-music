import assert from "node:assert/strict";
import test from "node:test";
import { dmPermission, isMinor, splitPoints } from "../lib/rules.ts";
import { audioResponse, waveDuration } from "../lib/media.ts";
import { demoWave } from "../lib/demo-audio.ts";

test("個人ごとの再生時間に比例し、端数と未再生は基金に残る",()=>{
  const result=splitPoints({a:180000,b:108000,c:72000});
  assert.deepEqual(result.lines.map(item=>item.amount),[262,157,104]);
  assert.equal(result.fund,1);
  assert.equal(splitPoints({}).fund,524);
});
test("年齢判定は日本時間で18歳になる日を扱う",()=>{
  assert.equal(isMinor("2008-12-12",new Date("2026-12-11T14:59:59Z")),true);
  assert.equal(isMinor("2008-12-12",new Date("2026-12-11T15:00:00Z")),false);
  assert.equal(isMinor("2008-02-30"),true);
});
test("未成年へのリスナーDMを拒み、アーティスト間でもブロックを優先する",()=>{
  const request={fromRole:"listener",toRole:"artist",fromMinor:false,toMinor:true,mutual:true,listenerAllowed:true,blocked:false} as const;
  assert.equal(dmPermission(request),false);
  assert.equal(dmPermission({...request,fromRole:"artist"}),true);
  assert.equal(dmPermission({...request,fromRole:"artist",blocked:true}),false);
});
test("WAVの実データから秒数を取り、ブラウザーのRange要求に応える",async()=>{
  const wave=demoWave(33,0);
  assert.equal(waveDuration(wave),33);
  assert.throws(()=>waveDuration(wave.subarray(0,100)));
  const response=audioResponse(wave,new Request("http://localhost",{headers:{Range:"bytes=0-43"}}));
  assert.equal(response.status,206);
  assert.equal((await response.arrayBuffer()).byteLength,44);
  assert.equal(audioResponse(wave,new Request("http://localhost",{headers:{Range:"bytes=9999999-"}})).status,416);
});
