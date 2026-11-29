import {test,expect,type Locator,type Page} from '@playwright/test';
import {customGame,customMount,moveTile} from '../fixtures/custom-rules';
import {townHallVineFixture} from '../fixtures/vineyards';
import {applyCoreAction} from '../../src/game/core/engine';
import {reopenVineOrder} from '../../src/game/core/vineyard-effects';
import {directActions} from '../../src/game/direct-actions';
import {serializeSavedGame} from '../../src/game/save';
import {beginHistory} from '../../src/game/turn-history';
import {serializeTurnHistory} from '../../src/game/turn-history-cache';
import type {GameState} from '../../src/game/types';

test.setTimeout(70_000);
const pid='seat-1';
const current=(p:Page):Promise<GameState>=>p.evaluate(()=>JSON.parse(localStorage.getItem('burgundy-expanded:local-v1')!).game);
const back=(p:Page)=>p.getByRole('button',{name:'이전 행동으로',exact:true});
const toolbar=(p:Page)=>p.getByRole('region',{name:'직접 게임 조작',exact:true});
const estate=(p:Page)=>p.locator(`.estate-panel[data-player-id="${pid}"]`);
const supply=(p:Page,id:string)=>p.locator(`.common-board-panel [data-tile-id="${id}"]`);
const storage=(p:Page,i:number)=>estate(p).locator('.estate-keyspaces button').nth(i);
async function tap(l:Locator){
 if(await l.page().evaluate(()=>navigator.maxTouchPoints>0))await l.tap();else await l.click();
}
async function load(p:Page,game:GameState){
 const save=serializeSavedGame({format:'burgundy-local-v1',randomAlgorithm:'counter-v1',game,logs:[],view:{hotseat:true,zoom:1,focus:true,table:true,boardZooms:{}},undo:serializeTurnHistory(game,[],beginHistory(game,[],true))});
 await p.addInitScript(s=>{if(!localStorage.getItem('burgundy-expanded:local-v1'))localStorage.setItem('burgundy-expanded:local-v1',s);},save);
 await p.goto('/');
 await expect(toolbar(p)).toBeVisible();
 await expect.poll(()=>current(p)).toEqual(game);
}

test('cancel both storage replacement drafts and undo the paid replacement including shield 19',async({page},info)=>{
 let game=customMount(customGame(4,true,true,true),19);
 for(let i=0;i<3;i++)game=moveTile(game,t=>t.type==='mine',undefined,0,i).game;
 const options=directActions(game,pid),take=options.find(a=>a.type==='use-die'&&a.intent.kind==='take-tile');
 const buy=options.find(a=>a.type==='buy-black-tile'&&a.storageSlot===1);
 if(take?.type!=='use-die'||take.intent.kind!=='take-tile'||buy?.type!=='buy-black-tile')throw Error('missing acquisition');
 await load(page,game);
 const dice=toolbar(page).locator('.direct-dice button');
 await tap(dice.nth(game.dice.players[pid].findIndex(d=>d.id===take.dieId)));
 await tap(supply(page,take.intent.tileId));
 await expect(page.getByLabel('현재 행동 안내',{exact:true})).toHaveText('교체할 저장고 타일을 선택하세요.');
 await expect(back(page)).toBeEnabled();
 await tap(back(page));await expect.poll(()=>current(page)).toEqual(game);
 await expect(dice.nth(0)).toHaveAttribute('aria-pressed','false');
 const purchase=page.getByLabel('보드에서 은화 구매 선택',{exact:true});
 await purchase.check();
 await tap(supply(page,buy.tileId));
 await expect(page.getByLabel('현재 행동 안내',{exact:true})).toHaveText('교체할 저장고 타일을 선택하세요.');
 await toolbar(page).screenshot({path:info.outputPath('cancel-storage-replacement.png')});
 await tap(back(page));await expect(purchase).not.toBeChecked();expect(await current(page)).toEqual(game);
 await purchase.check();await tap(supply(page,buy.tileId));await tap(storage(page,1));
 await expect(page.getByRole('alertdialog',{name:'교체 확인'})).toBeVisible();
 await tap(page.getByRole('button',{name:'교체 확정',exact:true}));
 await expect.poll(async()=>(await current(page)).players[0].storage[1]).toBe(buy.tileId);
 const bought=await current(page);
 expect(bought.market.removedTileIds).toContain(game.players[0].storage[1]);
 expect(bought.players[0].silver).toBe(game.players[0].silver);
 expect(bought.turn.blackPurchaseUsed).toBe(true);
 await page.reload();
 await tap(back(page));await expect.poll(()=>current(page)).toEqual(game);
});

