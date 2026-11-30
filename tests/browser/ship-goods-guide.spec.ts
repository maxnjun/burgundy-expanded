import {test,expect,type Page,type Route} from "@playwright/test";
import {readFile,writeFile} from "node:fs/promises";
import {join} from "node:path";
import {shipGoodsGuideFixture} from "../fixtures/ship-goods-guide";
import {serializeSavedGame} from "../../src/game/save";
import type {GameState} from "../../src/game/types";
import {isolatedRooms} from "./isolated-rooms";
import {startOnlineLobby} from "./starting-castles";

const save=(game:GameState,computer=false)=>serializeSavedGame({format:"burgundy-local-v1",randomAlgorithm:"counter-v1",game,logs:[],view:{
 zoom:.7,commonZoom:.65,hotseat:true,table:true,focus:false,boardZooms:{},
 ...(computer?{computerPlayerIds:["seat-1"],computerPaused:true}:{}),
}});
const toolbar=(page:Page)=>page.locator(".direct-toolbar,.online-controls");
const stocks=(page:Page)=>toolbar(page).locator("[data-ship-stock]");
const nextRoute=(page:Page)=>toolbar(page).locator("[data-ship-trade-index]");
const depot=(page:Page)=>page.locator('[data-goods-space="1"]');
const pending=(page:Page)=>page.getByLabel("현재 행동 안내");

async function load(page:Page,game:GameState,computer=false){
 await page.addInitScript(text=>localStorage.setItem("burgundy-expanded:local-v1",text),save(game,computer));
 await page.goto("/");
 await expect(page.locator("main")).toHaveAttribute("data-game-revision",String(game.revision));
}
async function press(page:Page,button:string){await page.getByRole("button",{name:button,exact:true}).first().press("Enter");}
async function placeShip(page:Page,tileId:string,cellId:string){
 await page.getByRole("button",{name:/^행동 주사위 1 눈/}).press("Enter");
 await page.locator(`.estate-keyspaces [data-motion-piece="tile:${tileId}"]`).locator("xpath=ancestor::button[1]").press("Enter");
 await page.locator(`[data-player-id="seat-1"] [data-estate-cell="${cellId}"]`).press("Enter");
}
async function assertToolbarFits(page:Page){
 expect(await toolbar(page).evaluate(el=>{
  const row=el.querySelector(".turn-action-row")!,bounds=row.getBoundingClientRect();
  const boxes=[...row.children].filter(child=>child.getBoundingClientRect().width>0).map(child=>child.getBoundingClientRect());
  return boxes.every((box,i)=>box.left>=bounds.left-1&&box.right<=bounds.right+1&&!boxes.slice(i+1).some(other=>
   Math.min(box.right,other.right)-Math.max(box.left,other.left)>1&&Math.min(box.bottom,other.bottom)-Math.max(box.top,other.top)>1));
 })).toBe(true);
}

