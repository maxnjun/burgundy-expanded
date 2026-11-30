import {purchaseTile} from './purchase-gesture';
import {test,expect,type Page,type Locator} from '@playwright/test';
import {readFile,writeFile,readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {monasterySixFixture} from '../fixtures/monastery-six';
import {tradeFixture,directSale,tradeStep} from '../fixtures/custom-trade';
import {setup,mount,startPhase} from '../fixtures/shields';
import {serializeSavedGame} from '../../src/game/save';
import {directActions} from '../../src/game/direct-actions';
import {applyCoreAction} from '../../src/game/core';
import {beginHistory} from '../../src/game/turn-history';
import {serializeTurnHistory} from '../../src/game/turn-history-cache';
import {shieldLayout} from '../../src/game/shields';
import {isolatedRooms} from './isolated-rooms';
import type {GameState,GameAction} from '../../src/game/types';

const current=(p:Page):Promise<GameState>=>p.evaluate(()=>JSON.parse(localStorage.getItem('burgundy-expanded:local-v1')!).game);
const press=async(l:Locator)=>{if(await l.page().evaluate(()=>navigator.maxTouchPoints>0))await l.tap();else await l.click();};
const step=(s:GameState,a:GameAction)=>{const r=applyCoreAction(s,a);if(!r.ok)throw Error(JSON.stringify(r.issues));return r.value.state;};
const target=(p:Page,id:string)=>p.locator(`.common-board-panel [data-tile-id="${id}"]`);
async function load(p:Page,s:GameState,hotseat=false){
 const save=serializeSavedGame({format:'burgundy-local-v1',randomAlgorithm:'counter-v1',game:s,logs:[],...(hotseat?{undo:serializeTurnHistory(s,[],beginHistory(s,[],true))}:{}),view:{hotseat,zoom:1,focus:false,table:true,boardZooms:{}}});
 await p.addInitScript(save=>{
  if(!localStorage.getItem('burgundy-expanded:local-v1'))localStorage.setItem('burgundy-expanded:local-v1',save);
  localStorage.setItem('burgundy-expanded:pinned-guidance-v1','off');
 },save);
 await p.goto('/');await expect.poll(()=>current(p)).toEqual(s);
 await expect(p.locator('main')).toHaveAttribute('data-guidance-pinned','false');
 await expect(p.locator('main')).toHaveAttribute('data-game-revision',String(s.revision));
}

test('a single tap spends nothing, a double gesture buys once and Undo restores resources',async({page},info)=>{
 const s=monasterySixFixture(),a=directActions(s,'seat-1').find(a=>a.type==='buy-black-tile')!;if(a.type!=='buy-black-tile')throw Error('silver fixture');await load(page,s);
 await expect(page.getByLabel('보드에서 은화 구매 선택',{exact:true})).toHaveCount(0);await press(target(page,a.tileId));expect(await current(page)).toEqual(s);
 await expect(page.getByRole('dialog',{name:'구매 방법 선택',exact:true})).toHaveCount(0);
 await page.waitForTimeout(425);
 await purchaseTile(target(page,a.tileId));await expect.poll(()=>current(page)).toEqual(step(s,a));
 await expect(page.getByLabel('사용 가능한 효과',{exact:true})).toContainText('구매 기회');await page.screenshot({path:info.outputPath('purchase-and-scores.png')});await press(page.getByRole('button',{name:'이전 행동으로',exact:true}));await expect.poll(()=>current(page)).toEqual(s);
 await page.getByLabel('행동 주사위 1 눈',{exact:false}).click();await page.getByLabel('일꾼 자원',{exact:true}).click();await expect.poll(async()=>(await current(page)).players[0].workers).toBe(s.players[0].workers+2);
});

test('different tiles and scrolling never form a double purchase; monastery6 method uses exact workers',async({page})=>{
 const s=monasterySixFixture(),actions=directActions(s,'seat-1'),worker=actions.find(a=>a.type==='use-monastery-six'&&s.tiles[a.tileId].type==='ship')!;if(worker.type!=='use-monastery-six')throw Error('worker fixture');await load(page,s);
 const numbered=s.market.numberedDepots.flatMap(d=>d.slots.flatMap(x=>x.tileId?[x.tileId]:[])),other=numbered.find(id=>id!==worker.tileId)!;
 await press(target(page,other));await press(target(page,worker.tileId));expect(await current(page)).toEqual(s);
 await expect(page.getByRole('dialog',{name:'구매 방법 선택',exact:true})).toHaveCount(0);
 await page.waitForTimeout(425);
 await purchaseTile(target(page,worker.tileId));
 await expect.poll(()=>current(page)).toEqual(step(s,worker));expect((await current(page)).players[0].workers).toBe(4);expect((await current(page)).dice).toEqual(s.dice);
 await press(page.getByRole('button',{name:'이전 행동으로',exact:true}));await expect.poll(()=>current(page)).toEqual(s);
 const silver=actions.find(a=>a.type==='buy-black-tile')!;if(silver.type!=='buy-black-tile')throw Error('silver');await target(page,silver.tileId).scrollIntoViewIfNeeded();await press(target(page,silver.tileId));await page.evaluate(()=>window.dispatchEvent(new Event('scroll')));await press(target(page,silver.tileId));expect(await current(page)).toEqual(s);
});

test('trade extra action restores after reload, updates earned points and never spends another die',async({page})=>{
 const before=tradeFixture('castle'),s=tradeStep(before,directSale(before));await load(page,before,true);await press(page.getByRole('button',{name:/^행동 주사위 1 눈/}));await press(page.getByRole('button',{name:new RegExp(` ${before.dice.players['seat-1'][0].value}번 상품 3개 판매$`)}));await expect.poll(()=>current(page)).toEqual(s);await page.reload();
 await expect(page.getByRole('region',{name:'현재 누적 점수'}).locator('[data-score-player="seat-1"]')).toContainText(`${s.players[0].victoryPoints}점`);
 await press(page.getByLabel('일꾼 자원',{exact:true}));
 await expect.poll(async()=>(await current(page)).players[0].workers).toBe(s.players[0].workers+2);
 const after=await current(page);expect(after.dice).toEqual(s.dice);expect(after.tradeRoutes!.routes['seat-1'].sales).toHaveLength(1);
 const previous=page.getByRole('button',{name:'이전 행동으로',exact:true});
 await press(previous);await expect.poll(()=>current(page)).toEqual(s);
 await press(previous);await expect.poll(()=>current(page)).toEqual(before);
});

for(const count of [2,3,4])test(`hotseat ${count}: visible shield upkeep, exact cost/return, all scores and reload`,async({page},info)=>{
 const s=startPhase(mount(setup(count),3)),choice=s.turn.pendingChoice!;await load(page,s,true);
 await expect(page.locator('.direct-toolbar .shield-upkeep')).toBeVisible();await expect(page.getByRole('region',{name:'현재 누적 점수'}).locator('[data-score-player]')).toHaveCount(count);
 const old=s.players.find(p=>p.id===choice.playerId)!;await press(page.getByRole('button',{name:'방패 유지',exact:true}));await press(page.getByRole('button',{name:'일꾼 1개 (방패3)',exact:true}));
 await expect.poll(async()=>(await current(page)).players.find(p=>p.id===old.id)!.workers).toBe(old.workers-1);
 await page.evaluate(save=>localStorage.setItem('burgundy-expanded:local-v1',save),serializeSavedGame({format:'burgundy-local-v1',randomAlgorithm:'counter-v1',game:s,logs:[],view:{hotseat:true,zoom:1,focus:false,table:true,boardZooms:{}}}));
 await page.reload();await expect(page.locator('.direct-toolbar .shield-upkeep')).toBeVisible();await page.screenshot({path:info.outputPath(`shield-${count}.png`)});await press(page.getByRole('button',{name:'방패 제거',exact:true}));
 await expect.poll(async()=>shieldLayout(await current(page))!.mounted.length).toBe(0);expect(shieldLayout(await current(page))!.slots.some(x=>x.shieldNumber===3)).toBe(true);
});

test('create response lost: one persisted room, same identity retry, peer sync and reconnect',async({page,browser,baseURL},info)=>{
 const server=await isolatedRooms(),peer=await browser.newContext({...info.project.use,baseURL}),requests:unknown[]=[];let lose=true;
 try{
  for(const c of [page.context(),peer]){await c.route('**/api/rooms{,/**}',async route=>{const q=route.request(),path=new URL(q.url()).pathname,r=await fetch(server.url+path,{method:q.method(),headers:{...q.headers(),host:new URL(server.url).host,origin:server.url},body:q.postData()??undefined});if(path==='/api/rooms'&&q.method()==='POST'){requests.push(q.postDataJSON());if(lose){lose=false;await route.abort('timedout');return;}}await route.fulfill({status:r.status,headers:Object.fromEntries(r.headers),body:Buffer.from(await r.arrayBuffer())});});await c.routeWebSocket('**/api/rooms/*/live',()=>{});}
  await page.goto('/online');await press(page.getByRole('button',{name:'2인 방 만들기',exact:true}));await expect(page.getByLabel('초대 링크',{exact:true})).toBeVisible();expect(requests).toHaveLength(2);expect(requests[0]).toEqual(requests[1]);
  const files=(await readdir(server.directory)).filter(x=>/^[a-f0-9]{24}\.json$/.test(x));expect(files).toHaveLength(1);const id=files[0].slice(0,-5),guest=await(await fetch(`${server.url}/api/rooms/${id}/join`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:'친구'})})).json();
  const path=join(server.directory,files[0]),raw=JSON.parse(await readFile(path,'utf8')),s=monasterySixFixture();raw.game=s;raw.lobby=undefined;raw.logs=[];raw.history=beginHistory(s,[],true);await writeFile(path,JSON.stringify(raw));
  await peer.addInitScript(s=>localStorage.setItem('burgundy-online-seat-v1',JSON.stringify(s)),{id,token:guest.token});const other=await peer.newPage();await page.reload();await other.goto('/online');for(const p of [page,other]){await expect(p.locator('[data-game-revision]')).toHaveAttribute('data-game-revision',String(s.revision));await expect(p.getByRole('region',{name:'현재 누적 점수'})).toContainText('상대 점수');}
  const a=directActions(s,'seat-1').find(a=>a.type==='buy-black-tile')!;if(a.type!=='buy-black-tile')throw Error('silver');await press(page.locator('.in-game-settings>summary'));await page.getByLabel('상단 턴 안내 따라오기',{exact:true}).uncheck();await press(page.locator('.in-game-settings>summary'));
  await purchaseTile(target(page,a.tileId));for(const p of [page,other])await expect(p.locator('[data-game-revision]')).toHaveAttribute('data-game-revision',String(s.revision+1));
  expect(JSON.parse(await readFile(path,'utf8')).game).toEqual(step(s,a));await expect(page.getByLabel('되돌리기 가능 범위')).toHaveCount(0);await page.reload();await other.reload();await expect(page.locator('[data-game-revision]')).toHaveAttribute('data-game-revision',String(s.revision+1));await press(page.getByRole('button',{name:'이전 행동으로',exact:true}));await expect.poll(async()=>JSON.parse(await readFile(path,'utf8')).game.turn.blackPurchaseUsed).toBe(false);
 }finally{await page.goto('about:blank');await peer.close();await server.close();}
});

