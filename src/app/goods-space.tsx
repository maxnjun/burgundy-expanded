"use client";
import {useState} from 'react';
import type {GameAction,GoodsTile} from '../game/types';
import {GoodsArt} from './tile-art';
import type {ShipGoodsGuideData} from './ship-goods-guide';

export interface GoodsOption {action:GameAction;goodsIds:readonly string[]}
/** A depot click resolves one canonical bundle; overflow selects types, never individual cards. */
export function GoodsSpace({number,goods,x=0,y=0,options=[],guide,choosing,onAction,onSelecting}:{
 number:number;goods:readonly GoodsTile[];x?:number;y?:number;options?:readonly GoodsOption[];
 guide?:ShipGoodsGuideData;choosing?:boolean;onAction?:(a:GameAction)=>void;onSelecting?:(depot:number)=>void;
}){
 const open=!!choosing&&options.length>1;
 const [selected,setSelected]=useState<number[]>([]);
 const types=[...new Set(goods.map(g=>g.type))].sort();
 const contains=(o:GoodsOption,type:number)=>goods.filter(g=>g.type===type).every(g=>o.goodsIds.includes(g.id));
 const candidates=options.filter(o=>selected.every(t=>contains(o,t)));
 const key=(e:React.KeyboardEvent,run:()=>void)=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();e.stopPropagation();run();}};
 function chooseDepot(){if(options.length===1)onAction?.(options[0].action);else if(options.length)onSelecting?.(number);}
 function chooseType(type:number){if(selected.includes(type)){setSelected(selected.filter(t=>t!==type));return;}const next=candidates.filter(o=>contains(o,type));if(next.length===1)onAction?.(next[0].action);else if(next.length)setSelected([...selected,type]);}
 return <g className={`goods-space${options.length?' direct-legal':''}`} data-goods-selecting={open}>
  <rect data-goods-space={number} x={x-52} y={y-52} width="104" height="104" rx="2" fill="#fcf6df" stroke={options.length?'#ab782b':'#bbad7f'} strokeWidth={options.length?2:1} role="button" tabIndex={options.length?0:-1} aria-label={`${number}번 상품 보관함 선택`} aria-disabled={!options.length} onClick={chooseDepot} onKeyDown={e=>key(e,chooseDepot)}><title>{options.length?'이 공급처의 상품을 획득합니다.':'현재 상품 획득 대상으로 선택할 수 없습니다.'}</title></rect>
  {types.map((type,i)=>{
   const enabled=open&&(selected.includes(type)||candidates.some(o=>contains(o,type))&&!candidates.every(o=>contains(o,type)));
   const tx=x-50+(i%3)*34,ty=y-28+Math.floor(i/3)*36;
   const held=guide?.held.has(type);
   const trade=guide?.upcoming[0]?.goodsType===type?"next":guide?.upcoming.some(space=>space.goodsType===type)?"upcoming":undefined;
   return <g key={type} data-goods-held={held||undefined} data-goods-trade={trade} pointerEvents={open?undefined:'none'} role={open?'button':undefined} tabIndex={enabled?0:-1} aria-label={`${number}번 공급처 상품 ${type}번 종류 선택`} aria-pressed={open?selected.includes(type):undefined} aria-disabled={open?!enabled:undefined} onClick={()=>open?enabled&&chooseType(type):chooseDepot()} onKeyDown={e=>key(e,()=>open?enabled&&chooseType(type):chooseDepot())} className={enabled?'goods-type-selectable':''} style={{cursor:enabled||!open&&options.length?'pointer':undefined}}>
   {open&&<rect x={tx-1} y={ty-1} width="34" height="34" rx="3" fill={selected.includes(type)?'#d0e2aa':enabled?'#fff1b4':'#e5dfc9'} stroke={enabled?'#a37831':'#c4b998'}/>}
   <GoodsArt data-motion-piece={`depot-goods:${number}:${type}`} value={type} x={tx} y={ty} width="32" height="32"/><g pointerEvents="none"><rect x={tx+18} y={ty} width="14" height="10" rx="2" fill="#fff5d6"/><text x={tx+25} y={ty+8} textAnchor="middle" fontSize="8" fill="#59422b">×{goods.filter(g=>g.type===type).length}</text></g>
   {trade&&<rect className="goods-trade-frame" aria-hidden="true" pointerEvents="none" x={tx-.7} y={ty-.7} width="33.4" height="33.4" rx="2.5" fill="none"/>}
   {held&&<g aria-hidden="true" pointerEvents="none" transform={`translate(${tx+4} ${ty+28})`}>
    <circle r="4.6" fill="#286034" stroke="#fff5d9" strokeWidth="1"/>
    <path d="m-2 0 1.4 1.4 2.7-3" fill="none" stroke="#fff" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round"/>
   </g>}
  </g>;})}
  {!goods.length&&<text x={x} y={y+6} textAnchor="middle" fontSize="10" pointerEvents="none" fill="#84795f">상품</text>}
  <text x={x} y={y+50} textAnchor="middle" fontSize="9" pointerEvents="none" fill="#665035">{open?'가져올 종류 선택':`상품 ${goods.length}개`}</text>
 </g>;
}
