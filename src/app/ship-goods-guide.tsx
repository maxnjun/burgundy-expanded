import {customTradeSpaces,TRADE_REWARD_NAMES,type CustomTradeRoute,type TradeReward} from "../game/custom-trade-routes";
import type {PlayerState} from "../game/types";
import {GoodsArt} from "./tile-art";
import {RewardEffectArt} from "./reward-effect-art";

export function shipGoodsGuide(player:PlayerState,capacity:number,route?:CustomTradeRoute){
 const progress=route?.sales.length??0;
 return {
  player,
  capacity,
  held:new Set(player.goods.map(stack=>stack.type)),
  upcoming:route?customTradeSpaces(route).slice(progress,progress+3):[],
  progress,
 };
}

export type ShipGoodsGuideData=ReturnType<typeof shipGoodsGuide>;

export function ShipGoodsGuide({guide}:{guide:ShipGoodsGuideData}){
 const {player,capacity,upcoming,progress}=guide;
 return <div className="ship-goods-guide">
  <section aria-label={`${player.name} 보유 상품`}>
   <strong>상품 저장고</strong>
   <ul className="ship-goods-slots">{Array.from({length:Math.max(capacity,player.goods.length)},(_,index)=>{
    const stack=player.goods[index];
    return <li key={index} className="ship-goods-slot" data-ship-stock={stack?.type??"empty"}
     aria-label={stack?`${stack.type}번 상품 ${stack.tiles.length}개`:`빈 상품 슬롯 ${index+1}`}>
     {stack&&<><GoodsArt value={stack.type}/><b aria-hidden="true">×{stack.tiles.length}</b></>}
    </li>;
   })}</ul>
  </section>
  {upcoming.length>0&&<section aria-label="다음 무역로">
   <strong>다음 무역로</strong>
   <ol className="ship-goods-slots" start={progress+1}>
    {upcoming.map((space,offset)=>{
     const reward=space.bonusId as TradeReward;
     return <li key={progress+offset} className="ship-goods-slot ship-trade-slot" data-ship-trade-index={progress+offset}
      data-ship-trade-next={offset===0||undefined} aria-current={offset===0?"step":undefined}
      aria-label={`${progress+offset+1}번째 칸, ${space.goodsType}번 상품, ${TRADE_REWARD_NAMES[reward]}`}>
      <GoodsArt value={space.goodsType}/><RewardEffectArt effect={reward} label={TRADE_REWARD_NAMES[reward]}/>
     </li>;
    })}
   </ol>
  </section>}
 </div>;
}
