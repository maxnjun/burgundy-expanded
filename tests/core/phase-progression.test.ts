import assert from 'node:assert/strict';
import {test} from 'node:test';
import {applyCoreAction, checkCoreGameEnd, orderedPlayers} from '../../src/game/core';
import {automaticAction, directActions, isAutomaticEffect} from '../../src/game/direct-actions';
import {chooseComputerAction} from '../../src/game/computer';
import {shieldLayout} from '../../src/game/shields';
import {beginHistory, recordTurnAction, undoTurn} from '../../src/game/turn-history';
import type {GameState} from '../../src/game/types';
import {boundary, mount, placed, roundtrip, setup, step} from '../fixtures/shields';

const automatic = (game:GameState) => automaticAction(game,directActions(game,game.turn.activePlayerId??orderedPlayers(game)[0]));
const advance = (game:GameState) => ({type:'advance-phase' as const,playerId:orderedPlayers(game)[0]});
function keepBlack(game:GameState,keep:readonly string[]):GameState {
  return {...game,market:{...game.market,blackDepot:game.market.blackDepot.map(id=>id&&keep.includes(id)?id:null),
    removedTileIds:[...game.market.removedTileIds,...game.market.blackDepot.filter((id):id is string=>!!id&&!keep.includes(id))]}};
}

for(const count of [2,3,4])test(`empty shield 15 auto-skips once and waits for upkeep and the next round leader (${count}p)`,()=>{
  const last=boundary(keepBlack(mount(setup(count),15,1),[]));
  const waiting=roundtrip(step(last,advance(last)));
  const action=automatic(waiting);
  assert.ok(action?.type==='resolve-choice');
  assert.equal(action.optionId,'free:15:none');
  assert.ok(isAutomaticEffect(waiting,action));
  assert.deepEqual(chooseComputerAction(waiting),{ok:true,value:action});
  const next=step(waiting,action);
  assert.equal(next.revision,waiting.revision+1);
  assert.equal(next.turn.phase,'A');
  assert.deepEqual(next.players,waiting.players);
  assert.deepEqual(next.dice,waiting.dice);
  assert.deepEqual(shieldLayout(next)?.rules?.phase?.freeDone,[15]);
  assert.equal(shieldLayout(next)?.rules?.phase?.stage,'tribute');
  assert.equal(automatic(next),null);
  assert.equal(applyCoreAction(next,action).ok,false);
  const history=recordTurnAction(beginHistory(waiting,[],true),waiting,next,action,[],[],true);
  assert.equal(undoTurn(history,next,'action'),null);
  const choice=next.turn.pendingChoice!;
  const paid=step(next,{type:'resolve-choice',playerId:choice.playerId,choiceId:choice.id,optionId:'pay:15:silver'});
  const newPhase=step(paid,advance(paid));
  assert.equal(newPhase.turn.phase,'B');
  assert.equal(newPhase.turn.stage,'round-setup');
  assert.equal(automatic(newPhase),null);
  const rolled=step(newPhase,{type:'roll-round',playerId:orderedPlayers(newPhase)[0]});
  const worker=directActions(rolled,rolled.turn.activePlayerId!).find(a=>a.type==='use-die'&&a.intent.kind==='take-workers');
  assert.ok(worker);
  assert.equal(step(rolled,worker).turn.stage,'player-turn');
});

test('shield 15 waits for real targets, including a single remaining tile',()=>{
  const last=boundary(mount(setup(),15));
  const waiting=step(last,advance(last));
  const option=waiting.turn.pendingChoice!.options.find(o=>o.id!=='free:15:none');
  assert.ok(option);
  const {tileId}=option.payload as {tileId:string};
  assert.ok(last.market.blackDepot.filter(Boolean).length>1);
  for(const game of [last,keepBlack(last,[tileId])]){
    const choice=step(game,advance(game));
    assert.equal(automatic(choice),null);
    assert.ok(choice.turn.pendingChoice!.options.some(o=>o.id===option.id));
    const placed=step(choice,{type:'resolve-choice',playerId:'seat-1',choiceId:choice.turn.pendingChoice!.id,optionId:option.id});
    assert.ok(!placed.market.blackDepot.includes(tileId));
    assert.ok(placed.players[0].duchy.cells.some(c=>c.tileId===tileId));
    const history=recordTurnAction(beginHistory(choice,[],true),choice,placed,{type:'resolve-choice',playerId:'seat-1',choiceId:choice.turn.pendingChoice!.id,optionId:option.id},[],[]);
    assert.deepEqual(undoTurn(history,placed,'action')?.snapshot.game,choice);
  }
});