test('failed create has bounded retry and Korean message; reload reuses saved identity',async({page})=>{
 const requests:unknown[]=[];await page.route('**/api/rooms',async route=>{requests.push(route.request().postDataJSON());await route.abort('timedout');});await page.goto('/online');await press(page.getByRole('button',{name:'2인 방 만들기',exact:true}));
 await expect(page.getByRole('button',{name:'중단된 방 연결 다시 시도',exact:true})).toBeEnabled();expect(requests).toHaveLength(2);expect(requests[0]).toEqual(requests[1]);await expect(page.getByText(/네트워크 연결을 확인/).first()).toBeVisible();
 await page.reload();await expect.poll(()=>requests.length).toBe(4);expect(requests.every(r=>JSON.stringify(r)===JSON.stringify(requests[0]))).toBe(true);await expect(page.getByRole('button',{name:'중단된 방 연결 다시 시도',exact:true})).toBeEnabled();
});

test('an unresponsive server stops create after two bounded attempts without raw signal errors',async({page},info)=>{
 test.skip(info.project.name!=='desktop-1280','One real timeout measurement for the shared client');
 const requests:unknown[]=[];await page.route('**/api/rooms',route=>{requests.push(route.request().postDataJSON());});await page.goto('/online');await press(page.getByRole('button',{name:'2인 방 만들기',exact:true}));
 await expect(page.getByLabel('방 연결 진행',{exact:true})).toBeVisible();await expect(page.getByRole('button',{name:'중단된 방 연결 다시 시도',exact:true})).toBeEnabled({timeout:35000});
 expect(requests).toHaveLength(2);expect(requests[0]).toEqual(requests[1]);await expect(page.getByText(/서버 응답이 지연됩니다/).first()).toBeVisible();await expect(page.getByText('signal timed out',{exact:true})).toHaveCount(0);
});

