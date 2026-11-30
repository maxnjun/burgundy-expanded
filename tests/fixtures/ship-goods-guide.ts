import {customTradeSpaces,setupCustomTrade} from "../../src/game/custom-trade-routes";
import type {DieValue,GoodsTile,Tile} from "../../src/game/types";
import {completionAction,completionReady} from "./estate-bonuses";
import {placed,step} from "./shields";

export function shipGoodsGuideFixture({trade=true,progress=2,stock="partial",adjacent=false,pending=false}:{
 trade?:boolean;progress?:number;stock?:"empty"|"partial"|"full";adjacent?:boolean;pending?:boolean;
}={}){
 let game=completionReady(2,"ship");
 if(adjacent)game=placed(game,0,{type:"monastery",number:5,back:"matching-color"} as Tile);
 if(trade)game=setupCustomTrade({...game,config:{...game.config,extensions:[...game.config.extensions,{id:"trade-routes",options:{}}]}});
 const route=game.tradeRoutes?.routes["seat-1"],spaces=route?customTradeSpaces(route):[];
 const next=spaces[progress]?.goodsType??1;
 const types=([1,2,3,4,5,6] as const).filter(type=>type!==next);
 const makeGood=(id:string,type:DieValue):GoodsTile=>({id,type});
 const goods=stock==="empty"?[]:[{type:next,tiles:[makeGood("guide-held-1",next),makeGood("guide-held-2",next)]},
  ...(stock==="full"?types.slice(0,2).map(type=>({type,tiles:[makeGood(`guide-held-${type}-extra`,type)]})):[])];
 const sold=spaces.slice(0,progress).map((space,index)=>makeGood(`guide-sold-${index}`,space.goodsType===1?2:1));
 const depot=1,offered=[next,...types.slice(0,3)].map(type=>makeGood(`guide-depot-${type}`,type));
 game={...game,revision:game.revision+sold.length,
  players:game.players.map((p,i)=>i?p:{...p,goods,soldGoods:sold}),
  market:{...game.market,numberedDepots:game.market.numberedDepots.map(d=>d.number===depot?{...d,goods:offered}:d)}};
 if(route)game={...game,tradeRoutes:{...game.tradeRoutes!,routes:{...game.tradeRoutes!.routes,"seat-1":{...route,
  sales:sold.map((good,index)=>({goodsType:good.type,goodsIds:[good.id],revision:index+1,status:"mismatch"}))}}}};
 const action=completionAction(game);
 if(action.type!=="use-die"||action.intent.kind!=="place-tile")throw new Error("Expected legal ship placement");
 const {tileId,cellId}=action.intent;
 if(pending)game=step(game,action);
 return {game,depot,tileId,cellId,next,fresh:types.slice(0,3),upcoming:spaces.slice(progress,progress+3).map(space=>space.goodsType)};
}
