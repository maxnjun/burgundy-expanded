import type {GameState,GoodsTile,PlayerState} from "../game/types";
import type {ShieldLayout} from "../game/shields";
import type {RoomView} from "../server/rooms";
import type {Cue} from "./game-feedback";

type Zone="market"|"storage"|"estate"|"vineyard"|"goods-market"|"goods-held"|"sold"|"trade"|"shield-market"|"shield-held"|"bonus-market"|"bonus-held"|"candy";
type Spot={key:string;zone:Zone;player?:string};
export type Transfer={id:string;from?:Spot;to?:Spot;cue:Cue;duration:number;vanish?:boolean;delay?:number};
export type Gain={player:string;type:"silver"|"worker"|"points";value:number;origin?:Spot};
export type MotionFrame={scope:string;revision:number;phase:GameState["turn"]["phase"];status:string;logs:readonly string[];ready:boolean;players:readonly PlayerState[];pieces:Map<string,Spot>;dice:GameState["dice"]["players"];actor:string|null};

type BoardState={players:readonly PlayerState[];depots:GameState["market"]["numberedDepots"];blackDepot:GameState["market"]["blackDepot"];inns?:GameState["market"]["inns"];bonus:GameState["market"]["bonusTiles"];roundGoods:readonly (GoodsTile|null)[];shields?:Pick<ShieldLayout,"slots"|"mounted">|null;vineyards?:GameState["vineyards"];tradeRoutes?:GameState["tradeRoutes"]};

export function motionPieces(state:BoardState):Map<string,Spot>{
 const pieces=new Map<string,Spot>();
 function add(id:string|null,key:string,zone:Zone,player?:string){if(id)pieces.set(id,{key,zone,player});}
 for(const goods of state.roundGoods)if(goods)add(goods.id,`round-goods:${goods.id}`,"goods-market");
 for(const depot of state.depots){
  for(const slot of depot.slots)add(slot.tileId,`tile:${slot.tileId}`,"market");
  for(const goods of depot.goods)add(goods.id,`depot-goods:${depot.number}:${goods.type}`,"goods-market");
 }
 for(const id of [...state.blackDepot,...(state.inns?.stack??[])])add(id,`tile:${id}`,"market");
 for(const bonus of state.bonus)add(bonus.id,`bonus:${bonus.id}`,"bonus-market");
 for(const slot of state.shields?.slots??[])if(slot.shieldNumber!==null)add(`shield:${slot.shieldNumber}`,`shield:${slot.shieldNumber}`,"shield-market");
 for(const m of state.shields?.mounted??[])add(`shield:${m.shieldNumber}`,`shield:${m.shieldNumber}`,"shield-held",m.playerId);
 for(const id of [...(state.vineyards?.depots.map(d=>d.tileId)??[]),...(state.vineyards?.store??[])])add(id,`vine:${id}`,"market");
 for(const player of state.players){
  const pid=player.id;
  for(const id of player.storage)add(id,`tile:${id}`,"storage",pid);
  for(const cell of player.duchy.cells)add(cell.tileId,`tile:${cell.tileId}`,"estate",pid);
  for(const v of player.vineyardReserve??[])add(v.tileId,`vine:${v.tileId}`,"storage",pid);
  const vineyard=state.vineyards?.players[pid];
  for(const v of vineyard?.placed??[])add(v.tileId,`vine:${v.tileId}`,"vineyard",pid);
  for(const [i,grape] of (vineyard?.tokens??[]).entries())add(`candy:${pid}:${i}`,`candy:${pid}:${i}:${grape}`,"candy",pid);
  for(const b of player.bonuses)add(b.id,`bonus:${b.id}`,"bonus-held",pid);
  for(const stack of player.goods)for(const goods of stack.tiles)add(goods.id,`goods:${goods.id}`,"goods-held",pid);
  for(const goods of player.soldGoods)add(goods.id,`sold:${pid}`,"sold",pid);
  for(const [index,sale] of (state.tradeRoutes?.routes[pid]?.sales??[]).entries()){
   const id=sale.goodsIds[0];
   add(id,`trade:${pid}:${index}`,"trade",pid);
  }
 }
 return pieces;
}

export function localMotionFrame(game:GameState,scope:string,logs:readonly string[],ready:boolean,shields:BoardState["shields"]):MotionFrame{
 return {scope,revision:game.revision,phase:game.turn.phase,status:game.status,logs,ready,players:game.players,dice:game.dice.players,actor:game.turn.activePlayerId,
  pieces:motionPieces({...game,depots:game.market.numberedDepots,blackDepot:game.market.blackDepot,inns:game.market.inns,bonus:game.market.bonusTiles,roundGoods:game.market.roundGoods,shields})};
}

export function onlineMotionFrame(view:RoomView|null,ready:boolean):MotionFrame|null{
 if(!view)return null;
 return {scope:view.id,revision:view.revision,phase:view.phase,status:view.status,logs:view.logs,ready,players:view.players,dice:view.dice.players,actor:view.activePlayerId,
  pieces:motionPieces({...view,bonus:view.commonBoard.bonusTiles,roundGoods:(view.commonBoard.revealedGoods??[]).slice(5-view.commonBoard.roundGoodsCount)})};
}

