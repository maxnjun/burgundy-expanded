import {expect,test,type Page} from "@playwright/test";
import {setup} from "../fixtures/shields";
import {customGame,customMount,moveTile} from "../fixtures/custom-rules";
import {completionReady,completionAction} from "../fixtures/estate-bonuses";
import {setupCustomTrade} from "../../src/game/custom-trade-routes";
import {serializeSavedGame} from "../../src/game/save";
import {directActions} from "../../src/game/direct-actions";
import type {GameState} from "../../src/game/types";
import {movementDiff,localMotionFrame} from "../../src/app/movement-state";
import {shieldLayout} from "../../src/game/shields";
import {step} from "../fixtures/shields";

type Flight={id:string;time:number;duration:number;end:string;x:number;y:number;opacity:string;landed?:number};
type Note={time:number;signal:boolean;volume:number};
declare global {interface Window {flightAudit:Flight[]; cueAudit:Note[]}}

const stored=(page:Page)=>page.evaluate(()=>JSON.parse(localStorage.getItem("burgundy-expanded:local-v1")!).game as GameState);
const capture=(page:Page)=>page.evaluate(()=>({flights:window.flightAudit,notes:window.cueAudit}));

async function seed(page:Page,game:GameState){
 const text=serializeSavedGame({format:"burgundy-local-v1",randomAlgorithm:"counter-v1",game,logs:[],view:{zoom:.6,commonZoom:.5,hotseat:true,focus:false,table:true,boardZooms:{}}});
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
 await expect(page.locator("main")).toHaveAttribute("data-hotseat","true");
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
 expect(motion).toMatchObject({duration:400,opacity:"none"});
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
 expect((await capture(page)).flights.filter(f=>f.id===tileId).map(f=>f.duration)).toEqual([400,300]);
 await expect(source).toHaveCount(1);
});

function assertTake(action:ReturnType<typeof directActions>[number]|undefined):asserts action is Extract<ReturnType<typeof directActions>[number],{type:"use-die"}>&{intent:{kind:"take-tile";tileId:string}}{
 if(action?.type!=="use-die"||action.intent.kind!=="take-tile")throw new Error("Expected a legal supply action");
}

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
 await settings.click();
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
 expect(sale.plan.transfers).toContainEqual(expect.objectContaining({from:expect.objectContaining({zone:"goods-held"}),to:expect.objectContaining({zone:"trade"}),cue:"trade"}));
 expect(sale.plan.gains).toContainEqual(expect.objectContaining({type:"points",value:expect.any(Number)}));
 const bonus=completionReady();
 const gained=movementDiff(frame(bonus),frame(step(bonus,completionAction(bonus))));
 expect(gained.reward).toBe("color");
 expect(gained.transfers.find(t=>t.to?.zone==="bonus-held")).toMatchObject({from:{zone:"bonus-market"},to:{zone:"bonus-held"}});
});
