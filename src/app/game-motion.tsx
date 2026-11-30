"use client";

import {Component,createRef} from "react";
import {movementSpeed,playCue,subscribeFeedback,unlockFeedback,type Cue} from "./game-feedback";
import {movementDiff,type Gain,type MotionFrame,type Transfer} from "./movement-state";
import {resourceAssets} from "./resource-icon";
import {victoryShieldElement} from "./victory-shield";
import "./game-motion.css";

type Anchor={element:Element;rect:DOMRect;visible:boolean};
type Flight={transfer:Transfer;from?:Anchor;copy?:Element;angle:number};
type Change=ReturnType<typeof movementDiff>;
type Snapshot={change:Change;flights:Flight[];origins:Map<Gain,Anchor|undefined>}|null;
type Props={frame:MotionFrame|null};
const svgNS="http://www.w3.org/2000/svg";
const ease="cubic-bezier(.24,.72,.23,1)";
let spriteSerial=0;
const center=(rect:DOMRect)=>({x:rect.x+rect.width/2,y:rect.y+rect.height/2});
function viewportRect(){
 const view=window.visualViewport;
 return new DOMRect(view?.offsetLeft??0,view?.offsetTop??0,view?.width??document.documentElement.clientWidth,view?.height??innerHeight);
}

function rotation(element:Element){
 const matrix=element instanceof SVGGraphicsElement?element.getScreenCTM():null;
 return matrix?Math.atan2(matrix.b,matrix.a):0;
}

function visible(element:Element,rect:DOMRect){
 if(!rect.width||!rect.height||getComputedStyle(element).visibility==="hidden")return false;
 const view=viewportRect();
 let left=Math.max(rect.left,view.left),right=Math.min(rect.right,view.right);
 let top=Math.max(rect.top,view.top),bottom=Math.min(rect.bottom,view.bottom);
 if(left>=right||top>=bottom)return false;
 for(let parent=element.parentElement;parent&&parent!==document.body;parent=parent.parentElement){
  if(parent instanceof SVGElement)continue;
  const style=getComputedStyle(parent);
  const clipX=/auto|scroll|hidden|clip/.test(style.overflowX),clipY=/auto|scroll|hidden|clip/.test(style.overflowY);
  if(!clipX&&!clipY)continue;
  const clip=parent.getBoundingClientRect();
  if(clipX){left=Math.max(left,clip.left);right=Math.min(right,clip.right);}
  if(clipY){top=Math.max(top,clip.top);bottom=Math.min(bottom,clip.bottom);}
  if(left>=right||top>=bottom)return false;
 }
 return true;
}

// Follow the board-to-board direction, even when one board is scrolled out of its panel.
function beyondScreen(visibleRect:DOMRect,hiddenRect?:DOMRect){
 const view=viewportRect();
 const a=center(visibleRect),b=hiddenRect?center(hiddenRect):{x:a.x,y:a.y+1};
 const dx=b.x-a.x,dy=b.y-a.y||(!dx?1:0);
 const x=Math.max(view.left,Math.min(view.right,a.x)),y=Math.max(view.top,Math.min(view.bottom,a.y));
 const w=hiddenRect?.width??visibleRect.width,h=hiddenRect?.height??visibleRect.height;
 const tx=dx?((dx>0?view.right+w/2+4:view.left-w/2-4)-x)/dx:Infinity;
 const ty=dy?((dy>0?view.bottom+h/2+4:view.top-h/2-4)-y)/dy:Infinity;
 const t=Math.min(tx,ty);
 return new DOMRect(x+dx*t-w/2,y+dy*t-h/2,w,h);
}