test('quick monastery purchase at full storage requires explicit replacement; cancel spends nothing',async({page})=>{
 const s=monasterySixFixture();for(let i=0;i<3;i++)s.players[0].storage[i]=s.market.supplyPools.find(p=>p.remainingTileIds.length)!.remainingTileIds.pop()!;
 const a=directActions(s,'seat-1').find(a=>a.type==='use-monastery-six'&&s.tiles[a.tileId].type==='ship')!;if(a.type!=='use-monastery-six')throw Error('worker fixture');await load(page,s);
 await purchaseTile(target(page,a.tileId));expect(await current(page)).toEqual(s);
 const stored=page.locator('.estate-panel[data-player-id="seat-1"] .estate-keyspaces button').first();await press(stored);const confirm=page.getByRole('alertdialog',{name:'교체 확인',exact:true});await press(confirm.getByRole('button',{name:'취소',exact:true}));expect(await current(page)).toEqual(s);
 await press(stored);await press(confirm.getByRole('button',{name:'교체 확정',exact:true}));await expect.poll(()=>current(page)).toEqual(step(s,{...a,discardTileId:s.players[0].storage[0]!}));
});

test('landscape touch help leaves the purchase tile uncovered for the second tap',async({page},info)=>{
 test.skip(!info.project.use.hasTouch,'Touch hit testing');await page.setViewportSize({width:866,height:364});const s=monasterySixFixture(),a=directActions(s,'seat-1').find(a=>a.type==='buy-black-tile')!;if(a.type!=='buy-black-tile')throw Error('silver');await load(page,s);
 const tile=target(page,a.tileId);await press(tile);await expect(page.getByRole('dialog',{name:'타일 효과 설명',exact:true})).toBeVisible();
 expect(await tile.evaluate(e=>{const r=e.getBoundingClientRect();return e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));})).toBe(true);
 await page.waitForTimeout(425);
 await purchaseTile(tile);await expect.poll(()=>current(page)).toEqual(step(s,a));
});

