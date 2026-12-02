import {orderedPlayers} from '../../src/game/core';
import type {GameState} from '../../src/game/types';
import {boundary,mount,setup} from './shields';

export function emptyBlackMarket(game:GameState):GameState {
  const market=game.market;
  return {...game,market:{...market,blackDepot:market.blackDepot.map(()=>null),
    removedTileIds:[...market.removedTileIds,...market.blackDepot.filter((id):id is string=>id!==null)]}};
}

/** Last player has used both dice; the other player owns shield 15 and will decide upkeep. */
export function lastTurnWithEmptyBlackMarket():GameState {
  const game=boundary(emptyBlackMarket(mount(setup(),15)));
  const order=orderedPlayers(game);
  return {...game,dice:{...game.dice,rolledForRound:true,roundGoodsDistributed:true,whiteDie:3},
    turn:{...game.turn,activePlayerId:order.at(-1)!,stage:'player-turn',actedPlayerIds:order.slice(0,-1)}};
}
