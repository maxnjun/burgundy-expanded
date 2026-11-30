import {purchaseTile} from './purchase-gesture';
import {expect,test,type Page,type TestInfo,type Locator} from "@playwright/test";
import {placed,setup,step} from "../fixtures/shields";
import {customGame,customMount,moveTile} from "../fixtures/custom-rules";
import {completionReady,completionAction} from "../fixtures/estate-bonuses";
import {setupCustomTrade} from "../../src/game/custom-trade-routes";
import {serializeSavedGame} from "../../src/game/save";
import {directActions} from "../../src/game/direct-actions";
import type {GameState} from "../../src/game/types";
import {movementDiff,localMotionFrame} from "../../src/app/movement-state";
import {shieldLayout} from "../../src/game/shields";
import {join} from "node:path";
import {prepareTileEffect} from "../../src/game/core/effects";

type Flight={id:string;time:number;duration:number;end:string;x:number;y:number;opacity:string;landed?:number};
type Note={time:number;signal:boolean;volume:number};
declare global {interface Window {flightAudit:Flight[]; cueAudit:Note[];recordRequestedScroll:(method:string)=>void}}

const stored=(page:Page)=>page.evaluate(()=>JSON.parse(localStorage.getItem("burgundy-expanded:local-v1")!).game as GameState);
const capture=(page:Page)=>page.evaluate(()=>({flights:window.flightAudit,notes:window.cueAudit}));

async function seed(page:Page,game:GameState,view:{zoom?:number;hotseat?:boolean;computerPlayerIds?:string[];computerPaused?:boolean}={}){
 const text=serializeSavedGame({format:"burgundy-local-v1",randomAlgorithm:"counter-v1",game,logs:[],view:{zoom:.6,commonZoom:.5,hotseat:true,focus:false,table:true,boardZooms:{},...view}});
 await page.addInitScript(save=>{
  if(!sessionStorage.getItem("motion-seeded")){
   localStorage.setItem("burgundy-expanded:local-v1",save);
   localStorage.setItem("burgundy-expanded:pinned-guidance-v1","off");
   sessionStorage.setItem("motion-seeded","1");
  }
  window.flightAudit=[];window.cueAudit=[];
  const animate=Element.prototype.animate;
  Element.prototype.animate=function(frames,options){
   const animation=animate.call(this,frames,options);
   if(this instanceof HTMLElement&&this.dataset.flight&&Array.isArray(frames)&&typeof options==="object"){
    const flight:Flight={id:this.dataset.flight,time:performance.now(),duration:Number(options.duration),end:String(frames[1].transform),x:parseFloat(this.style.left),y:parseFloat(this.style.top),opacity:getComputedStyle(this.parentElement!).pointerEvents};
    window.flightAudit.push(flight);
    void animation.finished.then(()=>{flight.landed=performance.now();},()=>{});
   }
   return animation;
  };
  const Context=window.AudioContext??(window as Window&{webkitAudioContext?:typeof AudioContext}).webkitAudioContext;
  if(!Context){
   const play=HTMLMediaElement.prototype.play;
   HTMLMediaElement.prototype.play=function(){
    const playback=play.call(this),{muted,src,volume}=this,time=performance.now();
    if(src.endsWith(".wav")&&!muted&&this.duration>4)return playback.then(()=>{
     window.cueAudit.push({time,volume,signal:this.duration>4});
    });
    return playback;
   };
  }else{
   const gains=new WeakMap<AudioContext,GainNode>();
   const createGain=Context.prototype.createGain;
   Context.prototype.createGain=function(){const node=createGain.call(this);gains.set(this,node);return node;};
   const create=Context.prototype.createBufferSource;
   Context.prototype.createBufferSource=function(){
    const source=create.call(this),start=source.start.bind(source);
    source.start=(...args)=>{
     if(source.buffer?.sampleRate===22050)window.cueAudit.push({time:performance.now(),volume:gains.get(this)?.gain.value??0,signal:source.buffer.getChannelData(0).some(x=>Math.abs(x)>.01)});
     return start(...args);
    };
    return source;
   };
  }
 },text);
 await page.goto("/");
 await expect(page.locator("main")).toHaveAttribute("data-hotseat",String(view.hotseat??true));
 await expect.poll(async()=>(await stored(page)).revision).toBe(game.revision);
}

