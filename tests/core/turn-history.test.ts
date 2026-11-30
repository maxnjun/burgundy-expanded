import {createPracticeSession} from '../../src/game/practice';
import {chooseComputerAction} from '../../src/game/computer';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {beginHistory,recordTurnAction,undoTurn,canUndoTurn,phaseUndoOwner,turnKey} from '../../src/game/turn-history';
import {applyCoreAction} from '../../src/game/core';
import {directActions,directShieldActions,isAutomaticEffect} from '../../src/game/direct-actions';
import {isVineNavigation,reopenVineOrder} from '../../src/game/core/vineyard-effects';
import {setup,roundtrip,mount,startPhase} from '../fixtures/shields';
import {whiteFixture,choice} from '../fixtures/white-castles';
import {vineBenefitStart,vineFixture} from '../fixtures/vineyards';
import {restoreTurnHistory,serializeTurnHistory} from '../../src/game/turn-history-cache';
import type {GameAction,GameState} from '../../src/game/types';
function step(g:GameState,a:GameAction){const r=applyCoreAction(g,a);assert.ok(r.ok,r.ok?'':JSON.stringify(r.issues));return r.value.state;}
for(const count of [2,3,4])test(`turn snapshots ${count} seats restore all resources, RNG, supply, dice, logs and branching`,()=>{
 const g=setup(count),h=beginHistory(g,['start'],true);
 const a=directActions(g,'seat-1').find(a=>a.type==='use-die'&&a.intent.kind==='take-workers')!;
 const one=step(g,a),h1=recordTurnAction(h,g,one,a,['start'],['worker']);
 const b=directActions(one,'seat-1').find(a=>a.type==='buy-black-tile')!,two=step(one,b),h2=recordTurnAction(h1,one,two,b,['worker'],['purchase']);
 assert.deepEqual(undoTurn(h2,two,'turn')!.snapshot,{game:g,logs:['start']});
 const undo=undoTurn(h2,two,'action')!;assert.deepEqual(undo.snapshot,{game:one,logs:['worker']});
 const again=undoTurn(undo.history,undo.snapshot.game,'action')!;assert.deepEqual(again.snapshot.game,g);assert.equal(canUndoTurn(again.history,g,'action'),false);
 const alternative=directActions(one,'seat-1').find(a=>a.type==='use-die'&&a.intent.kind==='take-workers')!;
 const branch=step(one,alternative),branched=recordTurnAction(undo.history,one,branch,alternative,['worker'],['branch']);
 assert.deepEqual(undoTurn(branched,branch,'action')!.snapshot.game,one);
 const end=step(branch,{type:'end-turn',playerId:'seat-1'}),closed=recordTurnAction(branched,branch,end,{type:'end-turn',playerId:'seat-1'},[],[]);
 assert.notEqual(turnKey(g),turnKey(end));assert.equal(undoTurn(closed,end,'turn'),null);assert.equal(undoTurn(branched,end,'action'),null);
 const loaded=roundtrip(one);assert.equal(undoTurn(beginHistory(loaded,[]),loaded,'turn'),null);
});
test('shield acquisition, spent dice and all mounted effects restore atomically',()=>{
 const g=setup(),a=directShieldActions(g,'seat-1',(g.extensionStates.shields as unknown as {slots:{id:string}[]}).slots[0].id)[0];assert.ok(a);
 const next=step(g,a),h=recordTurnAction(beginHistory(g,[],true),g,next,a,[],['shield']);assert.deepEqual(undoTurn(h,next,'turn')!.snapshot.game,g);
});
test('white castle placement and its extra action undo independently and the pending effect blocks end',()=>{
 const g=whiteFixture(),a:GameAction={type:'use-die',playerId:'p1',dieId:'p1:a',adjustment:{workersSpent:0,steps:[]},intent:{kind:'place-tile',tileId:'white',cellId:'target'}};
 const pending=step(g,a),h=recordTurnAction(beginHistory(g,[],true),g,pending,a,[],[]);assert.ok(pending.turn.pendingChoice);assert.deepEqual(undoTurn(h,pending,'action')!.snapshot.game,g);
 assert.equal(applyCoreAction(pending,{type:'end-turn',playerId:'p1'}).ok,false);
 const child=choice(pending,p=>p.intent?.kind==='take-workers'),done=step(pending,child),finished=recordTurnAction(h,pending,done,child,[],[]);
 assert.equal(finished.past.length,2);
 const back=undoTurn(finished,done,'action')!;
 assert.deepEqual(back.snapshot.game,pending);
 assert.deepEqual(undoTurn(back.history,pending,'action')!.snapshot.game,g);
});
test('vineyard placement keeps its fixed benefit whilst undoing the separate target choice',()=>{
 const original=vineFixture(),take=directActions(original,'seat-1').find(a=>a.type==='use-die'&&a.intent.kind==='vineyard'&&a.intent.command==='take')!,g=step(original,take);
 let h=beginHistory(g,[],true),next=g;const place=directActions(g,'seat-1').find(a=>a.type==='use-die'&&a.intent.kind==='vineyard'&&a.intent.slotId==='V01')!;assert.ok(place);
 next=step(g,place);const planted=next;
 h=recordTurnAction(h,g,next,place,[],[]);let guard=0;
 while(next.turn.pendingChoice){assert.ok(++guard<25);const a=directActions(next,'seat-1').find(a=>a.type==='resolve-choice'&&a.optionId==='skip')??directActions(next,'seat-1').find(a=>a.type==='resolve-choice')!;const after=step(next,a);h=recordTurnAction(h,next,after,a,[],[]);next=after;}
 assert.equal(h.past.length,2);
 const back=undoTurn(h,next,'action')!;
 assert.deepEqual(back.snapshot.game,planted);
 assert.deepEqual(undoTurn(back.history,planted,'action')!.snapshot.game,g);
 assert.deepEqual(undoTurn(h,next,'turn')!.snapshot.game,g);
});

