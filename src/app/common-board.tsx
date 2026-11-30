"use client";
import {useState,type ReactNode} from "react";
import {clampBoardZoom,nextBoardZoom} from './board-display';
import {ScorePages} from "./score-pages";
import {EstateBonusArt,BONUS_NAMES} from './estate-bonus-art';
import {WhiteDie} from "./white-die";
import {playerPaint} from "../game/player-colors";
import {tileHelpId} from "../game/tile-help";

import {GoodsSpace,type GoodsOption} from "./goods-space";
import type {ShipGoodsGuideData} from "./ship-goods-guide";
import { ResourceGlyph,WorkerCostGlyph } from "./resource-icon";
import { InnStack } from "./inn-stack";
import {shieldSlotCount,type ShieldLayout} from "../game/shields";
import { ShieldArt, shieldLabel } from "./shield-art";
import { BoardViewport } from "./board-viewport";
import { CommonBoardBackdrop } from "./common-board-backdrop";
import type { GameAction, GameState, Phase, GoodsTile, TileType } from "../game/types";
import { GoodsArt, GoodsBackArt, terrainPaint, TileArt } from "./tile-art";

// Native SVG geometry; all market quantities and click handlers stay in the engine.
const layout = {
 width:950,height:1030,axis:475,frameWidth:5,
 panels:{left:18,width:390,top:18,topHeight:205,bottom:857,bottomHeight:155,widthWithShields:370},
 top:{tiles:290,goods:390},bottom:{goods:690,tiles:790,shield:920},
 side:{left:300,right:650,upper:390,lower:690},
 tileWidth:60,tileGap:72,shieldGap:70,
};
export const COMMON_BOARD_ART_WIDTH=layout.width-layout.frameWidth*2;
const playCenter={x:layout.axis,y:(layout.panels.top+layout.panels.topHeight+layout.panels.bottom)/2};
const depotCenters = [[layout.axis,layout.top.goods],[layout.side.right,layout.side.upper],[layout.side.right,layout.side.lower],[layout.axis,layout.bottom.goods],[layout.side.left,layout.side.lower],[layout.side.left,layout.side.upper]];
const tileWidth = layout.tileWidth, tileHeight = tileWidth * 2 / Math.sqrt(3);
const hex = (x:number,y:number,w=tileWidth) => {const r=w/Math.sqrt(3);return [[x,y-r],[x+w/2,y-r/2],[x+w/2,y+r/2],[x,y+r],[x-w/2,y+r/2],[x-w/2,y-r/2]].map(p=>p.join(",")).join(" ");};
function slotCenter(depot:number,index:number,count:number):number[]{
 const [,y]=depotCenters[depot-1];
 if(depot===1||depot===4)return [layout.axis+(index-(count-1)/2)*layout.tileGap,depot===1?layout.top.tiles:layout.bottom.tiles];
 const right=depot===2||depot===3;
 return [right?748+(count>2?index%2*72:0):202-(count>2?index%2*72:0),y+(count>2?Math.floor(index/2)-.5:index-.5)*80];
}
function blackCenters(count:number):number[][]{
 const raw=Array.from({length:count},(_,index)=>{
  if(count===4)return [[0,0],[-30,tileHeight*.75],[30,tileHeight*.75],[0,tileHeight*1.5]][index];
  const columns=count>6?3:2,q=index%columns,r=Math.floor(index/columns);
  return [q*tileWidth+(r%2?tileWidth/2:0),r*tileHeight*.75];
 });
 // Use every allocated slot, including purchased/null ones, to keep the center fixed.
 const cx=(Math.min(...raw.map(p=>p[0]))+Math.max(...raw.map(p=>p[0])))/2;
 const cy=(Math.min(...raw.map(p=>p[1]))+Math.max(...raw.map(p=>p[1])))/2;
 return raw.map(([x,y])=>[playCenter.x+x-cx,playCenter.y+y-cy]);
}
function CornerPanel({name,x,y,height,width=layout.panels.width}:{name:string;x:number;y:number;height:number;width?:number}){
 return <rect data-info-panel={name} x={x} y={y} width={width} height={height} rx="3" fill="#fff5d8" fillOpacity=".55" stroke="#b49a68"/>;
}
const terrainNames: Record<TileType,string> = {castle:"성",ship:"선박",mine:"광산",livestock:"가축",building:"건물",monastery:"수도원"};