test("physical tile acquisition uses measured endpoints, lands, and Undo flies back",async({page})=>{
 const g=setup(),id=g.turn.activePlayerId!;
 const take=directActions(g,id).find(a=>a.type==="use-die"&&a.intent.kind==="take-tile"&&a.adjustment.workersSpent===0);
 assertTake(take);
 const die=g.dice.players[id].findIndex(d=>d.id===take.dieId)+1;
 const tileId=take.intent.tileId;
 // Use the app's board coordinates in a tall viewport so both endpoints can be inspected at once.
 await page.setViewportSize({width:page.viewportSize()!.width,height:2250});
 await seed(page,g);
 const source=page.locator(".common-board-panel [data-motion-piece]").and(page.locator(`[data-motion-piece="tile:${tileId}"]`));
 const item=source.locator("..");
 await page.getByRole("button",{name:new RegExp(`^행동 주사위 ${die} 눈`)}).click();
 expect((await capture(page)).notes).toHaveLength(0);
 const box=await source.evaluate(el=>{const {x,y}=el.getBoundingClientRect();return {x,y};});
 await item.click();
 await expect.poll(async()=>(await stored(page)).players[0].storage).toContain(tileId);
 const dest=page.locator(`.estate-keyspaces [data-motion-piece="tile:${tileId}"]`);
 const motion=(await capture(page)).flights.find(f=>f.id===tileId);
 expect(motion).toMatchObject({duration:500,opacity:"none"});
 expect(Math.abs(motion!.x-box.x)).toBeLessThan(4);expect(Math.abs(motion!.y-box.y)).toBeLessThan(4);
 await expect(dest).not.toHaveAttribute("data-motion-hidden",/.+/);
 await expect(source).toHaveCount(0);
 await expect.poll(async()=>(await capture(page)).notes.length).toBeGreaterThan(0);
 const landing=await capture(page);
 expect(landing.notes[0].signal).toBe(true);
 expect(landing.notes[0].volume).toBeCloseTo(.4);
 const landedAt=landing.flights.find(f=>f.id===tileId)!.landed!;
 expect(landing.notes[0].time-landedAt).toBeGreaterThanOrEqual(0);
 expect(landing.notes[0].time-landedAt).toBeLessThan(100);
 await page.getByRole("button",{name:"이전 행동으로",exact:true}).first().click();
 await expect.poll(async()=>(await stored(page)).players[0].storage).not.toContain(tileId);
 expect((await capture(page)).flights.filter(f=>f.id===tileId).map(f=>f.duration)).toEqual([500,300]);
 await expect(source).toHaveCount(1);
});

function assertTake(action:ReturnType<typeof directActions>[number]|undefined):asserts action is Extract<ReturnType<typeof directActions>[number],{type:"use-die"}>&{intent:{kind:"take-tile";tileId:string}}{
 if(action?.type!=="use-die"||action.intent.kind!=="take-tile")throw new Error("Expected a legal supply action");
}

async function pauseFlight(page:Page,id:string,related:string[]=[]) {
 await page.evaluate(ids=>{
  const animate=Element.prototype.animate;
  Element.prototype.animate=function(...args){
   const animation=animate.apply(this,args);
   if(this instanceof HTMLElement&&ids.includes(this.dataset.flight??""))animation.pause();
   return animation;
  };
 },[id,...related]);
 const sprite=page.locator(`[data-flight="${id}"]`);
 return sprite;
}

async function motionEvidence(page:Page,sprite:Locator,label:string,info:TestInfo){
 if(process.env.MOTION_EVIDENCE)for(const [index,progress] of [.04,.18,.42,.82].entries()){
  await sprite.evaluate((node,fraction)=>{
   const animation=node.getAnimations()[0];
   animation.pause();
   animation.currentTime=Number(animation.effect!.getTiming().duration)*fraction;
  },progress);
  await page.screenshot({path:join(process.env.MOTION_EVIDENCE,`${info.project.name}-${label}-${index+1}.png`)});
 }
 await sprite.evaluate(node=>node.getAnimations()[0].play());
}