test('two chosen vineyard benefits and the original placement restore in three saved steps',()=>{
 const game=vineBenefitStart(),pid='seat-1';
 const place=directActions(game,pid).find(a=>a.type==='use-die'&&a.intent.kind==='vineyard'&&a.intent.slotId==='V12')!;
 let state=game,history=beginHistory(game,[],true),logs:string[]=[];
 function perform(action:GameAction,label?:string){
  const next=step(state,action),nextLogs=label?[label,...logs]:logs;
  history=recordTurnAction(history,state,next,action,logs,nextLogs);
  state=next;logs=nextLogs;
  return next;
 }
 function option(matches:(value:NonNullable<GameState['turn']['pendingChoice']>['options'][number])=>boolean):GameAction{
  const choice=state.turn.pendingChoice!;
  return {type:'resolve-choice',playerId:pid,choiceId:choice.id,optionId:choice.options.find(matches)!.id};
 }
 const planted=perform(place,'placed');
 perform(option(o=>o.id==='vine-order:V12:0'));
 const first=perform(option(o=>!!(o.payload as {vineBlack?:object}|null)?.vineBlack),'acquired');
 const second=perform(option(o=>(o.payload as {intent?:{kind:string}}|null)?.intent?.kind==='sell-goods'),'sold');
 assert.equal(second.players[0].soldGoods.length>first.players[0].soldGoods.length,true);
 assert.equal(second.vineyards!.players[pid].placed.length,planted.vineyards!.players[pid].placed.length);
 assert.equal(history.past.length,3);
 let restored=restoreTurnHistory(serializeTurnHistory(second,logs,history),second,logs);
 for(const [expected,expectedLogs] of [[first,['acquired','placed']],[planted,['placed']],[game,[]]] as const){
  const undo=undoTurn(restored,state,'action');
  assert.ok(undo);
  assert.deepEqual({...undo.snapshot.game,revision:0},{...expected,revision:0});
  assert.deepEqual(undo.snapshot.logs,expectedLogs);
  restored=undo.history;state=undo.snapshot.game;
 }
});