type CommonBoardState = Pick<GameState,"revision"|"tiles"|"players"|"dice"|"vineyards"|"tileReservations"> & {
  config:Pick<GameState["config"],"marketRecipeId"|"customRules">;
  turn:Pick<GameState["turn"],"phase"|"round"|"orderTrack"|"activePlayerId"> & {pendingChoice?:{id:string}|null};
  market:Pick<GameState["market"],"numberedDepots"|"blackDepot"|"inns"|"bonusTiles"> & {
    phaseGoods:Readonly<Record<Phase,{readonly length:number}>>;
    roundGoods:readonly (GoodsTile|null)[];
    revealedGoods?:readonly (GoodsTile|null)[];
    revealedPhaseGoods?:GameState["market"]["revealedPhaseGoods"];
  };
};

export function CommonBoard({quickPurchase,game,selectedTileId,onSelect,titleFor,zoom,onZoom,actionFor,shieldSelection,showCosts,goodsOptions,goodsGuide,goodsDepot,onGoods,onGoodsSelecting,shields,costFor,fit=false,tools}: {
  game:CommonBoardState;selectedTileId:string|null;onSelect:(id:string)=>void;titleFor:(id:string)=>string;
  zoom:number;onZoom:(zoom:number)=>void;showCosts:boolean;actionFor:(id:string)=>GameAction|null;
  goodsOptions?:(depot:number)=>readonly GoodsOption[];goodsGuide?:ShipGoodsGuideData;goodsDepot?:number|null;
  onGoods?:(a:GameAction)=>void;onGoodsSelecting?:(depot:number)=>void;
  shields?:Pick<ShieldLayout,"slots"|"effectsActive">|null;costFor:(action:GameAction)=>number;
  fit?:boolean;tools?:ReactNode;
  quickPurchase?:boolean;
  shieldSelection?: {slotId:string|null;onSelect:(id:string)=>void;cost:(id:string)=>GameAction|null};

}) {
  const [shieldPages,setShieldPages]=useState<Record<number,number>>({});
  const selected = (id:string,x:number,y:number,width=53,label=titleFor(id)) => <g key={id} data-tile-id={id} data-quick-purchase={quickPurchase||undefined} data-tile-help={tileHelpId(game.tiles[id])} role="button" tabIndex={0} aria-label={label} aria-disabled={!actionFor(id)} aria-pressed={selectedTileId===id} className={`supply-art-tile ${actionFor(id)?"direct-legal":"direct-unavailable"}`} onClick={()=>onSelect(id)} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();onSelect(id);}}}>
    <title>{`${label}${!actionFor(id)?game.turn.pendingChoice?" · 현재 효과에서 선택할 수 없는 타일입니다.":" · 주사위 선택, 일꾼 및 보관 공간을 확인하세요.":" · 클릭하면 획득합니다."}${game.tiles[id].back==="black" ? " · 검은 뒷면" : ""}`}</title>
    <polygon data-tile-shadow="true" points={hex(x,y+2,width)} fill="#53351e" fillOpacity=".18" pointerEvents="none" aria-hidden="true"/>
    <TileArt tile={game.tiles[id]} x={x-width/2} y={y-width/Math.sqrt(3)} width={width} height={width*2/Math.sqrt(3)}/>
    <polygon data-supply-hit="true" points={hex(x,y,width)} fill="transparent"/>
    {showCosts&&actionFor(id)&&!game.market.blackDepot.includes(id)&&<WorkerCostGlyph count={costFor(actionFor(id)!)} x={x} y={y+width*.52}/>}
    <polygon className="supply-selection" points={hex(x,y,width)} fill="none"/>
    {game.players.filter(p=>game.tileReservations?.[p.id]?.tileId===id).map(p=><g key={p.id} data-reserved-by={p.id} pointerEvents="none" transform={`translate(${x+width*.38} ${y-width*.39})`}>
      <title>{p.name}이 찜한 타일</title><circle r="9" fill={playerPaint(p).ink} stroke="#fff3d1"/><text y="3" textAnchor="middle" fontSize="8" fill="white">찜</text>
    </g>)}
  </g>;
  const twoPlayer = game.config.marketRecipeId === "se:main:2";
  const shieldCenters=[[layout.axis,layout.height-layout.bottom.shield],[900,layout.side.upper],[900,layout.side.lower],[layout.axis,layout.bottom.shield],[50,layout.side.lower],[50,layout.side.upper]];
  const panelWidth=shields?layout.panels.widthWithShields:layout.panels.width;
  const rightPanelX=layout.width-layout.panels.left-panelWidth;
  const trackStart=rightPanelX+28,trackWidth=panelWidth-60;
  const blackSlots = blackCenters(game.market.blackDepot.length);
  const trackPositions = Array.from({length: Math.max(6,...game.turn.orderTrack.map(s=>s.position))+1},(_,i)=>i);
  return <section className={`common-board-panel${shields ? " with-shields" : ""}`} aria-label="공용 공급처 보드">
    <div className="common-board-toolbar"><div><h2>공용 공급처</h2><span>{twoPlayer ? "2인 · 사진 기준 슬롯 · 사용자 지정 공급" : game.config.marketRecipeId ? "3·4인 검증 슬롯 · 연습 타일" : "연습 슬롯"}</span></div><div><button aria-label="공용 보드 축소" disabled={zoom<=.25} onClick={()=>onZoom(nextBoardZoom(zoom,-1))}>−</button><button aria-label="공용 보드 배율 복원" onClick={()=>onZoom(1)}>{Math.round(zoom*100)}%</button><button aria-label="공용 보드 확대" disabled={zoom>=2} onClick={()=>onZoom(nextBoardZoom(zoom,1))}>+</button>{tools}</div></div>
    <div className="common-board-actions"><span>{game.turn.phase}단계 · {game.turn.round}라운드</span><details className="common-board-help"><summary>조작 도움말</summary><p>주사위 선택 → 비용 확인 → 타일 터치. 검은 마름모는 검은 뒷면 타일입니다.{shields && " 방패 선택 → 강조된 성을 누르면 장착합니다."} 확대하거나 화면이 좁을 때는 스크롤 또는 드래그 이동을 사용하세요.</p></details></div>
    <BoardViewport panControls label="공용 보드" onZoom={delta=>onZoom(clampBoardZoom(zoom+delta))}><div className="common-board-scroll"><svg className="common-board-svg" viewBox={`0 0 ${layout.width} ${layout.height}`} style={{width:fit?`${zoom*100}%`:`${(layout.width-layout.frameWidth*2)*zoom}px`}} role="group" aria-label="단계 상품 공급처 순서 및 보너스">
      <CommonBoardBackdrop width={layout.width} height={layout.height}/>
      <CornerPanel name="phase-goods" x={layout.panels.left} y={layout.panels.top} height={layout.panels.topHeight} width={panelWidth}/>
      <CornerPanel name="turn-order" x={rightPanelX} y={layout.panels.top} height={layout.panels.topHeight} width={panelWidth}/>
      <CornerPanel name="region-score" x={layout.panels.left} y={layout.panels.bottom} height={layout.panels.bottomHeight} width={panelWidth}/>
      <CornerPanel name="color-bonuses" x={rightPanelX} y={layout.panels.bottom} height={layout.panels.bottomHeight} width={panelWidth}/>
      {shields && game.market.numberedDepots.map(depot=>{
        const allSlots=shields.slots.filter(s=>s.depot===depot.number).sort((a,b)=>a.index-b.index),pages=Math.ceil(allSlots.length/2),page=(shieldPages[depot.number]??0)%pages,slots=allSlots.slice(page*2,page*2+2);const [cx,cy]=shieldCenters[depot.number-1];
        const [dx]=depotCenters[depot.number-1];
        const onAxis=depot.number===1||depot.number===4;
        const horizontal=slots.length===2&&(onAxis||!!game.config.customRules&&shields.effectsActive&&shieldSlotCount(game.players.length,depot.number)===1);
        const addedX=horizontal?(cx>layout.axis?-layout.shieldGap:layout.shieldGap):0;
        const firstX=onAxis?cx-addedX/2:cx;
        // The three-player outer hex occupies the upper half of the added side slot's bay.
        const stepped=horizontal&&game.players.length===3&&(depot.number===3||depot.number===5);
        const addedY=stepped?34:0;
        const verticalPair=slots.length===2&&!horizontal;
        const zoneWidth=72+(onAxis?layout.shieldGap:Math.abs(addedX));
        const zoneX=onAxis?cx-zoneWidth/2:firstX-36+Math.min(0,addedX);
        const zoneProps={"data-shield-zone":depot.number,"data-shield-horizontal":horizontal||undefined,fill:"#b9bcb0",fillOpacity:.38,stroke:"#929689",pointerEvents:"none"} as const;
        const firstCost=shieldSelection?.cost(slots[0].id),firstWorkers=firstCost?costFor(firstCost):null;
        const linkDirection=Math.sign(dx-cx);
        return <g key={`shields-${depot.number}`} data-shield-depot={depot.number} aria-label={`${depot.number}번 공급처 방패 그룹`}>
          {linkDirection!==0&&!horizontal&&<path d={`M${cx+linkDirection*36} ${cy}h${linkDirection*16}`} className="shield-depot-link"/>}
          {stepped
            ?<path {...zoneProps} transform={`translate(${cx} ${cy}) scale(${Math.sign(addedX)} 1)`} d="M-12 -52H12Q36 -52 36 -28V-8Q36 -2 42 -2H88Q106 -2 106 16V68Q106 86 88 86H-12Q-36 86 -36 62V-28Q-36 -52 -12 -52Z"/>
            :<rect {...zoneProps} x={zoneX} y={cy-(verticalPair?86:52)} width={zoneWidth} height={verticalPair?172:104} rx="28"/>}
          {onAxis&&pages===1&&<text x={cx} y={cy-40} textAnchor="middle" className="shield-depot-number">{depot.number}번</text>}
          {pages>1&&<g role="button" tabIndex={0} aria-label={`${depot.number}번 방패 다음 묶음`} transform={`translate(${cx-30} ${cy-(onAxis?50:86)})`} onClick={()=>setShieldPages(p=>({...p,[depot.number]:page+1}))} onKeyDown={e=>{if(["Enter"," "].includes(e.key)){e.preventDefault();setShieldPages(p=>({...p,[depot.number]:page+1}));}}}><rect width="60" height="18" rx="3" fill="#f8edcb" stroke="#777b70"/><text x="30" y={!onAxis&&showCosts&&slots[0].shieldNumber!==null?8:13} textAnchor="middle" fontSize={showCosts?8:10}>{depot.number}번 {page+1}/{pages} ▸</text>{!onAxis&&showCosts&&slots[0].shieldNumber!==null&&<g>{firstWorkers?<WorkerCostGlyph count={firstWorkers} x={30} y={10} size={8}/>:<text x="30" y="16" textAnchor="middle" fontSize="8">{firstWorkers===0?"무료":"불가"}</text>}</g>}</g>}
          {slots.map((slot,i)=>{const offset=verticalPair?(i===0?-layout.shieldGap/2:layout.shieldGap/2):0;const x=firstX+addedX*i,y=cy+offset+addedY*i,costAbove=verticalPair&&i===0,costY=costAbove?-49:36;const costAction=shieldSelection?.cost(slot.id),workers=costAction?costFor(costAction):null,glyphSize=onAxis||stepped||(workers??0)>4?8:12,costWidth=Math.max(58,(workers??0)*(glyphSize+2)+4);const label=slot.shieldNumber===null?`${depot.number}번 공급처 빈 방패 슬롯`:`${depot.number}번 공급처 ${shieldLabel(slot.shieldNumber)}`;
            return <g key={slot.id} data-shield-slot={slot.id} data-empty={slot.shieldNumber===null} transform={`translate(${x} ${y})`} role={slot.shieldNumber===null?"img":"button"} tabIndex={slot.shieldNumber===null?undefined:0} aria-label={label} aria-pressed={slot.shieldNumber===null?undefined:shieldSelection?.slotId===slot.id} aria-disabled={slot.shieldNumber!==null&&!shieldSelection?.cost(slot.id)} className={slot.shieldNumber===null?"shield-slot empty":`shield-slot occupied ${shieldSelection?.cost(slot.id)?"direct-legal":"direct-unavailable"}`} onClick={slot.shieldNumber===null?undefined:()=>shieldSelection?.onSelect(slot.id)} onKeyDown={slot.shieldNumber===null?undefined:e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();shieldSelection?.onSelect(slot.id);}}}>
              <title>{label}{slot.shieldNumber===null?" · 보충 없음":(shields.effectsActive?" · 장착 시 능력 활성":" · 능력은 검증 모드에서 미적용")}</title><ShieldArt number={slot.shieldNumber}/>{showCosts&&slot.shieldNumber!==null&&(onAxis||i>0||pages===1)&&<g className="direct-cost shield-cost"><rect data-shield-cost x={-costWidth/2} y={costY} width={costWidth} height="14" rx="5"/>{workers?<WorkerCostGlyph count={workers} x={0} y={costY+(14-glyphSize)/2} size={glyphSize}/>:<text y={costY+10} textAnchor="middle">{workers===0?"무료":"불가"}</text>}</g>}{(!onAxis&&i===0&&pages===1&&!(showCosts&&slot.shieldNumber!==null&&costAbove))&&<text y={-40} textAnchor="middle" className="shield-depot-number">{depot.number}번</text>}
            </g>;})}
        </g>;})}
      <g data-phase-goods-content="true">
      <path d={`M${layout.panels.left+1} 118H${layout.panels.left+panelWidth-1}`} stroke="#c6ba8f" strokeWidth="1"/>
      <text x="60" y="44" className="common-small">단계 · 지역 완성 추가 점수</text>
      {(["A","B","C","D","E"] as const).map((phase,i)=><g key={phase} data-phase-score={phase}>
        <rect x={59+i*66} y="52" width="32" height="54" rx="13" fill={game.turn.phase===phase ? "#fff8dd" : "#e0d9b0"} stroke={game.turn.phase===phase ? "#826b3d" : "#c0b68d"}/>
        <text x={75+i*66} y="71" className="common-phase">{phase}</text><path d={`M${64+i*66} 78h22v17l-11 7-11-7z`} fill="#a64736"/><text x={75+i*66} y="93" textAnchor="middle" fontSize="14" fill="#fff1c7">{10-i*2}</text>
        <text x={75+i*66} y="113" textAnchor="middle" className="common-small">{phase===game.turn.phase ? "현재" : `${game.market.phaseGoods[phase].length}개`}</text>
      </g>)}
      <g data-round-goods="true"><text x="60" y="143" className="common-small">라운드 상품 · 공급 완료 / 다음 공급</text>
      {Array.from({length:5},(_,i)=>{const waiting=i>=5-game.market.roundGoods.length,goods=waiting?((game.market.revealedGoods??game.market.revealedPhaseGoods?.[game.turn.phase])?.[i]??game.market.roundGoods[i-(5-game.market.roundGoods.length)]):null;return <g key={i} data-round-supply={i+1} data-supplied={!waiting}><rect x={55+i*66} y="149" width="54" height="68" rx="5" fill={game.turn.round===i+1?"#f4dda1":"none"} stroke={game.turn.round===i+1?"#9b7135":"none"}/><text x={82+i*66} y="211" textAnchor="middle" fontSize="9" fill="#665035">{i+1}R{waiting?" 대기":" 공급완료"}</text>{goods ? <GoodsArt data-motion-piece={`round-goods:${goods.id}`} value={goods.type} x={56+i*66} y={150} width="52" height="52"/> : waiting ? <GoodsBackArt x={56+i*66} y={150} width="52" height="52" aria-label="미공개 라운드 상품"/> : <rect x={56+i*66} y={150} width="52" height="52" rx="2" fill="#e3dec0" stroke="#c6bb93" strokeDasharray="3 3"/>}</g>;})}
      </g></g>
      <g data-turn-order-content="true"><text x={trackStart-5} y="44" className="common-small">선박 순서 트랙 · 앞 →</text>
      {trackPositions.map(position=>{const x=trackStart+position*trackWidth/(trackPositions.length-1);const space=game.turn.orderTrack.find(s=>s.position===position);return <g key={position}><circle cx={x} cy="82" r="12" fill="#fff9df" stroke="#b7ab83"/><text x={x} y="86" textAnchor="middle" fontSize="9" fill="#918465">{position}</text>{space && [...space.players].reverse().map(id=>{const player=game.players.find(p=>p.id===id)!;const j=space.players.indexOf(id);return <circle key={id} cx={x} cy={82-(space.players.length-1-j)*4} r="9" fill={playerPaint(player).fill} stroke="#f4e5b5"><title>{`${player.name} · 위치 ${position} · 위에서 ${j+1}번째`}</title></circle>;})}</g>;})}
      {game.players.map((p,i)=>{const x=trackStart+(i%2)*trackWidth/2;return <g key={p.id}><circle cx={x} cy={137+Math.floor(i/2)*35} r="5" fill={playerPaint(p).fill}/><text x={x+15} y={141+Math.floor(i/2)*35} fontSize="11" fill={playerPaint(p).ink}>{p.name.slice(0,8)}{p.id===game.turn.activePlayerId ? " ◀" : ""}</text></g>;})}</g>
      <g><WhiteDie x={60} y={265} value={game.dice.whiteDie}/><text x="83" y="269" className="common-small">흰 주사위</text></g>
      {game.market.numberedDepots.map(depot=>{const [baseX,y]=depotCenters[depot.number-1];const x=baseX;return <g key={depot.number} data-depot={depot.number} aria-label={`${depot.number}번 공급처 상품 ${depot.goods.length}개`}>
        <GoodsSpace key={`${game.revision}:${game.turn.pendingChoice?.id}:${goodsDepot===depot.number}`} number={depot.number} goods={depot.goods} x={x} y={y} options={goodsOptions?.(depot.number)}
         guide={goodsGuide} choosing={goodsDepot===depot.number} onAction={onGoods} onSelecting={onGoodsSelecting}/>
        <WhiteDie x={x+(depot.number===2||depot.number===3?52:depot.number===5||depot.number===6?-52:0)} y={y-52} value={depot.number}/>
        {depot.slots.map((slot,i)=>{const [tx,ty]=slotCenter(depot.number,i,depot.slots.length);return slot.tileId ? selected(slot.tileId,tx,ty,tileWidth,`${depot.number}번 공급처 ${titleFor(slot.tileId)}`) : <g key={slot.id}><polygon data-numbered-empty="true" points={hex(tx,ty,tileWidth)} fill={terrainPaint[slot.requiredType]} fillOpacity=".45" stroke="#b4ac85" strokeDasharray="3 3"/><title>{`${terrainNames[slot.requiredType]} 빈 공급 칸`}</title></g>;})}
      </g>;})}
      <g transform={`translate(${325-215} ${playCenter.y-398})`}><InnStack width={tileWidth} game={game} onSelect={onSelect} canBuy={id=>!!actionFor(id)}/></g>
      <g data-black-depot="true">

        <g data-market-price="black" aria-label="검은 공급처 가격 · 은화 2개" pointerEvents="none" transform={`translate(${Math.max(playCenter.x,...blackSlots.map(([x])=>x))+tileWidth/2+18} ${playCenter.y-13})`}>
          <ResourceGlyph type="silver" x={0} y={0} size={26}/><ResourceGlyph type="silver" x={32} y={0} size={26}/>
        </g>
        {game.market.blackDepot.map((id,i)=>{const [x,y]=blackSlots[i];return <g key={`black-${i}`}><polygon data-black-space={i} points={hex(x,y)} fill="#393b30" stroke="none"/>{id ? selected(id,x,y,tileWidth,`검은 공급처 ${titleFor(id)}`) : <polygon points={hex(x,y,50)} fill="none" stroke="#898168" strokeDasharray="3 3"/>}</g>;})}
      </g>
      <g data-region-score-panel="true" transform={`translate(${layout.panels.left} ${layout.panels.bottom})`}>
        <ScorePages player={game.players.find(p=>p.id===game.turn.activePlayerId)??game.players[0]} vineyards={game.vineyards} label="공용 점수판" width={panelWidth}/>
      </g>
      <g data-color-bonuses="true" transform={`translate(${rightPanelX} ${layout.panels.bottom})`}>
        {(["castle","mine","ship","livestock","building","monastery"] as const).map((type,i)=>{
          const center={x:panelWidth*(i%3+.5)/3,y:layout.panels.bottomHeight*(Math.floor(i/3)+.5)/2};
          const remaining=game.market.bonusTiles.filter(b=>b.color===type);
          return <g key={type} data-bonus-stack={type} aria-label={`${BONUS_NAMES[type]} 남은 영지 완성 보상`}>
            {(['second','first'] as const).map(rank=>{const bonus=remaining.find(b=>b.rank===rank);const size=rank==='second'?49.5:66;return bonus&&<g key={rank} data-supply-bonus={bonus.id} data-motion-piece={`bonus:${bonus.id}`}><EstateBonusArt bonus={bonus} size={size} x={center.x-size/2} y={center.y-size/2}/></g>;})}
          </g>;
        })}
      </g>
      <text x={475} y={1020} textAnchor="middle" className="common-small">{game.turn.phase}단계 · {game.turn.round}라운드</text>
    </svg></div></BoardViewport>
  </section>;
}