test("a tile leaves the screen toward the actual offscreen storage, without scrolling",async({page},info)=>{
 const game=setup();
 const action=directActions(game,"seat-1").find(a=>a.type==="use-die"&&a.intent.kind==="take-tile"&&a.adjustment.workersSpent===0);
 assertTake(action);
 const id=action.intent.tileId;
 await seed(page,game);
 const die=game.dice.players["seat-1"].findIndex(d=>d.id===action.dieId)+1;
 await page.getByRole("button",{name:new RegExp(`^행동 주사위 ${die} 눈`)}).click();
 const source=page.locator(`.common-board-panel [data-motion-piece="tile:${id}"]`);
 const hit=source.locator("..").locator("[data-supply-hit]");
 await hit.evaluate(el=>el.scrollIntoView({block:"center"}));
 const sprite=await pauseFlight(page,id);
 const requestedScrolls:string[]=[];
 await page.exposeFunction("recordRequestedScroll",(method:string)=>requestedScrolls.push(method));
 await page.evaluate(()=>{
  const record=window.recordRequestedScroll;
  const intoView=Element.prototype.scrollIntoView;
  Element.prototype.scrollIntoView=function(...args){record("scrollIntoView");return intoView.apply(this,args);};
  for(const method of ["scrollTo","scrollBy"] as const){
   const scroll=window[method];
   window[method]=function(...args:unknown[]){record(method);Reflect.apply(scroll,window,args);};
  }
 });
 await hit.click();
 const destination=page.locator(`[data-player-id="seat-1"] .estate-keyspaces [data-motion-piece="tile:${id}"]`);
 await expect(sprite).toHaveCount(1);
 const route=await sprite.evaluate((node,tileId)=>{
  const target=document.querySelector(`[data-player-id="seat-1"] .estate-keyspaces [data-motion-piece="tile:${tileId}"]`)!;
  const animation=node.getAnimations()[0],effect=animation.effect as KeyframeEffect,frame=effect.getKeyframes().at(-1)!;
  const matrix=new DOMMatrix(String(frame.transform));
  const spriteBox=(node as HTMLElement).style;
  return {duration:effect.getTiming().duration,x:parseFloat(spriteBox.left)+parseFloat(spriteBox.width)/2+matrix.m41,
   y:parseFloat(spriteBox.top)+parseFloat(spriteBox.height)/2+matrix.m42,targetY:target.getBoundingClientRect().top,opacity:frame.opacity,screenY:visualViewport!.offsetTop+visualViewport!.height};
 },id);
 expect(route.targetY).toBeGreaterThanOrEqual(route.screenY);
 expect(route.y).toBeGreaterThan(route.screenY);
 expect(route.opacity).toBe("1");
 expect(route.duration).toBe(500);
 await motionEvidence(page,sprite,"offscreen-acquire",info);
 await expect(sprite).toHaveCount(0);
 await expect(destination).not.toHaveAttribute("data-motion-hidden",/.+/);
 expect(requestedScrolls).toEqual([]);
});

test("placement at 150% enters from the hidden storage edge and tracks the chosen cell through scroll",async({page},info)=>{
 const game=completionReady(),action=completionAction(game);
 if(action.type!=="use-die"||action.intent.kind!=="place-tile")throw new Error("Need placement fixture");
 const {tileId,cellId}=action.intent;
 await page.setViewportSize({width:page.viewportSize()!.width,height:520});
 await seed(page,game,{zoom:1.5});
 const estate=page.locator('[data-player-id="seat-1"]');
 const storage=estate.locator(`.estate-keyspaces [data-motion-piece="tile:${tileId}"]`);
 const cell=estate.locator(`[data-estate-cell="${cellId}"]`);
 await page.getByRole("button",{name:/^행동 주사위 1 눈/}).click();
 await storage.locator("xpath=ancestor::button[1]").click();
 const old=await storage.evaluate(el=>{const r=el.getBoundingClientRect();return {x:r.x+scrollX,y:r.y+scrollY,width:r.width,height:r.height};});
 await cell.evaluate(el=>el.scrollIntoView({block:"center",inline:"nearest"}));
 const sprite=await pauseFlight(page,tileId);
 await cell.click();
 const destination=cell.locator(`[data-motion-piece="tile:${tileId}"]`);
 const route=await sprite.evaluate((el,{x,y,width,height})=>{
  const from=el.getBoundingClientRect(),view=visualViewport!;
  return {edge:from.top>=view.offsetTop+view.height-1||from.bottom<=view.offsetTop+1||from.left>=view.offsetLeft+view.width-1||from.right<=view.offsetLeft+1,
   sameSide:Math.sign(from.y+from.height/2-innerHeight/2)===Math.sign(y-scrollY+height/2-innerHeight/2)||
    Math.sign(from.x+from.width/2-innerWidth/2)===Math.sign(x-scrollX+width/2-innerWidth/2)};
 },old);
 expect(route).toEqual({edge:true,sameSide:true});
 await expect(destination).toHaveAttribute("data-motion-hidden",/.+/);
 await page.evaluate(()=>scrollBy(0,36));
 await expect.poll(async()=>sprite.evaluate(el=>{
  const node=el as HTMLElement,final=(node.getAnimations()[0].effect as KeyframeEffect).getKeyframes().at(-1)!;
  const matrix=new DOMMatrix(String(final.transform));
  const target=document.querySelector('[data-motion-hidden][data-estate-art]')?.getBoundingClientRect();
  return target?Math.abs(parseFloat(node.style.top)+parseFloat(node.style.height)/2+matrix.m42-target.y-target.height/2):Infinity;
 })).toBeLessThan(2);
 await motionEvidence(page,sprite,"offscreen-place",info);
 await expect(sprite).toHaveCount(0);
 await expect(destination).not.toHaveAttribute("data-motion-hidden",/.+/);
 await expect.poll(async()=>(await capture(page)).notes.length).toBeGreaterThan(0);
});