test('shield 15 waits for an available shield 14 placement before checking again',()=>{
  let game=mount(setup(),15);
  game=mount(placed(game,0,{type:'castle',back:'matching-color'}),14);
  const last=boundary(keepBlack(game,[]));
  const waiting=step(last,advance(last));
  assert.ok(waiting.turn.pendingChoice!.options.some(o=>o.id==='free:15:none'));
  const other=waiting.turn.pendingChoice!.options.find(o=>{
    const tile=game.tiles[(o.payload as {tileId?:string}).tileId??''];
    return o.id.startsWith('free:14:')&&tile&&['mine','livestock','monastery'].includes(tile.type);
  });
  assert.ok(other);
  assert.equal(automatic(waiting),null);
  const place={type:'resolve-choice' as const,playerId:'seat-1',choiceId:waiting.turn.pendingChoice!.id,optionId:other.id};
  const afterPlacement=step(waiting,place);
  const skip=automatic(afterPlacement);
  assert.ok(skip?.type==='resolve-choice'&&skip.optionId==='free:15:none');
  const skipped=step(afterPlacement,skip);
  const history=recordTurnAction(beginHistory(waiting,[],true),waiting,afterPlacement,place,[],[]);
  assert.deepEqual(undoTurn(recordTurnAction(history,afterPlacement,skipped,skip,[],[],true),skipped,'action')?.snapshot.game,waiting);
});

test('a populated black market with no legal placements still skips shield 15',()=>{
  let game=mount(setup(),15);
  const tile=game.market.blackDepot.find(id=>id&&game.tiles[id].type==='ship');
  const id=tile??game.market.blackDepot.find((id):id is string=>id!==null)!;
  game={...game,tiles:{...game.tiles,[id]:{id,type:'ship',back:'black'}}};
  for(const cell of game.players[0].duchy.cells.filter(c=>c.terrain==='ship'&&!c.tileId)){
    game=placed(game,0,{type:'ship',back:'matching-color'},cell.id);
  }
  const last=boundary(keepBlack(game,[id]));
  const waiting=step(last,advance(last));
  const skip=automatic(waiting);
  assert.ok(skip?.type==='resolve-choice'&&skip.optionId==='free:15:none');
  assert.deepEqual(step(waiting,skip).market.blackDepot,last.market.blackDepot);
});

test('an empty final phase shield 15 still requires upkeep before awarding final points',()=>{
  const initial=boundary(keepBlack(mount(setup(),15),[]));
  const last:GameState={...initial,turn:{...initial.turn,phase:'E'}};
  const waiting=step(last,advance(last));
  const skip=automatic(waiting);
  assert.ok(skip);
  const upkeep=step(waiting,skip);
  assert.equal(upkeep.finalScores,null);
  assert.equal(applyCoreAction(upkeep,advance(upkeep)).ok,false);
  const ready=step(upkeep,{type:'resolve-choice',playerId:'seat-1',choiceId:upkeep.turn.pendingChoice!.id,optionId:'pay:15:silver'});
  const end=step(ready,advance(ready));
  assert.equal(end.status,'finished');
  assert.ok(end.finalScores?.[0].finalAdditions.some(e=>e.id==='final:seat-1:shield-15'));
});

test('a malformed early E5 boundary with unspent dice cannot settle final scores',()=>{
  const last=boundary(setup());
  const malformed:GameState={...last,turn:{...last.turn,phase:'E'},dice:{...last.dice,players:setup().dice.players}};
  const before=structuredClone(malformed);
  assert.equal(applyCoreAction(malformed,advance(malformed)).ok,false);
  assert.deepEqual(malformed,before);
  assert.equal(automatic(malformed),null);
  const final=step({...last,turn:{...last.turn,phase:'E'}},advance(last));
  const result=checkCoreGameEnd(final);
  assert.ok(result.ok&&result.value.ended);
  assert.equal(applyCoreAction(final,advance(final)).ok,false);
  assert.ok(final.finalScores?.every(score=>new Set(score.finalAdditions.map(e=>e.id)).size===score.finalAdditions.length));
});
