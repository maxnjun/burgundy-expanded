import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {beforeSecondColorBonus,completionReady,completionAction} from '../fixtures/estate-bonuses';
import {choose,mount,placed,roundtrip,startPhase,step} from '../fixtures/shields';
import {directActions} from '../../src/game/direct-actions';
import {finalScore} from '../../src/game/core';
import {shieldSevenForecast} from '../../src/game/core/phases';
import {applyCoreAction} from '../../src/game/core/engine';
import {beginHistory,recordTurnAction,undoTurn} from '../../src/game/turn-history';
import {restoreTurnHistory,serializeTurnHistory} from '../../src/game/turn-history-cache';
import {createActionLog,readActionLog} from '../../src/game/action-log';
import {scoreRows} from '../../src/game/score-summary';
import {chooseComputerAction} from '../../src/game/computer';
import {shieldComputerValue} from '../../src/game/computer-shields';
import {RoomStore} from '../../src/server/rooms';
import type {GameState,Tile,TileType} from '../../src/game/types';

const shieldSevenEntry=(game:GameState,playerId='seat-1')=>game.scoreLedger[playerId].find(e=>e.id===`final:${playerId}:shield-7-color-bonuses`);
const lastPhase=(game:GameState):GameState=>({...game,turn:{...game.turn,phase:'E'},market:{...game.market,phaseGoods:{A:[],B:[],C:[],D:[],E:[]}}});

test('shield 7 adds all held colour bonus points only at settlement, and monastery 26 counts physical tiles',()=>{
 const earned=beforeSecondColorBonus(),before=placed(mount(earned,7),0,{type:'monastery',number:26,back:'matching-color'} as Tile);
 assert.equal(shieldSevenForecast(earned),undefined);
 assert.equal(shieldComputerValue(before,before.players[0],7)-shieldComputerValue(before,earned.players[1],7),5);
 const action=completionAction(before),completed=step(before,action),player=completed.players[0];
 assert.deepEqual(player.bonuses.map(tile=>tile.points),[5,5]);
 assert.deepEqual(completed.scoreLedger[player.id].filter(e=>e.category==='color-bonus').map(e=>e.points),[5,5]);
 assert.equal(shieldSevenEntry(completed),undefined);
 const forecast=finalScore(completed,player);assert.ok(forecast.ok);
 assert.deepEqual(shieldSevenForecast(completed),{playerId:player.id,total:forecast.value.total});
 assert.deepEqual(scoreRows(forecast.value).final.filter(row=>row.id.includes('shield-7')).map(row=>[row.label,row.points]),[['방패 7',8],['7번 방패 · 색상 완성 보너스 추가 승점',10]]);
 assert.equal(forecast.value.finalAdditions.find(e=>e.id.endsWith('monastery-26'))?.points,6);

 const history=recordTurnAction(beginHistory(before,[],true),before,completed,action,[],[]);
 const restored=restoreTurnHistory(serializeTurnHistory(completed,[],history),roundtrip(completed),[]);
 assert.deepEqual(undoTurn(restored,completed,'action')?.snapshot.game,before);

 const upkeep=startPhase(lastPhase(completed)),advance={type:'advance-phase',playerId:'seat-1'} as const;
 const ai=chooseComputerAction(upkeep,'seat-1');assert.ok(ai.ok&&ai.value.type==='resolve-choice');
 assert.equal(ai.value.optionId,'pay:7:silver');
 const paid=roundtrip(step(upkeep,ai.value)),finished=step(paid,advance);
 assert.equal(shieldSevenEntry(finished)?.points,10);
 assert.equal(finished.scoreLedger[player.id].filter(e=>e.id===shieldSevenEntry(finished)!.id).length,1);
 assert.match(readActionLog(createActionLog(paid,finished,advance)).text,/7번 방패 · 색상 완성 보너스 추가 승점 \+10점/);
 assert.deepEqual(roundtrip(finished),finished);
 assert.equal(applyCoreAction(finished,advance).ok,false);

 const lost=choose(upkeep,o=>o.id==='remove:7');
 assert.equal(shieldSevenForecast(lost),undefined);
 const without=step(lost,advance);
 assert.equal(shieldSevenEntry(without),undefined);
 assert.ok(!without.finalScores![0].finalAdditions.some(e=>e.id.endsWith(':shield-7')));
 assert.equal(without.finalScores![0].finalAdditions.find(e=>e.id.endsWith('monastery-26'))?.points,6);
});

test('old in-progress saves and Undo snapshots normalize an already doubled claim once',()=>{
 const before=mount(beforeSecondColorBonus(),7),action=completionAction(before),after=step(before,action);
 const legacy={...after,players:after.players.map((p,i)=>i===0?{...p,victoryPoints:p.victoryPoints+5}:p),scoreLedger:{...after.scoreLedger,'seat-1':after.scoreLedger['seat-1'].map(e=>e.category==='color-bonus'&&e.id!=='fixture:ship:bonus'?{...e,points:10}:e)}};
 const loaded=roundtrip(legacy);
 assert.deepEqual(loaded,after);
 assert.deepEqual(roundtrip(loaded),loaded);
 const history=recordTurnAction(beginHistory(before,[],true),before,legacy,action,[],[]);
 assert.deepEqual(undoTurn(restoreTurnHistory(serializeTurnHistory(legacy,[],history),loaded,[]),loaded,'action')?.snapshot.game,before);
});