test("a ship goods gain and a subsequent sale animate goods, silver, points and workers",async({page},info)=>{
 let game=placed(setup(),0,{type:"ship",back:"matching-color"});
 const ship=game.players[0].duchy.cells.find(c=>c.tileId&&game.tiles[c.tileId].type==="ship")!.tileId!;
 game={...game,
  players:game.players.map((p,i)=>i?p:{...p,goods:[]}),
  dice:{...game.dice,players:{...game.dice.players,"seat-1":[{...game.dice.players["seat-1"][0],value:1},game.dice.players["seat-1"][1]]}},
  market:{...game.market,numberedDepots:game.market.numberedDepots.map(d=>d.number===1?{...d,goods:[{id:"motion-a",type:1},{id:"motion-b",type:1}]}:d)}};
 game=prepareTileEffect(game,"seat-1",ship);
 await seed(page,game,{hotseat:false});
 const [one,two]=["motion-a","motion-b"];
 const acquire=await pauseFlight(page,one,[two,"seat-1:points:value"]);
 await page.locator('[data-goods-space="1"]').click();
 await expect(acquire).toHaveCount(1);
 await expect.poll(async()=>(await stored(page)).players[0].goods[0]?.tiles.length).toBe(2);
 await motionEvidence(page,acquire,"goods-acquire",info);
 await page.locator('[data-flight="motion-b"]').evaluate(node=>node.getAnimations()[0].play());
 await expect(acquire).toHaveCount(0);
 await page.getByRole("button",{name:/^행동 주사위 1 눈/}).click();
 await page.locator('.player-goods-storage').getByRole("button",{name:/ 1번 상품 2개 판매$/}).click();
 await expect(acquire).toHaveCount(1);
 const arrived=await acquire.evaluate(el=>{
  const node=el as HTMLElement,final=(node.getAnimations()[0].effect as KeyframeEffect).getKeyframes().at(-1)!;
  const matrix=new DOMMatrix(String(final.transform));
  const {left,top,width,height}=node.style;
  const x=parseFloat(left)+parseFloat(width)/2+matrix.m41,y=parseFloat(top)+parseFloat(height)/2+matrix.m42;
  const dest=document.querySelector('[data-motion-piece="sold:seat-1"]')!.getBoundingClientRect();
  return {dx:Math.abs(x-dest.x-dest.width/2),dy:Math.abs(y-dest.y-dest.height/2)};
 });
 expect(arrived.dx).toBeLessThan(2);expect(arrived.dy).toBeLessThan(2);
 await expect(acquire.locator('[data-goods-back]')).toHaveCount(1);
 await expect(page.locator('[data-motion-sale-count]')).toHaveAttribute('data-motion-sale-count','0');
 await expect(page.locator('[data-flight="seat-1:points:value"] [data-victory-shield]')).toHaveText('4');
 await motionEvidence(page,acquire,"goods-sale",info);
 await page.locator('[data-flight="motion-b"]').evaluate(node=>node.getAnimations()[0].play());
 await page.locator('[data-flight="seat-1:points:value"]').evaluate(node=>node.getAnimations()[0].play());
 await expect(page.locator("[data-motion-sale-count]")).toHaveCount(0);
 await expect.poll(async()=>(await capture(page)).flights.map(f=>f.id)).toEqual(expect.arrayContaining([one,two,"seat-1:silver","seat-1:points:value"]));
 await expect.poll(async()=>(await stored(page)).players[0].soldGoods.length).toBe(2);
 await page.getByRole("button",{name:/^행동 주사위 2 눈/}).click();
 await page.getByLabel("일꾼 자원",{exact:true}).click();
 await expect.poll(async()=>(await capture(page)).flights.map(f=>f.id)).toContain("seat-1:worker");
});