function crossesScreen(from:DOMRect,to:DOMRect){
 const view=viewportRect(),a=center(from),b=center(to);
 let enter=0,exit=1;
 for(const [start,end,min,max] of [[a.x,b.x,view.left,view.right],[a.y,b.y,view.top,view.bottom]]){
  if(start===end){if(start<min||start>max)return false;continue;}
  const first=(min-start)/(end-start),last=(max-start)/(end-start);
  enter=Math.max(enter,Math.min(first,last));
  exit=Math.min(exit,Math.max(first,last));
 }
 return enter<exit;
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
  for(const name of ["data-motion-piece","data-motion-owner","data-motion-hidden","data-tile-help","tabindex","role"])node.removeAttribute(name);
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
 private active=new Map<string,{stop:()=>void;retarget:()=>void}>();
 private saleDisplays=new Map<Element,()=>void>();
 private layoutFrame=0;
 private pendingCues=new Set<()=>void>();
 private reduced:MediaQueryList|undefined;
 private unsubscribe:(()=>void)|undefined;
 private speed=1;

 componentDidMount(){
  window.addEventListener("pointerup",unlockFeedback,true);
  window.addEventListener("click",unlockFeedback,true);
  window.addEventListener("keydown",unlockFeedback,true);
  window.addEventListener("resize",this.trackLayout);
  window.addEventListener("scroll",this.trackLayout,true);
  window.visualViewport?.addEventListener("resize",this.trackLayout);
  window.visualViewport?.addEventListener("scroll",this.trackLayout);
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
  window.removeEventListener("resize",this.trackLayout);
  window.removeEventListener("scroll",this.trackLayout,true);
  window.visualViewport?.removeEventListener("resize",this.trackLayout);
  window.visualViewport?.removeEventListener("scroll",this.trackLayout);
  document.removeEventListener("visibilitychange",this.clear);
  this.reduced?.removeEventListener("change",this.refreshSpeed);
  this.unsubscribe?.();
  this.clear();
 }
 private refreshSpeed=()=>{const next=movementSpeed();if(this.speed!==next)this.clear();this.speed=next;};
 private trackLayout=()=>{
  if(!this.active.size||this.layoutFrame)return;
  this.layoutFrame=requestAnimationFrame(()=>{
   this.layoutFrame=0;
   for(const flight of this.active.values())flight.retarget();
  });
 };
 private clearFlights=()=>{
  cancelAnimationFrame(this.layoutFrame);this.layoutFrame=0;
  for(const flight of this.active.values())flight.stop();
  for(const release of this.saleDisplays.values())release();
  this.active.clear();this.layer?.remove();this.layer=undefined;
 };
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
 private sprite(key:string,content:Element,from:DOMRect,to:DOMRect,duration:number,delay:number,kind:string,vanish=false,hidden:readonly Element[]=[],angle=0,endRect?:()=>DOMRect|undefined,back?:Element){
  if(!this.speed||!Element.prototype.animate||document.hidden)return;
  this.active.get(key)?.stop();
  const layer=this.layer??=document.body.appendChild(document.createElement("div"));
  layer.className="game-motion-layer";
  layer.setAttribute("aria-hidden","true");
  const node=document.createElement("div");node.className=`game-motion-sprite game-motion-${kind}`;
  node.dataset.flight=key;
  const {width,height}=from;
  const sine=Math.abs(Math.sin(angle)),cosine=Math.abs(Math.cos(angle));
  const start=center(from);
  const transform=(rect:DOMRect)=>{
   const end=center(rect),scale=Math.min(rect.width/(width*cosine+height*sine),rect.height/(height*cosine+width*sine));
   return `translate3d(${end.x-start.x}px,${end.y-start.y}px,0) rotate(${angle}rad) scale(${scale})`;
  };
  Object.assign(node.style,{left:`${from.x}px`,top:`${from.y}px`,width:`${width}px`,height:`${height}px`});
  const hideUntilStart=kind==="silver"||kind==="worker"||kind==="value"||kind==="cost"||kind==="points"||kind==="trade";
  if(hideUntilStart)node.style.opacity="0";
  node.append(content);layer.append(node);
  const first={transform:"translate3d(0,0,0)",opacity:1,easing:ease};
  let last={transform:transform(to),opacity:vanish?0:1};
  const animation=node.animate([first,last],{duration,delay,fill:hideUntilStart?"forwards":"both"});
  const flip=back?[content.animate([{transform:"scaleX(1)"},{transform:"scaleX(0)",offset:.52},{transform:"scaleX(0)"}],{duration,delay,fill:"both"}),
   back.animate([{transform:"scaleX(0)"},{transform:"scaleX(0)",offset:.52},{transform:"scaleX(1)"}],{duration,delay,fill:"both"})]:[];
  if(back){node.classList.add("game-motion-flip");node.append(back);}
  const token=String(++spriteSerial);
  for(const el of hidden)el.setAttribute("data-motion-hidden",token);
  const clear=()=>{
   for(const el of hidden)if(el.getAttribute("data-motion-hidden")===token)el.removeAttribute("data-motion-hidden");
   animation.onfinish=animation.oncancel=null;
   for(const face of flip)face.cancel();
   animation.cancel();node.remove();this.active.delete(key);
   if(!layer.childElementCount){layer.remove();if(this.layer===layer)this.layer=undefined;}
  };
  animation.onfinish=animation.oncancel=clear;
  const retarget=()=>{
   const rect=endRect?.();
   if(!rect)return;
   const effect=animation.effect as KeyframeEffect;
   const progress=effect.getComputedTiming().progress??0;
   const next=transform(rect);
   if(next===last.transform||progress>=1)return;
   const style=getComputedStyle(node);
   last={...last,transform:next};
   effect.setKeyframes(progress>0?[first,{offset:progress,transform:style.transform,opacity:style.opacity,easing:ease},last]:[first,last]);
  };
  this.active.set(key,{stop:clear,retarget});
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
   if(from&&inFlight){
    const rect=inFlight.getBoundingClientRect();
    return {transfer,from:{...from,rect,visible:visible(inFlight,rect)},copy:art(from),angle:rotation(from.element)};
   }
   return {transfer,from,copy:art(from),angle:from?rotation(from.element):0};
  });
  const origins=new Map(change.gains.map(gain=>[gain,gain.origin&&locate(root,gain.origin.key,gain.origin.zone,gain.origin.player).anchor]));
  return {change,flights,origins};
 }
 componentDidUpdate({frame:before}:Props,_state:unknown,snapshot:Snapshot){
  const after=this.props.frame,root=this.host.current?.parentElement;
  if(!root||!after||!snapshot){if(before?.scope!==after?.scope||before?.ready!==after?.ready)this.clear();else this.trackLayout();return;}
  try{this.replay(root,snapshot);}catch{this.clear();}
  this.trackLayout();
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
   const actualFrom=t.cue==="trade"&&t.from?.zone==="sold"?locate(root,t.from.key,t.from.zone,t.from.player).anchor:from;
   const delay=(t.delay??0)*this.speed,duration=t.duration*this.speed;
   const endArt=t.from?.zone==="sold"||t.from?.zone==="trade"||!copy?art(to):undefined;
   const routeBack=t.cue==="trade"&&t.from?.zone==="sold";
   const content=routeBack?art(actualFrom)??endArt:endArt??copy;
   if(!content)continue;
   const old=actualFrom?.rect,end=to?.rect;
   const across=!!(old&&end&&!actualFrom?.visible&&!to?.visible&&crossesScreen(old,end));
   if(!actualFrom?.visible&&!to?.visible&&!across)continue;
   const source=actualFrom?.visible||across?old:beyondScreen(end!,old);
   if(!source)continue;
   const sale=t.to?.zone==="sold";
   const landing=(rect:DOMRect)=>{
    if(to?.element.matches("[data-motion-trade]")){
     const point=center(rect);
     return new DOMRect(point.x-source.width/2,point.y-source.height/2,source.width,source.height);
    }
    return rect;
   };
   const destination=end&&(to?.visible||across)?landing(end):beyondScreen(source,end);
   const hide=t.to?.zone==="sold"||t.to?.zone==="trade"||t.to?.key.startsWith("depot-goods:")?[]:target?.elements;
   let angle=0;
   if(copy&&old&&end&&(t.from?.zone==="vineyard"||t.to?.zone==="vineyard")){
    angle=rotation(to!.element)-fromAngle;
    if(angle>Math.PI)angle-=2*Math.PI;
    if(angle< -Math.PI)angle+=2*Math.PI;
   }
   const arrival=this.sprite(t.id,content,source,destination,duration,delay,t.cue,false,hide,angle,to?()=>{
    if(!to.element.isConnected)return;
    const rect=to.element.getBoundingClientRect();
    if(!rect.width||!rect.height)return;
    return visible(to.element,rect)||across?landing(rect):beyondScreen(source,rect);
   }:undefined,sale&&t.cue==="sell"?art(to):routeBack&&to?.element.matches("[data-goods-value]")?endArt:undefined);
   if(arrival)arrivals.set(t.id,arrival);
  }
  for(const [player,count] of change.saleCounts){
   const flights=change.transfers.filter(t=>t.cue==="sell"&&t.to?.player===player&&arrivals.has(t.id));
   const last=flights.at(-1),animation=last&&arrivals.get(last.id);
   const button=locate(root,`sold:${player}`,"sold",player).anchor?.element.closest("button");
   if(!animation||!button)continue;
   this.saleDisplays.get(button)?.();
   const badge=button.querySelector("b");
   badge?.setAttribute("data-previous-count",String(count));
   button.setAttribute("data-motion-sale-count",String(count));
   button.setAttribute("aria-busy","true");
   const release=()=>{
    if(this.saleDisplays.get(button)!==release)return;
    this.saleDisplays.delete(button);button.removeAttribute("data-motion-sale-count");button.removeAttribute("aria-busy");badge?.removeAttribute("data-previous-count");
   };
   this.saleDisplays.set(button,release);
   void animation.finished.then(release,release);
  }
  for(const t of change.transfers){
   const time=this.speed*(t.duration+(t.delay??0)),arrival=arrivals.get(t.id);
   if(t.cue!=="color"&&t.cue!=="region")sound(t.cue,time,arrival);
  }
  const targetArt=new Map(change.transfers.filter(t=>t.to).map(t=>[t.to!.key,t]));
  for(const gain of change.gains){
   const anchor=gain.origin&&locate(root,gain.origin.key,gain.origin.zone,gain.origin.player).anchor;
   const resource=gain.type!=="points"?locate(root,`resource:${gain.player}:${gain.type}`,undefined,gain.player).anchor:undefined;
   const score=locate(root,`score:${gain.player}`,undefined,gain.player).anchor;
   const cause=gain.origin&&targetArt.get(gain.origin.key);
   const starts=gain.value>0&&cause?(cause.delay??0)+Math.min(cause.duration,320):0;
   this.gain(gain,anchor??origins.get(gain),resource,score,sound,change.rewound,starts);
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
  if(value>0&&type!=="points"&&resource&&(resource.visible||origin?.visible)){
   const image=document.createElement("img");image.src=resourceAssets[type];
   const size=Math.min(32,Math.max(18,resource.rect.height));
   const square=(rect:DOMRect)=>{const point=center(rect);return new DOMRect(point.x-size/2,point.y-size/2,size,size);};
   const target=square(resource.rect);
   const source=origin?.visible?square(origin.rect):origin?beyondScreen(target,square(origin.rect)):new DOMRect(x-35-size/2,y+24-size/2,size,size);
   const resourceTarget=(rect:DOMRect)=>visible(resource.element,rect)?square(rect):beyondScreen(source,square(rect));
   arrival=this.sprite(`${player}:${type}`,image,source,resourceTarget(resource.rect),300*speed,starts*speed,type,false,[],0,()=>{
    const rect=resource.element.isConnected&&resource.element.getBoundingClientRect();
    if(rect&&rect.width&&rect.height)return resourceTarget(rect);
   });
  }
  gainSound(arrival);
  const shield=type==="points"&&value>0;
  const label=shield?victoryShieldElement(value):document.createElement("span");
  if(!shield)label.textContent=`${value>0?"+":"−"}${Math.abs(value)}`;
  const labelAt=value>0&&type!=="points"&&resource?.visible?resource.rect:rect;
  const start=shield?new DOMRect(x-19,y-38,38,41):new DOMRect(labelAt.x+labelAt.width/2-24,labelAt.y-16,48,24);
  const end=new DOMRect(start.x,start.y-31,start.width,start.height);
  const delay=speed*(starts+(type!=="points"&&value>0?300:0));
  this.sprite(`${player}:${type}:value`,label,start,end,(rewound?300:type==="points"?600:330)*speed,delay,shield?"points":value<0?"cost":"value",true);
 }
 render(){return <span ref={this.host} hidden/>;}
}