test("ship guide shows stock, cross-card rewards and matching hints during choice, cancellation and Undo",async({page},info)=>{
 const {game,tileId,cellId,next,fresh,upcoming}=shipGoodsGuideFixture({adjacent:true});
 await load(page,game);
 await expect(stocks(page)).toHaveCount(0);
 await placeShip(page,tileId,cellId);
 await expect(stocks(page)).toHaveCount(3);
 await expect(stocks(page).first()).toHaveAttribute("aria-label",`${next}번 상품 2개`);
 await expect(stocks(page).locator("image")).toHaveCount(1);
 await expect(stocks(page).filter({hasNot:page.locator("svg")})).toHaveCount(2);
 expect(await nextRoute(page).evaluateAll(e=>e.map(el=>el.getAttribute("data-ship-trade-index")))).toEqual(["2","3","4"]);
 expect(await nextRoute(page).locator("[data-goods-value]").evaluateAll(e=>e.map(el=>Number(el.getAttribute("data-goods-value"))))).toEqual(upcoming);
 await expect(nextRoute(page).locator("[data-reward-effect] image")).toHaveCount(3);
 await expect(nextRoute(page).first()).toHaveAttribute("aria-current","step");
 const mixed=depot(page).locator("..").locator('[data-goods-held="true"][data-goods-trade="next"]');
 await expect(mixed.locator(`[data-goods-value="${next}"]`)).toHaveCount(1);
 await expect(mixed.locator(".goods-trade-frame")).toHaveCount(1);
 await assertToolbarFits(page);
 const evidence=process.env.SHIP_GOODS_QA_DIR;
 if(evidence){
  await toolbar(page).screenshot({path:join(evidence,`toolbar-${info.project.name}.png`)});
  await depot(page).locator("..").screenshot({path:join(evidence,`depot-${info.project.name}.png`)});
  if(info.project.name==="desktop-1280")await writeFile(join(evidence,"native-save.json"),save(shipGoodsGuideFixture({adjacent:true,pending:true}).game));
 }
 await depot(page).press("Enter");
 await expect(depot(page).locator("..")).toHaveAttribute("data-goods-selecting","true");
 await page.getByRole("button",{name:`1번 공급처 상품 ${fresh[0]}번 종류 선택`}).press("Enter");
 await press(page,"이전 행동으로");
 await expect(depot(page).locator("..")).toHaveAttribute("data-goods-selecting","false");
 await expect(stocks(page).first()).toHaveAttribute("aria-label",`${next}번 상품 2개`);
 await depot(page).press("Enter");
 for(const type of fresh.slice(0,2))await page.getByRole("button",{name:`1번 공급처 상품 ${type}번 종류 선택`}).press("Enter");
 await expect(pending(page)).toContainText("인접 공급처");
 await expect(stocks(page).first()).toHaveAttribute("aria-label",`${next}번 상품 3개`);
 await expect(stocks(page).locator("image")).toHaveCount(3);
 await assertToolbarFits(page);
 await press(page,"이전 행동으로");
 await expect(stocks(page).first()).toHaveAttribute("aria-label",`${next}번 상품 2개`);
 await expect(mixed).toHaveCount(1);
 await press(page,"이전 행동으로");
 await expect(stocks(page)).toHaveCount(0);
 await expect(page.locator(".goods-space [data-goods-held],.goods-space [data-goods-trade]")).toHaveCount(0);
});

for(const {name,trade,progress,stock,remaining} of [
 {name:"empty stock and expansion off",trade:false,progress:0,stock:"empty",remaining:0},
 {name:"full stock and completed route",trade:true,progress:15,stock:"full",remaining:0},
 {name:"two remaining trade spaces",trade:true,progress:13,stock:"full",remaining:2},
] as const)test(name,async({page})=>{
 const {game}=shipGoodsGuideFixture({trade,progress,stock,pending:true});
 await load(page,game);
 await expect(stocks(page)).toHaveCount(3);
 await expect(stocks(page).locator("image")).toHaveCount(stock==="full"?3:0);
 await expect(nextRoute(page)).toHaveCount(remaining);
 await assertToolbarFits(page);
 if(stock==="full"){
  await depot(page).press("Enter");
  await expect(stocks(page)).toHaveCount(0);
  const kept=game.players[0].goods.map(stack=>stack.type);
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem("burgundy-expanded:local-v1")!).game as GameState);
  expect(saved.players[0].goods.map(stack=>stack.type)).toEqual(kept);
 }
});