test('choosing ordinary die at full storage never switches to monastery6',async({page})=>{
 const s=monasterySixFixture();for(let i=0;i<3;i++)s.players[0].storage[i]=s.market.supplyPools.find(p=>p.remainingTileIds.length)!.remainingTileIds.pop()!;
 const a=directActions(s,'seat-1').find(a=>a.type==='use-die'&&a.dieId===s.dice.players['seat-1'][0].id&&a.intent.kind==='take-tile')!;if(a.type!=='use-die'||a.intent.kind!=='take-tile')throw Error('ordinary fixture');await load(page,s);
 await press(page.getByRole('button',{name:/^행동 주사위 1 눈/}));await press(target(page,a.intent.tileId));await expect(page.getByRole('dialog',{name:'구매 방법 선택',exact:true})).toHaveCount(0);await press(page.locator('.estate-panel[data-player-id="seat-1"] .estate-keyspaces button').first());await press(page.getByRole('alertdialog',{name:'교체 확인',exact:true}).getByRole('button',{name:'교체 확정',exact:true}));
 const expected=step(s,{...a,intent:{...a.intent,discardTileId:s.players[0].storage[0]!}});await expect.poll(()=>current(page)).toEqual(expected);expect(expected.turn.blackPurchaseUsed).toBe(false);
});