export function movementDiff(before:MotionFrame,after:MotionFrame){
 const rewound=after.revision<before.revision || (before.logs.length>0&&after.logs.length===0) ||
  (after.logs[0]!==before.logs[0]&&before.logs.some((log,i)=>i>0&&log===after.logs[0]&&before.logs.slice(i).every((old,j)=>old===after.logs[j])));
 const phase=after.phase!==before.phase,finished=before.status!=="finished"&&after.status==="finished";
 const transfers:Transfer[]=[];
 for(const id of new Set([...before.pieces.keys(),...after.pieces.keys()])){
  const source=before.pieces.get(id),target=after.pieces.get(id);
  const sold=(spot:Spot):Spot=>({key:`sold:${spot.player}`,zone:"sold",player:spot.player});
  const from=source?.zone==="trade"&&target?.zone==="goods-held"?sold(source):source;
  const to=target?.zone==="trade"&&source?.zone==="goods-held"?sold(target):target;
  if(from?.key===to?.key&&from?.zone===to?.zone&&from?.player===to?.player)continue;
  if(phase && !from?.player&&!to?.player)continue;
  const player=to?.player??from?.player;
  if(!player&&!(from&&to&&from.key.startsWith("round-goods:")&&to.zone==="goods-market"))continue;
  if(!from&&!rewound&&to?.zone!=="candy"||!to&&rewound&&from?.zone!=="candy")continue;
  const discard=!to||(!rewound&&from?.zone==="shield-held"&&to.zone==="shield-market");
  const sale=to?.zone==="sold"||to?.zone==="trade";
  const shield=id.startsWith("shield:"),vine=(to??from)?.key.startsWith("vine:"),goods=from?.zone.startsWith("goods-")||to?.zone.startsWith("goods-");
  const cue:Cue=rewound?"undo":discard?"discard":shield?"shield":sale?to.zone==="trade"?"trade":"sell":goods?"goods":to?.zone==="bonus-held"?"color":to?.zone==="candy"?"region":to?.zone==="estate"||to?.zone==="vineyard"?vine?"vine":"place":"take";
  transfers.push({id,from,to,cue,duration:rewound||discard?300:goods||sale?400:500,vanish:discard});
  if(target?.zone==="trade"&&to?.zone==="sold")
   transfers.push({id:`${id}:trade`,from:to,to:target,cue:"trade",duration:400});
 }
 // Free the old storage slot before the replacement arrives and keep the goods stack stagger short.
 const discardedPlayers=new Set(transfers.filter(t=>t.vanish&&t.from?.zone==="storage").map(t=>t.from?.player));
 let stagger=0;
 for(const t of transfers)t.delay=rewound?0:t.to?.zone==="storage"&&discardedPlayers.has(t.to.player)?200:t.cue==="goods"||t.cue==="sell"?Math.min(stagger++*58,232):0;
 const lastSale=Math.max(0,...transfers.filter(t=>t.cue==="sell").map(t=>t.duration+(t.delay??0)));
 for(const t of transfers)if(t.cue==="trade"&&t.from?.zone==="sold")t.delay=lastSale;
 const gains:Gain[]=[];
 for(const player of after.players){
  const old=before.players.find(p=>p.id===player.id);
  if(!old)continue;
  const own=transfers.filter(t=>t.to?.player===player.id||t.from?.player===player.id);
  const trigger=own.find(t=>["estate","vineyard","trade","sold","storage"].includes(t.to?.zone??""))??own[0];
  const mine=phase&&player.duchy.cells.find(c=>c.terrain==="mine"&&c.tileId)?.tileId;
  const activeRule=before.dice[player.id]?.findIndex((die,index)=>!die.used&&after.dice[player.id]?.[index]?.used)??-1;
  const origin=trigger?.to??trigger?.from??(mine?after.pieces.get(mine):undefined)??(activeRule>=0?{key:`die:${player.id}:${activeRule}`,zone:"estate" as const,player:player.id}:undefined);
  for(const [type,value] of [["silver",player.silver-old.silver],["worker",player.workers-old.workers],["points",player.victoryPoints-old.victoryPoints]] as const){
   if(value)gains.push({player:player.id,type,value,origin});
  }
 }
 const color=!rewound&&transfers.some(t=>t.to?.zone==="bonus-held");
 const region=!rewound&&after.players.some(p=>p.duchy.completedRegionIds.length>(before.players.find(b=>b.id===p.id)?.duchy.completedRegionIds.length??0));
 const saleCounts=new Map(before.players.filter(p=>after.players.some(a=>a.id===p.id&&a.soldGoods.length>p.soldGoods.length))
  .map(p=>[p.id,p.soldGoods.length]));
 return {rewound,transfers,gains,saleCounts,finishCue:finished?"finish":phase?"phase":null,reward:color?"color":region?"region":null} as const;
}