test("selling advances the next slots and Undo restores the previous position",async({page},info)=>{
 const {game,tileId,cellId,next}=shipGoodsGuideFixture({stock:"full"});
 const type=game.players[0].goods.find(stack=>stack.type!==next)!.type;
 const [first,second]=game.dice.players["seat-1"];
 const changed:GameState={...game,dice:{...game.dice,players:{...game.dice.players,"seat-1":[first,{...second,value:type}]}}};
 if(info.project.use.isMobile)await page.setViewportSize({width:320,height:800});
 await load(page,changed);
 await page.getByRole("button",{name:/^행동 주사위 2 눈/}).press("Enter");
 await page.locator(`[data-player-id="seat-1"] .goods-storage-slot[data-goods-type="${type}"]`).press("Enter");
 await expect(page.locator('[data-player-id="seat-1"] [data-trade-cell="3"]')).toHaveAttribute("data-trade-next","true");
 await placeShip(page,tileId,cellId);
 await expect(nextRoute(page).first()).toHaveAttribute("data-ship-trade-index","3");
 await expect(stocks(page).locator("image")).toHaveCount(2);
 await assertToolbarFits(page);
 await press(page,"이전 행동으로");
 await expect(stocks(page)).toHaveCount(0);
 await press(page,"이전 행동으로");
 await placeShip(page,tileId,cellId);
 await expect(nextRoute(page).first()).toHaveAttribute("data-ship-trade-index","2");
 await expect(stocks(page).locator("image")).toHaveCount(3);
});

test("a computer seat resolves the same pending ship reward",async({page})=>{
 const {game}=shipGoodsGuideFixture({stock:"full",pending:true});
 await load(page,game,true);
 await expect(stocks(page)).toHaveCount(3);
 await press(page,"AI 계속 진행");
 await expect(stocks(page)).toHaveCount(0);
});

test("online only the choosing seat sees the ship guide",async({page,browser})=>{
 const isolated=await isolatedRooms(),context=await browser.newContext();
 try{
  const route=async(r:Route)=>{
   const q=r.request(),res=await fetch(isolated.url+new URL(q.url()).pathname,{method:q.method(),headers:{...q.headers(),host:new URL(isolated.url).host,origin:isolated.url},body:q.postData()??undefined});
   await r.fulfill({status:res.status,headers:Object.fromEntries(res.headers),body:Buffer.from(await res.arrayBuffer())});
  };
  await page.context().route("**/api/rooms{,/**}",route);
  await context.route("**/api/rooms{,/**}",route);
  const guest=await context.newPage();
  await page.goto("/online");
  await page.getByLabel("온라인 이름").fill("선박A");
  await page.getByLabel("시작 플레이어 결정 방식",{exact:true}).selectOption("manual");
  await page.getByRole("button",{name:"2인 방 만들기",exact:true}).click();
  const code=await page.getByLabel("공유할 방 코드").inputValue();
  await guest.goto("/online");
  await guest.getByLabel("온라인 이름").fill("선박B");
  await guest.getByLabel("방 코드",{exact:true}).fill(code);
  await guest.getByRole("button",{name:"방 참가",exact:true}).click();
  await startOnlineLobby(page,guest);
  const path=join(isolated.directory,`${code}.json`), room=JSON.parse(await readFile(path,"utf8"));
  const {game,next}=shipGoodsGuideFixture({pending:true,stock:"full"});
  room.game={...game,revision:Math.max(game.revision,room.game.revision)+1};
  await writeFile(path,JSON.stringify(room));
  await Promise.all([page.reload(),guest.reload()]);
  await expect(stocks(page)).toHaveCount(3);
  await expect(nextRoute(page)).toHaveCount(3);
  await expect(depot(page).locator("..").locator('[data-goods-held="true"][data-goods-trade="next"]')).toHaveCount(1);
  await expect(stocks(guest)).toHaveCount(0);
  await expect(guest.locator(".goods-space [data-goods-trade]")).toHaveCount(0);
  await assertToolbarFits(page);
  await depot(page).press("Enter");
  await expect(stocks(page)).toHaveCount(0);
  for(const seat of [page,guest]){
   await expect(seat.locator(`[data-player-id="seat-1"] [data-goods-type="${next}"] [data-goods-count]`)).toHaveText("×3");
  }
 }finally{await context.close();await isolated.close();}
});
