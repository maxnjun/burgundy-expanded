"use client";

import {Component,createRef} from "react";
import {movementSpeed,playCue,subscribeFeedback,unlockFeedback,type Cue} from "./game-feedback";
import {movementDiff,type Gain,type MotionFrame,type Transfer} from "./movement-state";
import {resourceAssets} from "./resource-icon";
import "./game-motion.css";

type Anchor={element:Element;rect:DOMRect;visible:boolean};
type Flight={transfer:Transfer;from?:Anchor;copy?:Element;angle:number};
type Change=ReturnType<typeof movementDiff>;
type Snapshot={change:Change;flights:Flight[];origins:Map<Gain,Anchor|undefined>}|null;
type Props={frame:MotionFrame|null};
const svgNS="http://www.w3.org/2000/svg";
const ease="cubic-bezier(.24,.72,.23,1)";
let spriteSerial=0;
function rotation(element:Element){
 const matrix=element instanceof SVGGraphicsElement?element.getScreenCTM():null;
 return matrix?Math.atan2(matrix.b,matrix.a):0;
}

function visible(element:Element,rect:DOMRect){
 if(!rect.width||!rect.height||getComputedStyle(element).visibility==="hidden")return false;
 const viewport=window.visualViewport;
 const left=viewport?.offsetLeft??0,top=viewport?.offsetTop??0;
 const width=viewport?.width??document.documentElement.clientWidth,height=viewport?.height??innerHeight;
 if(rect.right<=left||rect.bottom<=top||rect.left>=left+width||rect.top>=top+height)return false;
 for(let parent=element.parentElement;parent&&parent!==document.body;parent=parent.parentElement){
  if(parent instanceof SVGElement)continue;
  const style=getComputedStyle(parent);
  const clipX=/auto|scroll|hidden|clip/.test(style.overflowX),clipY=/auto|scroll|hidden|clip/.test(style.overflowY);
  if(!clipX&&!clipY)continue;
  const clip=parent.getBoundingClientRect();
  if(clipX&&(rect.right<=clip.left||rect.left>=clip.right)||clipY&&(rect.bottom<=clip.top||rect.top>=clip.bottom))return false;
 }
 return true;
}

function locate(root:Element,key:string,zone?:string,player?:string){
 const selector=`[data-motion-piece="${CSS.escape(key)}"]`;
 const scene=player?`[data-player-id="${CSS.escape(player)}"]`:null;
 const query=scene?`${scene} ${selector},${selector}[data-motion-owner="${CSS.escape(player!)}"]`
  :zone==="market"||zone?.endsWith("market")?`.common-board-panel ${selector},.vineyard-supply ${selector}`:selector;
 const elements=Array.from(root.querySelectorAll(query));
 if(zone==="trade"&&key.startsWith("trade:")){
  const panel=root.querySelector(`[data-motion-trade="${CSS.escape(player??"")}"]`);
  if(!elements.length&&panel)elements.push(panel);
 }
 if(zone==="vineyard"||zone==="storage")for(let i=elements.length-1;i>=0;i--){
  const element=elements[i];
  if(zone==="storage"&&element.closest("[data-vine-slot]")||zone==="vineyard"&&!element.matches("[data-vine-placement-art]"))elements.splice(i,1);
 }
 const anchors=elements.map(element=>{const rect=element.getBoundingClientRect();return {element,rect,visible:visible(element,rect)};});
 return {anchor:anchors.find(a=>a.visible)??anchors.find(a=>a.rect.width&&a.rect.height),elements};
}