test('last upkeep after auto advance restores the exact phase and market after refresh',async({page},info)=>{
 const game=startPhase(mount(setup(2),3));
 await load(page,game,true);
 const heading=page.locator('.turn-heading'),prior=page.getByRole('button',{name:'이전 행동으로',exact:true});
 const original=await current(page),choice=original.turn.pendingChoice!;
 const pay={type:'resolve-choice',playerId:choice.playerId,choiceId:choice.id,optionId:choice.options.find(o=>o.id==='pay:3:worker')!.id} as const;
 const advanced=step(step(original,pay),{type:'advance-phase',playerId:'seat-1'});
 async function payLast(){
  for(const name of ['방패 유지','일꾼 1개 (방패3)']){
   const button=page.getByRole('button',{name,exact:true});
   await button.evaluate(el=>el.scrollIntoView({block:'center',inline:'nearest'}));
   await press(button);
  }
  await expect.poll(()=>current(page)).toEqual(advanced);
 }
 await expect(heading).toContainText('A페이즈 5라운드 규칙A');await payLast();await expect(heading).toContainText('B페이즈 1라운드');
 await expect(prior).toBeEnabled();
 await expect.poll(()=>page.evaluate(()=>{
  const text=localStorage.getItem('burgundy-expanded:turn-history-v1');
  return text?JSON.parse(text).history.boundaryOwner:null;
 })).toBe(choice.playerId);
 await page.reload();await expect(heading).toContainText('B페이즈 1라운드');
 await expect(prior).toBeEnabled();await press(prior);await expect.poll(()=>current(page)).toEqual(original);
 await page.locator('.direct-toolbar').screenshot({path:info.outputPath('phase-undo-panel.png')});
 await payLast();await press(page.getByRole('button',{name:'주사위 굴리기',exact:true}));await expect.poll(async()=>(await current(page)).turn.stage).toBe('player-turn');
 await expect(prior).toBeDisabled();
});

test('two ordinary die selections undo the confirmed action in one step; toolbar and castle remain aligned',async({page},info)=>{
 const game=monasterySixFixture();await load(page,game,true);
 const toolbar=page.locator('.direct-toolbar'),row=toolbar.locator('.turn-action-row');
 await expect(toolbar.locator('.turn-heading')).toContainText('A페이즈 1라운드');
 const bounds=await row.evaluate(e=>{const [a,b,c]=[...e.children].map(child=>child.getBoundingClientRect());return {aligned:a.right<=b.left&&b.right<=c.left,overflow:e.scrollWidth>e.clientWidth};});
 expect(bounds).toEqual({aligned:true,overflow:false});
 await expect(toolbar.getByLabel('현재 은화')).toBeVisible();
 const castle=page.locator('.estate-panel').first().locator('[data-estate-art] [data-isolated-art="castle"]').first();
 await expect(castle).toBeVisible();
 expect(await castle.evaluate(e=>{const m=(e as SVGGraphicsElement).getScreenCTM()!;return Math.abs(Math.hypot(m.a,m.b)-Math.hypot(m.c,m.d));})).toBeLessThan(.001);
 await toolbar.screenshot({path:info.outputPath('toolbar.png')});
 await page.locator('.estate-panel').first().screenshot({path:info.outputPath('estate.png')});
 await expect(page.locator('.common-board-panel [data-victory-shield="55"]')).toHaveCount(1);
 await expect(page.locator('.common-board-panel').getByText(/공급완료|다음 공급/)).toHaveCount(0);
 await expect(page.getByText(/프로젝트 복원판/)).toHaveCount(0);
 await press(toolbar.getByRole('button',{name:/^행동 주사위 1 눈/}));await press(toolbar.getByLabel('일꾼 자원',{exact:true}));
 await expect.poll(async()=>(await current(page)).revision).toBe(game.revision+1);
 const die=toolbar.getByRole('button',{name:/^행동 주사위 2 눈/});
 for(let i=0;i<3;i++)await press(die);
 await press(toolbar.getByRole('button',{name:'이전 행동으로',exact:true}));await expect.poll(()=>current(page)).toEqual(game);
});
