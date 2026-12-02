import {expect,test,type Page} from '@playwright/test';
import {lastTurnWithEmptyBlackMarket} from '../fixtures/phase-progression';
import {createPracticeSession} from '../../src/game/practice';
import {serializeSavedGame} from '../../src/game/save';
import {playerPaint} from '../../src/game/player-colors';
import type {GameState} from '../../src/game/types';

const savedGame=(page:Page):Promise<GameState>=>page.evaluate(()=>JSON.parse(localStorage.getItem('burgundy-expanded:local-v1')!).game);
async function load(page:Page,game:GameState,computerPlayerIds:readonly string[]=[]){
  const save=serializeSavedGame({format:'burgundy-local-v1',randomAlgorithm:'counter-v1',game,logs:[],
    view:{hotseat:true,zoom:1,focus:false,table:true,boardZooms:{},computerPlayerIds}});
  await page.addInitScript(text=>{
    if(!localStorage.getItem('burgundy-expanded:local-v1'))localStorage.setItem('burgundy-expanded:local-v1',text);
  },save);
  await page.goto('/');
}

test('round leader keeps the same color and heading before, during and after rolling',async({page},info)=>{
  const game=createPracticeSession({seed:'round-heading',names:['첫 좌석','굴림 담당','다른 좌석'],firstSeat:1});
  const leader=game.players[1],text=`A페이즈 1라운드 ${leader.name}`;
  await page.clock.install();
  await load(page,game);
  const heading=page.locator('.direct-toolbar .turn-heading'),name=heading.locator('span');
  await expect(heading).toHaveText(text);
  expect(await name.evaluate((el,color)=>{const probe=document.createElement('span');probe.style.color=color;el.append(probe);
    const match=getComputedStyle(el).color===getComputedStyle(probe).color;probe.remove();return match;
  },playerPaint(leader).ink)).toBe(true);
  await heading.screenshot({path:info.outputPath('before-roll.png')});
  await page.clock.pauseAt((await page.evaluate(()=>Date.now()))+5_000);
  await page.getByRole('button',{name:'주사위 굴리기',exact:true}).press('Enter');
  await expect(page.getByLabel('현재 행동 안내',{exact:true})).toHaveText('주사위를 굴리고 있습니다.');
  await expect(heading).toHaveText(text);
  await page.clock.runFor(850);
  await expect(page.getByLabel('현재 행동 안내',{exact:true})).toHaveText('주사위를 선택하세요.');
  await expect(heading).toHaveText(text);
});

for(const computer of [false,true])test(`empty shield 15 preserves the phase and progresses in ${computer?'AI hotseat':'hotseat'}`,async({page})=>{
  const before=lastTurnWithEmptyBlackMarket();
  await load(page,before,computer?['seat-1']:[]);
  const heading=page.locator('.direct-toolbar .turn-heading');
  await expect(heading).toHaveText('A페이즈 5라운드 규칙B');
  await page.getByRole('button',{name:'턴 종료',exact:true}).click();
  await expect.poll(async()=>(await savedGame(page)).turn.phase).toBe(computer?'B':'A');
  if(!computer){
    await expect(page.getByRole('button',{name:'방패 유지',exact:true})).toBeEnabled();
    const upkeep=await savedGame(page);
    expect(upkeep.status).toBe('playing');
    expect(upkeep.players).toEqual(before.players);
    expect(upkeep.turn.pendingChoice?.options.some(o=>o.id==='free:15:none')).toBe(false);
    await page.reload();
    await expect(page.getByRole('button',{name:'방패 유지',exact:true})).toBeEnabled();
    await page.getByRole('button',{name:'방패 유지',exact:true}).click();
    await expect(heading).toHaveText('B페이즈 1라운드 규칙A');
    await page.getByRole('button',{name:'이전 행동으로',exact:true}).click();
    await expect.poll(()=>savedGame(page)).toEqual(upkeep);
    await page.getByRole('button',{name:'방패 유지',exact:true}).click();
    await expect(heading).toHaveText('B페이즈 1라운드 규칙A');
    await page.getByRole('button',{name:'주사위 굴리기',exact:true}).click();
    await expect(page.getByRole('button',{name:/^행동 주사위 1 눈/})).toBeEnabled();
  }else{
    await expect(heading).toContainText('B페이즈 1라운드');
    await expect.poll(async()=>(await savedGame(page)).turn.activePlayerId,{timeout:30_000}).toBe('seat-2');
  }
  await expect(page.getByRole('region',{name:'게임 결과',exact:true})).toHaveCount(0);
});