test("a black tile purchase and Undo fly in opposite directions",async({page},info)=>{
 const game=setup(4),purchase=directActions(game,"seat-1").find(a=>a.type==="buy-black-tile");
 if(!purchase)throw new Error("Need silver purchase fixture");
 const {tileId}=purchase;
 await seed(page,game);
 const hit=page.locator(`.common-board-panel [data-tile-id="${tileId}"] [data-supply-hit]`);
 await hit.evaluate(el=>el.scrollIntoView({block:"center"}));
 const sprite=await pauseFlight(page,tileId);
 await purchaseTile(hit);
 await expect(sprite).toHaveCount(1);
 await motionEvidence(page,sprite,"black-buy",info);
 await expect(sprite).toHaveCount(0);
 await expect.poll(async()=>(await stored(page)).players[0].silver).toBe(game.players[0].silver-2);
 await page.getByRole("button",{name:"이전 행동으로",exact:true}).first().evaluate(button=>(button as HTMLElement).focus({preventScroll:true}));
 await page.keyboard.press("Enter");
 await expect(sprite).toHaveCount(1);
 await expect(sprite).toHaveClass(/game-motion-undo/);
 await motionEvidence(page,sprite,"black-undo",info);
 await expect.poll(async()=>(await stored(page)).players[0].silver).toBe(game.players[0].silver);
});

test("computer actions use the same DOM movement in a three-player hotseat game",async({page})=>{
 const game=completionReady(3),id=game.turn.activePlayerId!;
 await page.setViewportSize({width:page.viewportSize()!.width,height:2250});
 await seed(page,game,{computerPlayerIds:[id],computerPaused:true});
 await page.getByRole("button",{name:"AI 계속 진행"}).click();
 await expect.poll(async()=>(await stored(page)).revision).toBeGreaterThan(game.revision);
 await expect.poll(async()=>(await capture(page)).flights.some(f=>f.duration===500||f.id===`${id}:worker`||f.id===`${id}:silver`)).toBe(true);
});

test("speed and sound persist, off keeps confirmation audio, reduced motion avoids flights",async({page})=>{
 const g=setup();await seed(page,g);
 const settings=page.locator(".in-game-settings>summary");
 await settings.click();
 await expect(page.getByLabel("애니메이션 속도")).toHaveValue("normal");
 await expect(page.getByRole("slider",{name:"행동 효과음 음량"})).toHaveValue("40");
 await page.getByLabel("애니메이션 속도").selectOption("off");
 await page.getByRole("slider",{name:"전체 효과음 음량"}).fill("50");
 await page.getByRole("button",{name:"행동음 미리 듣기"}).click();
 await expect.poll(async()=>(await capture(page)).notes[0]?.volume).toEqual(expect.closeTo(.2));
 await settings.click();
 await page.getByRole("button",{name:/^행동 주사위 1 눈/}).click();
 const before=await capture(page);expect(before.notes).toHaveLength(1);
 await page.getByRole("button",{name:"일꾼 자원",exact:true}).click();
 await expect.poll(async()=>(await capture(page)).notes.length).toBe(2);
 expect((await capture(page)).flights).toHaveLength(0);
 await page.reload();await settings.click();
 await expect(page.getByLabel("애니메이션 속도")).toHaveValue("off");
 await expect(page.getByRole("slider",{name:"전체 효과음 음량"})).toHaveValue("50");
 expect((await capture(page)).notes).toHaveLength(0);
 await page.getByLabel("애니메이션 속도").selectOption("slow");
 await page.getByRole("checkbox",{name:"전체 효과음",exact:true}).uncheck();
 await settings.press("Enter");
 await expect(page.getByLabel("애니메이션 속도")).toBeHidden();
 await page.emulateMedia({reducedMotion:"reduce"});
 await page.getByRole("button",{name:/^행동 주사위 2 눈/}).click();
 await page.getByRole("button",{name:"일꾼 자원",exact:true}).click();
 await expect.poll(async()=>(await stored(page)).players[0].workers).toBe(g.players[0].workers+4);
 expect(await capture(page)).toEqual({notes:[],flights:[]});
});