for(const count of [2,3,4])test(`${count}p completion first/second awards, exhaustion, score once, save and undo`,()=>{
 let game=completionReady(count);assert.equal(game.market.bonusTiles.length,12);
 for(let index=0;index<count;index++){
  const before=game,action=completionAction(game),player=game.players[index];
  game=step(game,action);
  const bonus=game.players[index].bonuses.find(b=>b.color==='mine');
  if(index<2){assert.equal(bonus?.points,count+(index===0?3:0));assert.equal(bonus?.rank,index===0?'first':'second');}
  else assert.equal(bonus,undefined);
  const award=game.scoreLedger[player.id].filter(e=>e.category==='color-bonus');
  assert.equal(award.reduce((n,e)=>n+e.points,0),bonus?.points??0);
  assert.equal(game.market.bonusTiles.filter(b=>b.color==='mine').length,Math.max(0,1-index));
  assert.deepEqual(roundtrip(game).players[index].bonuses,game.players[index].bonuses);
  const history=recordTurnAction(beginHistory(before,[],true),before,game,action,[],[]);
  for(const kind of ['turn','action'] as const)assert.deepEqual(undoTurn(history,game,kind)!.snapshot.game,before);
  const final=finalScore(game,game.players[index]);assert.ok(final.ok);
  assert.equal(final.value.earnedTotal,game.players[index].victoryPoints);
  assert.ok(!final.value.finalAdditions.some(e=>e.category==='color-bonus'));
  const worker=directActions(game,player.id).find(a=>a.type==='use-die'&&a.intent.kind==='take-workers');assert.ok(worker);
  game=step(game,worker);game=step(game,{type:'end-turn',playerId:player.id});
 }
});

for(const color of ['castle','mine','ship','livestock','building','monastery'] as TileType[])test(`${color} completion preserves correct color and claims one first tile`,()=>{
 const before=completionReady(2,color),game=step(before,completionAction(before));
 assert.equal(game.players[0].bonuses.filter(b=>b.color===color).length,1);
 assert.equal(game.players[0].bonuses.find(b=>b.color===color)!.points,5);
 assert.deepEqual(game.market.bonusTiles.filter(b=>b.color===color).map(b=>b.rank),['second']);
});

test('online bonus claim commits once, both seats recover after restart and server undo restores pool',async()=>{
 const directory=await mkdtemp(join(tmpdir(),'estate-bonus-room-')),store=new RoomStore(directory);
 const a=await store.create('보상A'),b=await store.joinRoom(a.id,'보상B'),path=join(directory,`${a.id}.json`);
 const room=JSON.parse(await readFile(path,'utf8')),game=mount(beforeSecondColorBonus(),7);
 room.game=game;room.history=beginHistory(game,[],true);await writeFile(path,JSON.stringify(room));
 const action=completionAction(game),results=await Promise.allSettled([store.act(a.id,a.token,game.revision,action),store.act(a.id,a.token,game.revision,action)]);
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
 const restarted=new RoomStore(directory),first=await restarted.view(a.id,a.token),peer=await restarted.view(a.id,b.token);
 assert.deepEqual(peer.players.map(p=>p.bonuses),first.players.map(p=>p.bonuses));
 assert.deepEqual(peer.commonBoard.bonusTiles,first.commonBoard.bonusTiles);
 assert.equal(first.players[0].bonuses.find(b=>b.color==='mine')?.points,5);
 assert.deepEqual(peer.shieldForecast,first.shieldForecast);
 assert.equal(first.shieldForecast?.playerId,'seat-1');
 await assert.rejects(restarted.act(a.id,b.token,first.revision,{type:'undo-action',playerId:'seat-1'}));
 const restored=await restarted.act(a.id,a.token,first.revision,{type:'undo-action',playerId:'seat-1'});
 assert.deepEqual(restored.players[0].bonuses,game.players[0].bonuses);
 assert.deepEqual(restored.commonBoard.bonusTiles,game.market.bonusTiles);
 assert.equal(restored.players[0].victoryPoints,game.players[0].victoryPoints);
 assert.equal(first.shieldForecast!.total-restored.shieldForecast!.total,first.players[0].victoryPoints-restored.players[0].victoryPoints+5);

 room.game=startPhase(lastPhase(step(game,action)));room.history=undefined;
 await writeFile(path,JSON.stringify(room));
 const player=await restarted.view(a.id,a.token),pay=player.actions.find(x=>x.action.type==='resolve-choice'&&x.action.optionId==='pay:7:silver')!.action;
 const afterPay=await restarted.act(a.id,a.token,player.revision,pay);
 const finished=await new RoomStore(directory).view(a.id,b.token);
 assert.equal(finished.status,'finished');
 assert.deepEqual(finished.finalScores,afterPay.finalScores);
 assert.ok(finished.finalScores![0].finalAdditions.some(e=>e.id.endsWith(':shield-7-color-bonuses')&&e.points===10));
 assert.equal(finished.shieldForecast,undefined);
 assert.equal(finished.logs.filter(record=>readActionLog(record).text.includes('7번 방패 · 색상 완성 보너스 추가 승점 +10점')).length,1);
});
