import type { GameAction, GameState } from './types';
import {isVineNavigation,reopenVineOrder} from './core/vineyard-effects';
import {shieldLayout} from './shields';

export interface TurnSnapshot { readonly game:GameState;readonly logs:readonly string[] }
export interface TurnHistory {readonly key:string|null;readonly start:TurnSnapshot|null;readonly past:readonly TurnSnapshot[];readonly boundaryOwner?:string}
export function turnKey(game:GameState):string|null {
 if(game.status!=='playing'||!game.turn.activePlayerId)return null;
 const key=[game.config.seed,game.turn.phase,game.turn.round,game.turn.activePlayerId,game.turn.actedPlayerIds];
 if(game.turn.stage==='player-turn')return JSON.stringify(key);
 return game.turn.stage==='phase-end'?JSON.stringify([...key,'phase-end']):null;
}
const snapshot=(game:GameState,logs:readonly string[]):TurnSnapshot=>structuredClone({game,logs});
/** Imported checkpoints have no trustworthy start-of-turn snapshot. File format stays unchanged. */
export function beginHistory(game:GameState,logs:readonly string[],knownStart=false):TurnHistory{
 const key=turnKey(game);return {key,start:key&&knownStart?snapshot(game,logs):null,past:[]};
}
/** A confirmed action owns its automatic consequences, while player choices are individually undoable. */
export function recordTurnAction(history:TurnHistory,before:GameState,after:GameState,action:GameAction,logs:readonly string[],nextLogs:readonly string[],automatic=false):TurnHistory{
 const key=turnKey(before),next=turnKey(after);
 if(action.type==='advance-phase'){
  const last=history.past.at(-1)?.game;
  const phase=shieldLayout(before)?.rules?.phase;
  if(phase?.stage==='ready'&&last?.turn.phase===before.turn.phase&&history.boundaryOwner&&
    (after.turn.phase!==before.turn.phase||after.status==='finished'))return history;
 }
 if(action.type==='resolve-choice'&&/^(pay|remove):/.test(action.optionId)&&key&&before.turn.stage==='phase-end'&&shieldLayout(before)?.rules?.phase?.stage==='tribute'){
  const current=history.key===key?history:beginHistory(before,logs,true);
  const ready=shieldLayout(after)?.rules?.phase?.stage==='ready'&&after.turn.activePlayerId===null;
  if(ready||key===next)return {...current,past:[...current.past,snapshot(before,logs)],...(ready?{boundaryOwner:action.playerId}:{})};
 }
 if(key!==next||action.type==='end-turn')return beginHistory(after,nextLogs,true);
 if(!key||action.playerId!==before.turn.activePlayerId)return beginHistory(after,nextLogs);
 if(before.random.cursor!==after.random.cursor)return beginHistory(after,nextLogs);
 const current=history.key===key?history:beginHistory(before,logs);
 if(automatic||isVineNavigation(before,after,action))return current;
 const checkpoint=action.type==='resolve-choice'?reopenVineOrder(before)??before:before;
 return {...current,past:[...current.past,snapshot(checkpoint,logs)]};
}
export function phaseUndoOwner(history:TurnHistory,game:GameState):string|undefined{
 const checkpoint=history.past.at(-1)?.game;
 if(!history.boundaryOwner||!checkpoint||checkpoint.turn.activePlayerId!==history.boundaryOwner||
   checkpoint.turn.stage!=='phase-end'||shieldLayout(checkpoint)?.rules?.phase?.stage!=='tribute'||game.turn.activePlayerId!==null)return;
 const phase=checkpoint.turn.phase;
 if(game.turn.phase===phase&&(game.status==='finished'&&phase==='E'||game.turn.stage==='phase-end'&&shieldLayout(game)?.rules?.phase?.stage==='ready')||
  game.turn.stage==='round-setup'&&!game.dice.rolledForRound&&game.turn.round===1&&game.turn.phase.charCodeAt(0)===phase.charCodeAt(0)+1)return history.boundaryOwner;
}
export function canUndoTurn(history:TurnHistory,game:GameState,kind:'turn'|'action'):boolean{
 if(phaseUndoOwner(history,game))return kind==='action';
 return !!history.key&&history.key===turnKey(game)&&history.past.length>0&&(kind==='action'||!!history.start);
}
export function undoTurn(history:TurnHistory,game:GameState,kind:'turn'|'action'): {snapshot:TurnSnapshot;history:TurnHistory}|null{
 if(!canUndoTurn(history,game,kind))return null;
 const target=kind==='turn'?history.start:history.past.at(-1);
 if(!target)return null;
 return {snapshot:structuredClone(target),history:{key:history.key,start:history.start,past:kind==='turn'?[]:history.past.slice(0,-1)}};
}