test('a chosen vineyard reward can be changed and its later purchase and placement unwind independently',async({page},info)=>{
 const game=reopenVineOrder(townHallVineFixture())!;
 const toolbarEffects=toolbar(page).getByLabel('사용 가능한 효과',{exact:true});
 await load(page,game);
 const hall=toolbarEffects.getByRole('button',{name:/무료 배치 먼저/}),warehouse=toolbarEffects.getByRole('button',{name:/상품 판매 먼저/});
 const first=(await hall.boundingBox())!,second=(await warehouse.boundingBox())!;
 expect(Math.abs(first.x-second.x)).toBeLessThan(2);
 expect(first.y+first.height<=second.y||second.y+second.height<=first.y).toBeTruthy();
 const box=(await toolbar(page).boundingBox())!;
 expect(box.x+box.width).toBeLessThanOrEqual(page.viewportSize()!.width+1);
 const row=toolbar(page).locator('.turn-action-row');
 await expect(row).toHaveJSProperty('scrollWidth',await row.evaluate(el=>el.clientWidth));
 await toolbar(page).screenshot({path:info.outputPath('vineyard-toolbar.png')});
 await tap(hall);await expect(toolbarEffects.getByRole('button',{name:'다른 포도밭 효과 선택'})).toBeVisible();
 await tap(toolbarEffects.getByRole('button',{name:'다른 포도밭 효과 선택'}));
 await tap(warehouse);
 const sale=estate(page).locator('.player-goods-storage button:enabled').first();
 await tap(sale);
 await expect.poll(async()=>(await current(page)).players[0].soldGoods.length).toBeGreaterThan(game.players[0].soldGoods.length);
 const firstUsed=await current(page);
 const candidate=directActions(firstUsed,pid).find(a=>{
  if(a.type!=='buy-black-tile')return false;
  const preview=applyCoreAction(firstUsed,a);
  return preview.ok&&preview.value.state.turn.pendingChoice?.options.some(o=>(o.payload as {intent?:{tileId:string}}|null)?.intent?.tileId===a.tileId);
 });
 if(candidate?.type!=='buy-black-tile')throw Error('no enabling purchase');
 await page.getByLabel('보드에서 은화 구매 선택',{exact:true}).check();
 await tap(supply(page,candidate.tileId));
 await expect.poll(async()=>(await current(page)).players[0].storage).toContain(candidate.tileId);
 const bought=await current(page);
 const target=bought.turn.pendingChoice!.options.map(o=>(o.payload as {intent?:{tileId:string;cellId:string}}|null)?.intent).find(i=>i?.tileId===candidate.tileId)!;
 await tap(storage(page,candidate.storageSlot));
 await tap(estate(page).locator(`[data-estate-cell="${target.cellId}"]`));
 await expect.poll(async()=>(await current(page)).players[0].duchy.cells.find(c=>c.id===target.cellId)?.tileId).toBe(candidate.tileId);
 await tap(back(page));await expect.poll(()=>current(page)).toEqual(bought);
 await tap(back(page));await expect.poll(()=>current(page)).toEqual(firstUsed);
 await tap(back(page));
 await expect.poll(async()=>(await current(page)).players[0].soldGoods).toEqual(game.players[0].soldGoods);
 await expect(hall).toBeVisible();await expect(warehouse).toBeVisible();
});

test('shield 21 and voluntary shield 19 disposal are separate browser undo steps',async({page})=>{
 const {game,tileId}=moveTile(customMount(customMount(customGame(3),21),19),t=>t.type==='ship',undefined,1);
 await load(page,game);
 const effects=toolbar(page).getByLabel('사용 가능한 효과',{exact:true});
 const purchase=effects.locator('details').filter({hasText:'방패 21번 · 상대 저장고 구매'});
 await tap(purchase.locator('summary'));
 await tap(purchase.getByRole('button',{name:/왕실B의 .* 선택/}));
 await tap(back(page));await expect(purchase.getByRole('button',{name:'구매 확정'})).toHaveCount(0);
 await tap(purchase.getByRole('button',{name:/왕실B의 .* 선택/}));
 await tap(purchase.getByRole('button',{name:'구매 확정'}));
 await expect.poll(async()=>(await current(page)).players[0].storage).toContain(tileId);
 const bought=await current(page),discard=effects.locator('details').filter({hasText:'보관 타일 폐기'});
 await tap(discard.locator('summary'));
 await tap(discard.getByRole('button',{name:/폐기 후보/}));
 await tap(discard.getByRole('button',{name:'타일 폐기 확정'}));
 await expect.poll(async()=>(await current(page)).players[0].silver).toBe(game.players[0].silver);
 await tap(back(page));await expect.poll(()=>current(page)).toEqual(bought);
 await tap(back(page));await expect.poll(()=>current(page)).toEqual(game);
});

test('a church with no eligible supply automatically skips and the triggering placement undoes its log',async({page})=>{
 const {game:ready,tileId}=moveTile(customGame(2),t=>t.type==='building'&&t.building==='church');
 const isChurchTarget=(id:string|null)=>id!==null&&['castle','mine','monastery'].includes(ready.tiles[id].type);
 const game:GameState={...ready,market:{...ready.market,
  removedTileIds:[...ready.market.removedTileIds,...ready.market.numberedDepots.flatMap(d=>d.slots.flatMap(s=>s.tileId&&isChurchTarget(s.tileId)?[s.tileId]:[]))],
  numberedDepots:ready.market.numberedDepots.map(d=>({...d,slots:d.slots.map(s=>isChurchTarget(s.tileId)?{...s,tileId:null}:s)})),
 }};
 const action=directActions(game,pid).find(a=>a.type==='use-die'&&a.intent.kind==='place-tile'&&a.intent.tileId===tileId);
 if(action?.type!=='use-die'||action.intent.kind!=='place-tile')throw Error('church fixture needs a legal neighboring cell');
 await load(page,game);
 await tap(toolbar(page).locator('.direct-dice button').nth(game.dice.players[pid].findIndex(d=>d.id===action.dieId)));
 await tap(storage(page,0));
 await tap(estate(page).locator(`[data-estate-cell="${action.intent.cellId}"]`));
 await expect.poll(async()=>(await current(page)).revision).toBe(game.revision+2);
 expect((await current(page)).turn.pendingChoice).toBeNull();
 await tap(page.locator('.action-log-panel summary'));
 await expect(page.locator('.action-log-panel').getByText(/교회.*자동 건너뜀/)).toHaveCount(1);
 await tap(back(page));await expect.poll(()=>current(page)).toEqual(game);
 await expect(page.locator('.action-log-panel').getByText(/교회.*자동 건너뜀/)).toHaveCount(0);
});