test('all extensions AI25 rounds: every settled action and turn restores its complete original state',()=>{
 let game=createPracticeSession({names:['A','B'],seed:'shield-ai-2',officialSlots:true,fullEffects:true,shieldRules:true,vineyards:true,tradeRoutes:true,inns:true,whiteCastles:true,additionalHexes:true,boardIds:['se:base:2','se:base:2']});
 let history=beginHistory(game,[],true),root:GameState|null=null,start:GameState|null=null,n=0,checks=0;
 while(game.status!=='finished'){
  assert.ok(++n<1400);const a=chooseComputerAction(game);assert.ok(a.ok);
  const next=step(game,a.value),automatic=isAutomaticEffect(game,a.value);
  history=recordTurnAction(history,game,next,a.value,[],[],automatic);
  if(a.value.type==="advance-phase"&&phaseUndoOwner(history,next)){assert.ok(root);}
  else if(a.value.type==="resolve-choice"&&phaseUndoOwner(history,next)){root=game;}
  else if(turnKey(game)!==turnKey(next)){start=next;root=null;}
  else if(game.random.cursor!==next.random.cursor||a.value.playerId!==game.turn.activePlayerId){start=null;root=null;}
  else if(!automatic&&!isVineNavigation(game,next,a.value))root=a.value.type==='resolve-choice'?reopenVineOrder(game)??game:game;
  if(canUndoTurn(history,next,'action')){assert.deepEqual(undoTurn(history,next,'action')!.snapshot.game,root);checks++;}
  if(canUndoTurn(history,next,'turn'))assert.deepEqual(undoTurn(history,next,'turn')!.snapshot.game,start);
  game=next;
 }
 assert.ok(checks>20);assert.ok(game.finalScores);assert.equal(game.turn.phase,'E');assert.equal(game.turn.round,5);
});

for(const phase of ['A','E'] as const)test('first, middle and final shield choices preserve exact state at '+phase,()=>{
 const base=mount(mount(mount(setup(3),3),4),5),phaseGame=phase==='A'?base:{...base,turn:{...base.turn,phase},market:{...base.market,phaseGoods:{A:[],B:[],C:[],D:[],E:[]}}};
 let game=startPhase(phaseGame),history=beginHistory(game,[],true);
 const checkpoints:GameState[]=[];
 for(const [shield,prefix] of [[3,'pay:'],[4,'remove:'],[5,'pay:']] as const){
  const action=directActions(game,'seat-1').find(a=>a.type==='resolve-choice'&&a.optionId.startsWith(prefix+shield))!;
  assert.ok(action);
  const after=step(game,action);
  checkpoints.push(game);
  history=recordTurnAction(history,game,after,action,[],[]);
  game=after;
  assert.deepEqual(undoTurn(history,game,'action')?.snapshot.game,checkpoints.at(-1));
 }
 const advance=directActions(game,'seat-1').find(a=>a.type==='advance-phase')!;
 const end=step(game,advance),kept=recordTurnAction(history,game,end,advance,[],[],true);
 assert.equal(phaseUndoOwner(kept,end),'seat-1');
 assert.equal(phase==='A'?end.turn.phase:end.status,phase==='A'?'B':'finished');
 const loaded=restoreTurnHistory(serializeTurnHistory(end,[],kept),end,[]);
 let undone={snapshot:{game:end,logs:[] as readonly string[]},history:loaded};
 for(const original of [...checkpoints].reverse()){
  undone=undoTurn(undone.history,undone.snapshot.game,'action')!;
  assert.deepEqual(undone.snapshot.game,original);
 }
 const last=checkpoints[2],replay=directActions(last,'seat-1').find(a=>a.type==='resolve-choice'&&a.optionId==='pay:5:silver')!;
 assert.deepEqual(step(step(last,replay),advance),end);
 if(phase==='A'){
  const roll=directActions(end,'seat-1').find(a=>a.type==='roll-round')!;
  const rolled=step(end,roll);
  assert.equal(phaseUndoOwner(kept,rolled),undefined);
  assert.equal(canUndoTurn(recordTurnAction(kept,end,rolled,roll,[],[]),rolled,'action'),false);
 }
});