test("motion plan uses exact state transitions in 2–4 player games",()=>{
 for(const count of [2,3,4]){
  const g=setup(count),actor=g.turn.activePlayerId!;
  const action=directActions(g,actor).find(a=>a.type==="use-die"&&a.intent.kind==="take-tile"&&a.adjustment.workersSpent===0);
  assertTake(action);
  const next=step(g,action),frame=(s:GameState)=>localMotionFrame(s,"test",[],true,shieldLayout(s));
  const plan=movementDiff(frame(g),frame(next));
  expect(plan.transfers).toHaveLength(1);
  expect(plan.transfers[0]).toMatchObject({id:action.intent.tileId,from:{zone:"market"},to:{zone:"storage",player:actor}});
  expect(movementDiff(frame(next),frame(g)).transfers[0]).toMatchObject({cue:"undo",duration:300,to:{zone:"market"}});
 }
});

test("extension actions retain the same movement identity and legal resource deltas",()=>{
 const base=customGame(2,true,true,true);
 const frame=(s:GameState)=>localMotionFrame(s,"test",[],true,shieldLayout(s));
 function confirm(game:GameState,predicate:(a:ReturnType<typeof directActions>[number])=>boolean){
  const actor=game.turn.activePlayerId!;
  const action=directActions(game,actor).find(predicate);
  if(!action)throw new Error("Missing extension fixture action");
  const next=step(game,action);
  return {next,plan:movementDiff(frame(game),frame(next))};
 }
 const inn=confirm(base,a=>a.type==="buy-black-tile"&&base.market.inns!.stack.includes(a.tileId));
 expect(inn.plan.transfers[0]).toMatchObject({from:{zone:"market"},to:{zone:"storage"},cue:"take"});
 expect(inn.plan.gains).toContainEqual(expect.objectContaining({type:"silver",value:-2}));
 expect(confirm(inn.next,a=>a.type==="use-die"&&a.intent.kind==="place-tile"&&inn.next.tiles[a.intent.tileId].type==="inn").plan.transfers[0]).toMatchObject({to:{zone:"estate"},cue:"place"});
 const grapes=confirm(base,a=>a.type==="use-die"&&a.intent.kind==="vineyard"&&a.intent.command==="take");
 expect(grapes.plan.transfers[0]).toMatchObject({from:{zone:"market"},to:{zone:"storage"}});
 expect(confirm(grapes.next,a=>a.type==="use-die"&&a.intent.kind==="vineyard"&&a.intent.command==="place").plan.transfers[0]).toMatchObject({to:{zone:"vineyard"},cue:"vine"});
 expect(confirm(base,a=>a.type==="extension"&&a.extensionId==="shields"&&a.command==="acquire").plan.transfers[0]).toMatchObject({from:{zone:"shield-market"},to:{zone:"shield-held"},duration:500});
 const rival=moveTile(customMount(base,21),t=>t.type==="mine",undefined,1);
 expect(confirm(rival.game,a=>a.type==="extension"&&a.extensionId==="shields"&&a.command==="buy-rival-tile").plan.transfers[0]).toMatchObject({id:rival.tileId,from:{zone:"storage",player:"seat-2"},to:{zone:"storage",player:"seat-1"}});
 const trade=setupCustomTrade({...base,config:{...base.config,extensions:[...base.config.extensions,{id:"trade-routes",options:{}}]}});
 const sale=confirm(trade,a=>a.type==="use-die"&&a.intent.kind==="sell-goods");
 expect(sale.plan.transfers).toContainEqual(expect.objectContaining({from:expect.objectContaining({zone:"goods-held"}),to:expect.objectContaining({zone:"sold"}),cue:"sell"}));
 expect(sale.plan.transfers).toContainEqual(expect.objectContaining({from:expect.objectContaining({zone:"sold"}),to:expect.objectContaining({zone:"trade"}),cue:"trade"}));
 expect(sale.plan.gains).toContainEqual(expect.objectContaining({type:"points",value:expect.any(Number)}));
 const bonus=completionReady();
 const gained=movementDiff(frame(bonus),frame(step(bonus,completionAction(bonus))));
 expect(gained.reward).toBe("color");
 expect(gained.transfers.find(t=>t.to?.zone==="bonus-held")).toMatchObject({from:{zone:"bonus-market"},to:{zone:"bonus-held"}});
});