function art(anchor:Anchor|undefined):Element|undefined{
 if(!anchor)return;
 const {element,rect}=anchor;
 let body:Element;
 if(element instanceof SVGGraphicsElement && !(element instanceof SVGSVGElement)){
  const matrix=element.getScreenCTM();
  if(!matrix||!rect.width||!rect.height)return;
  body=document.createElementNS(svgNS,"svg");
  body.setAttribute("viewBox",`0 0 ${rect.width} ${rect.height}`);
  const wrapper=document.createElementNS(svgNS,"g");
  wrapper.setAttribute("transform",`matrix(${matrix.a} ${matrix.b} ${matrix.c} ${matrix.d} ${matrix.e-rect.left} ${matrix.f-rect.top})`);
  const graphic=element.cloneNode(true) as Element;
  graphic.removeAttribute("transform");
  wrapper.append(graphic);body.append(wrapper);
 }else {
  const graphic=element.matches("svg,img")?element:element.querySelector("svg,img");
  if(!graphic)return;
  body=graphic.cloneNode(true) as Element;
  body.removeAttribute("style");
  for(const attr of ["x","y","width","height"])body.removeAttribute(attr);
 }
 const nodes=[body,...body.querySelectorAll("*")];
 const ids=new Map<string,string>(),prefix=`flight-${++spriteSerial}-`;
 for(const node of nodes){if(node.id){ids.set(node.id,prefix+node.id);node.id=prefix+node.id;}}
 for(const node of nodes){
  for(const name of ["data-motion-piece","data-motion-owner","data-tile-help","tabindex","role"])node.removeAttribute(name);
  for(const name of node.getAttributeNames()){
   const value=node.getAttribute(name)!;
   const rewritten=value.replace(/url\(#([^)]*)\)/g,(whole,id:string)=>ids.has(id)?`url(#${ids.get(id)})`:whole);
   if(rewritten!==value)node.setAttribute(name,rewritten);
   if((name==="href"||name==="xlink:href")&&value.startsWith("#")&&ids.has(value.slice(1)))node.setAttribute(name,`#${ids.get(value.slice(1))}`);
  }
 }
 return body;
}

function isNewAction(before:MotionFrame|null,after:MotionFrame|null){
 return !!(before?.ready&&after?.ready&&before.scope===after.scope&&before.revision!==after.revision&&Math.abs(before.revision-after.revision)<=12);
}

/** React captures the old SVG before any action commit mutates the host DOM. */
export class GameMotion extends Component<Props,Record<string,never>,Snapshot>{
 private host=createRef<HTMLSpanElement>();
 private layer:HTMLDivElement|undefined;
 private active=new Map<string,()=>void>();
 private pendingCues=new Set<()=>void>();
 private reduced:MediaQueryList|undefined;
 private unsubscribe:(()=>void)|undefined;
 private speed=1;

 componentDidMount(){
  window.addEventListener("pointerup",unlockFeedback,true);
  window.addEventListener("click",unlockFeedback,true);
  window.addEventListener("keydown",unlockFeedback,true);
  window.addEventListener("resize",this.clear);
  window.addEventListener("scroll",this.clearFlights,true);
  window.visualViewport?.addEventListener("resize",this.clear);
  document.addEventListener("visibilitychange",this.clear);
  this.reduced=matchMedia("(prefers-reduced-motion: reduce)");
  this.reduced.addEventListener("change",this.refreshSpeed);
  this.unsubscribe=subscribeFeedback(this.refreshSpeed);
  this.refreshSpeed();
 }
 componentWillUnmount(){
  window.removeEventListener("pointerup",unlockFeedback,true);
  window.removeEventListener("click",unlockFeedback,true);
  window.removeEventListener("keydown",unlockFeedback,true);
  window.removeEventListener("resize",this.clear);
  window.removeEventListener("scroll",this.clearFlights,true);
  window.visualViewport?.removeEventListener("resize",this.clear);
  document.removeEventListener("visibilitychange",this.clear);
  this.reduced?.removeEventListener("change",this.refreshSpeed);
  this.unsubscribe?.();
  this.clear();
 }
 private refreshSpeed=()=>{const next=movementSpeed();if(this.speed!==next)this.clear();this.speed=next;};
 private clearFlights=()=>{for(const stop of this.active.values())stop();this.active.clear();this.layer?.remove();this.layer=undefined;};
 private clear=()=>{for(const cancel of this.pendingCues)cancel();this.clearFlights();};
 private cue(cue:Cue,wait=0,animation?:Animation){
  if(!animation&&!wait){playCue(cue);return;}
  const due=performance.now()+wait;
  let timer:ReturnType<typeof setTimeout>|undefined;
  const cancel=()=>{clearTimeout(timer);this.pendingCues.delete(cancel);};
  const play=()=>{if(this.pendingCues.has(cancel)){cancel();playCue(cue);}};
  this.pendingCues.add(cancel);
  if(animation){
   void animation.finished.then(play,()=>{
    if(this.pendingCues.has(cancel))timer=setTimeout(play,Math.max(0,due-performance.now()));
   });
  }else timer=setTimeout(play,wait);
 }
 private sprite(key:string,content:Element,from:DOMRect,to:DOMRect,duration:number,delay:number,kind:string,vanish=false,hidden:readonly Element[]=[],angle=0){
  if(!this.speed||!Element.prototype.animate||document.hidden)return;
  this.active.get(key)?.();
  const layer=this.layer??=document.body.appendChild(document.createElement("div"));
  layer.className="game-motion-layer";
  layer.setAttribute("aria-hidden","true");
  const node=document.createElement("div");node.className=`game-motion-sprite game-motion-${kind}`;
  node.dataset.flight=key;
  const {width,height}=from;
  const x=to.x+to.width/2-from.x-width/2,y=to.y+to.height/2-from.y-height/2;
  const sine=Math.abs(Math.sin(angle)),cosine=Math.abs(Math.cos(angle));
  const targetScale=Math.min(to.width/(width*cosine+height*sine),to.height/(height*cosine+width*sine));
  Object.assign(node.style,{left:`${from.x}px`,top:`${from.y}px`,width:`${width}px`,height:`${height}px`});
  const hideUntilStart=kind==="silver"||kind==="worker"||kind==="value"||kind==="cost";
  if(hideUntilStart)node.style.opacity="0";
  node.append(content);layer.append(node);
  const animation=node.animate([
   {transform:"translate3d(0,0,0)",opacity:1},
   {transform:`translate3d(${x}px,${y}px,0) rotate(${angle}rad) scale(${targetScale})`,opacity:vanish?0:1},
  ],{duration,delay,easing:ease,fill:hideUntilStart?"forwards":"both"});
  const token=String(++spriteSerial);
  for(const el of hidden)el.setAttribute("data-motion-hidden",token);
  const clear=()=>{
   for(const el of hidden)if(el.getAttribute("data-motion-hidden")===token)el.removeAttribute("data-motion-hidden");
   animation.onfinish=animation.oncancel=null;
   animation.cancel();node.remove();this.active.delete(key);
   if(!layer.childElementCount){layer.remove();if(this.layer===layer)this.layer=undefined;}
  };
  animation.onfinish=animation.oncancel=clear;
  this.active.set(key,clear);
  return animation;
 }
 getSnapshotBeforeUpdate({frame:before}:Props):Snapshot{
  const after=this.props.frame,root=this.host.current?.parentElement;
  if(!root||!before||!after||!isNewAction(before,after)||document.hidden)return null;
  try{return this.capture(root,before,after);}catch{return null;}
 }
 private capture(root:Element,before:MotionFrame,after:MotionFrame):NonNullable<Snapshot>{
  const change=movementDiff(before,after);
  if(!this.speed)return {change,flights:[],origins:new Map()};
  const flights=change.transfers.map(transfer=>{
   const from=transfer.from&&locate(root,transfer.from.key,transfer.from.zone,transfer.from.player).anchor;
   const inFlight=this.layer?.querySelector(`[data-flight="${CSS.escape(transfer.id)}"]`);
   return {transfer,from:from&&inFlight?{...from,rect:inFlight.getBoundingClientRect(),visible:true}:from,copy:from&&(from.visible||inFlight)?art(from):undefined,angle:from?rotation(from.element):0};
  });
  const origins=new Map(change.gains.map(gain=>[gain,gain.origin&&locate(root,gain.origin.key,gain.origin.zone,gain.origin.player).anchor]));
  return {change,flights,origins};
 }
 componentDidUpdate({frame:before}:Props,_state:unknown,snapshot:Snapshot){
  const after=this.props.frame,root=this.host.current?.parentElement;
  if(!root||!after||!snapshot){if(before?.scope!==after?.scope||before?.ready!==after?.ready)this.clear();return;}
  try{this.replay(root,snapshot);}catch{this.clear();}
 }
 private replay(root:Element,{change,flights,origins}:NonNullable<Snapshot>){
  const cues=new Map<Cue,{time:number;animation?:Animation}[]>();
  const sound=(cue:Cue,time:number,animation?:Animation)=>{
   const notes=cues.get(cue)??[];
   if(!notes.length||cue==="goods"&&notes.length<4&&time-notes.at(-1)!.time>=55)notes.push({time,animation});
   cues.set(cue,notes);
  };
  const arrivals=new Map<string,Animation>();
  for(const {transfer:t,from,copy,angle:fromAngle} of flights){
   const target=t.to&&locate(root,t.to.key,t.to.zone,t.to.player),to=target?.anchor;
   const delay=(t.delay??0)*this.speed,duration=t.duration*this.speed;
   const endArt=t.from?.zone==="sold"||t.from?.zone==="trade"||!copy?art(to):undefined;
   const content=endArt??copy;
   if(!content)continue;
   const outdoorFallback=to?.visible&&!from?.visible;
   const end=to?.visible?to.rect:undefined;
   const old=from?.visible?from.rect:undefined;
   if(!end&&!old)continue;
   const destination=end??new DOMRect(old!.x+old!.width*.14,old!.y-old!.height*.15,old!.width*.72,old!.height*.72);
   const source=old??new DOMRect(end!.x+end!.width*.13,end!.y-end!.height*.25,end!.width*.74,end!.height*.74);
   const hide=t.to?.zone==="sold"||t.to?.zone==="trade"||t.to?.key.startsWith("depot-goods:")?[]:target?.elements;
   let angle=0;
   if(copy&&old&&end&&(t.from?.zone==="vineyard"||t.to?.zone==="vineyard")){
    angle=rotation(to!.element)-fromAngle;
    if(angle>Math.PI)angle-=2*Math.PI;
    if(angle< -Math.PI)angle+=2*Math.PI;
   }
   const arrival=this.sprite(t.id,content,source,destination,duration,delay,t.cue,!!t.vanish||!end,hide,angle);
   if(arrival)arrivals.set(t.id,arrival);
   if(outdoorFallback)this.layer?.lastElementChild?.setAttribute("data-motion-nearby","");
  }
  for(const t of change.transfers){
   const time=this.speed*(t.duration+(t.delay??0)),arrival=arrivals.get(t.id);
   if(t.cue!=="color"&&t.cue!=="region")sound(t.cue,time,arrival);
   if(t.cue==="trade")sound("sell",time,arrival);
  }
  const targetArt=new Map(change.transfers.filter(t=>t.to).map(t=>[t.to!.key,t]));
  for(const gain of change.gains){
   const anchor=gain.origin&&locate(root,gain.origin.key,gain.origin.zone,gain.origin.player).anchor;
   const resource=gain.type!=="points"?locate(root,`resource:${gain.player}:${gain.type}`,undefined,gain.player).anchor:undefined;
   const score=locate(root,`score:${gain.player}`,undefined,gain.player).anchor;
   const cause=gain.origin&&targetArt.get(gain.origin.key);
   const starts=gain.value>0&&cause?(cause.delay??0)+Math.min(cause.duration,320):0;
   this.gain(gain,anchor?.visible?anchor:origins.get(gain),resource,score,sound,change.rewound,starts);
   if(!change.rewound&&gain.value<0&&gain.type==="silver"&&cause)sound("silver",this.speed*(cause.duration+(cause.delay??0)),arrivals.get(cause.id));
  }
  if(change.rewound){this.cue("undo");return;}
  if(change.finishCue)this.cue(change.finishCue,change.finishCue==="finish"?0:this.speed*200);
  else if(change.reward)this.cue(change.reward,this.speed*(change.reward==="color"?400:135));
  for(const [cue,notes] of cues){
   if(change.finishCue==="finish"||cue==="points"&&(change.reward||change.finishCue))continue;
   for(const {time,animation} of notes)this.cue(cue,time,animation);
  }
 }
 private gain(gain:Gain,origin:Anchor|undefined,resource:Anchor|undefined,score:Anchor|undefined,sound:(cue:Cue,ms:number,animation?:Animation)=>void,rewound:boolean,starts:number){
  const {type,value,player}=gain,speed=this.speed;
  const gainSound=(arrival?:Animation)=>{
   if(value>0)sound(type,rewound?0:speed*(starts+(type==="points"?0:300)),arrival);
  };
  const aim=resource?.visible?resource:score?.visible?score:undefined;
  const anchor=type==="points"||value>0?(origin?.visible?origin:aim):aim;
  if(!anchor||!speed){gainSound();return;}
  const rect=anchor.rect,x=rect.x+rect.width/2,y=rect.y+rect.height/2;
  let arrival:Animation|undefined;
  if(value>0&&type!=="points"&&resource?.visible){
   const image=document.createElement("img");image.src=resourceAssets[type];
   const size=Math.min(32,Math.max(18,resource.rect.height));
   const target=new DOMRect(resource.rect.x+resource.rect.width/2-size/2,resource.rect.y+resource.rect.height/2-size/2,size,size);
   const startX=origin?.visible?x:x-35,startY=origin?.visible?y:y+24;
   arrival=this.sprite(`${player}:${type}`,image,new DOMRect(startX-size/2,startY-size/2,size,size),target,300*speed,starts*speed,type);
  }
  gainSound(arrival);
  const label=document.createElement("span");label.textContent=`${value>0?"+":"−"}${Math.abs(value)}`;
  const labelAt=value>0&&type!=="points"&&resource?.visible?resource.rect:rect;
  const start=new DOMRect(labelAt.x+labelAt.width/2-24,labelAt.y+(type==="points"?-8:-16),48,24);
  const end=new DOMRect(start.x,start.y-31,start.width,start.height);
  const delay=speed*(starts+(type!=="points"&&value>0?300:0));
  this.sprite(`${player}:${type}:value`,label,start,end,(rewound?300:type==="points"?600:330)*speed,delay,value<0?"cost":"value",true);
 }
 render(){return <span ref={this.host} hidden/>;}
}
