"use client";
import {useEffect,useRef,useState} from 'react';
import type {GameAction} from '../game/types';

export function purchaseMethod(action:GameAction){
 if(action.type==='use-monastery-six')return '수도원 6번 · 일꾼 2개로 구매';
 if(action.type==='extension'&&action.extensionId==='shields')return '방패 21번 · 은화 2개로 구매';
 return '은화 2개로 구매';
}
export function tilePurchaseId(action:GameAction):string|undefined{
 if(action.type==='use-monastery-six'||action.type==='buy-black-tile')return action.tileId;
 if(action.type==='extension'&&(action.extensionId==='shields'&&action.command==='buy-rival-tile'||action.extensionId==='vineyards'&&action.command==='buy'))return (action.payload as {tileId:string}).tileId;
}
export function purchaseDestination(actions:readonly GameAction[],purchase:GameAction,storageSlot:number){
 const id=tilePurchaseId(purchase);
 return actions.find(action=>tilePurchaseId(action)===id&&purchaseMethod(action)===purchaseMethod(purchase)&&
  (action.type==='buy-black-tile'||action.type==='use-monastery-six'?action.storageSlot:
   action.type==='extension'?(action.payload as {storageSlot?:number}).storageSlot:undefined)===storageSlot)??null;
}
/** Several legal storage destinations are still one payment method. */
export function useSupplyPurchase(version:object|string,onPurchase:(action:GameAction)=>void,onUnavailable:()=>void){
 const [pending,setPending]=useState<{version:object|string;id:string;actions:readonly GameAction[]}|null>(null);
 const last=useRef<{version:object|string;id:string;at:number}|null>(null);
 const single=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
 useEffect(()=>()=>clearTimeout(single.current),[version]);
 useEffect(()=>{const reset=()=>{last.current=null;};const multi=(e:PointerEvent)=>{if(!e.isPrimary)reset();};for(const type of ['scroll','wheel','pointercancel'])window.addEventListener(type,reset,true);window.addEventListener('pointerdown',multi,true);return()=>{for(const type of ['scroll','wheel','pointercancel'])window.removeEventListener(type,reset,true);window.removeEventListener('pointerdown',multi,true);};},[]);
 const current=pending?.version===version?pending:null;
 function choose(action:GameAction){if(current?.actions.includes(action)){cancel();onPurchase(action);}}
 function tap(id:string,actions:readonly GameAction[],keyboard=false,onSingle?:()=>void){
  if(current?.id===id&&!keyboard)return;
  if(onSingle&&(keyboard||!actions.length)){cancel();onSingle();return;}
  const previous=last.current,now=Date.now();
  if(keyboard||previous?.version===version&&previous.id===id&&now-previous.at<=400){
   cancel();
   const byMethod=new Map<string,GameAction>();
   for(const action of actions){const method=purchaseMethod(action);if(tilePurchaseId(action)===id&&!byMethod.has(method))byMethod.set(method,action);}
   const methods=[...byMethod.values()];
   if(methods.length===1)onPurchase(methods[0]);
   else if(methods.length>1)setPending({version,id,actions:methods});
   else onUnavailable();
   return;
  }
  last.current={version,id,at:now};
  clearTimeout(single.current);
  if(onSingle)single.current=setTimeout(()=>{last.current=null;onSingle();},410);
  if(current)setPending(null);
 }
 function cancel(){clearTimeout(single.current);last.current=null;setPending(null);}
 const dialog=current?<section role="dialog" aria-label="구매 방법 선택" className="supply-purchase-options"><strong>구매 방법 선택</strong>{current.actions.map(a=><button key={purchaseMethod(a)} onClick={()=>choose(a)}>{purchaseMethod(a)}</button>)}<button onClick={cancel}>취소</button></section>:null;
 return {tap,cancel,selected:current?.id??null,dialog};
}
