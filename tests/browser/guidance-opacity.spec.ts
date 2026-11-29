import {expect,test,type Locator,type Page} from '@playwright/test';

const label='상단 안내 패널 불투명도';
const panelOf=(page:Page,online=false)=>page.locator(online?'.online-controls':'.direct-toolbar');
const setting=(page:Page)=>page.getByRole('slider',{name:label,exact:true});
const openSettings=(page:Page)=>page.locator('.in-game-settings>summary').click();
const opaque='rgb(255, 245, 223)';
const background=(opacity:number)=>`rgba(255, 245, 223, ${opacity})`;

async function checkTransparency(panel:Locator, slider:Locator) {
 const content=panel.locator('.action-guidance');
 const controls=panel.locator('.turn-controls');
 const appearance=await controls.evaluate(el=>{
  const css=getComputedStyle(el);
  return [css.opacity,css.color,css.backgroundColor];
 });
 const border=await panel.evaluate(el=>getComputedStyle(el).borderTopColor);
 await expect(slider).toHaveAttribute('min','0');
 await expect(slider).toHaveAttribute('max','100');
 await slider.fill('45');
 await expect(slider).toHaveAttribute('aria-valuetext','45%');
 await expect(panel).toHaveCSS('background-color',background(.45));
 await slider.press('Home');
 await expect(panel).toHaveCSS('background-color',background(0));
 await expect(panel).toHaveCSS('backdrop-filter','blur(0px)');
 await expect(panel).toHaveCSS('opacity','1');
 await expect(content).toHaveCSS('opacity','1');
 await expect(panel).toHaveCSS('position','sticky');
 await expect(panel).toHaveCSS('border-top-color',border);
 expect(await controls.evaluate(el=>{
  const css=getComputedStyle(el);
  return [css.opacity,css.color,css.backgroundColor];
 })).toEqual(appearance);
 await slider.press('End');
 await expect(slider).toHaveValue('100');
 await expect(panel).toHaveCSS('background-color',opaque);
}

test('local panel opacity is live and survives a new game and reload',async({page},info)=>{
 await page.goto('/');
 const panel=panelOf(page);
 await expect(panel).toHaveCSS('background-color',opaque);
 await openSettings(page);
 await expect(setting(page)).toHaveValue('100');
 await checkTransparency(panel,setting(page));
 await setting(page).fill('45');
 await openSettings(page);
 await panel.screenshot({path:info.outputPath('guidance-45.png')});
 await page.reload();
 await expect(panel).toHaveCSS('background-color',background(.45));
 await page.getByRole('button',{name:'⚙ 게임 준비',exact:true}).click();
 await expect(setting(page)).toHaveValue('45');
 await setting(page).fill('0');
 await page.getByLabel('시작 플레이어 결정 방식',{exact:true}).selectOption('manual');
 await page.getByRole('button',{name:'새 연습 시작',exact:true}).click();
 await expect(setting(page)).toHaveCount(0);
 await expect(panel).toHaveCSS('background-color',background(0));
 await page.reload();
 await expect(panel).toHaveCSS('background-color',background(0));
});

test('online panel shares the local preference and keeps its pin setting',async({page,baseURL})=>{
 const host=await page.request.post('/api/rooms',{data:{name:'불투명도 확인'},headers:{Origin:baseURL!}});
 expect(host.ok()).toBe(true);
 const {id,token}=await host.json();
 await page.addInitScript(seat=>localStorage.setItem('burgundy-online-seat-v1',JSON.stringify(seat)),{id,token});
 await page.goto('/');
 await openSettings(page);
 await setting(page).fill('65');
 await page.goto('/online');
 const panel=panelOf(page,true);
 await expect(panel).toHaveCSS('background-color',background(.65));
 await openSettings(page);
 await expect(setting(page)).toHaveValue('65');
 await checkTransparency(panel,setting(page));
 await page.getByLabel('상단 턴 안내 따라오기',{exact:true}).uncheck();
 await setting(page).fill('35');
 await expect(panel).toHaveCSS('background-color',background(.35));
 await expect(panel).toHaveCSS('position','static');
 await page.reload();
 await expect(panel).toHaveCSS('background-color',background(.35));
 await expect(panel).toHaveCSS('position','static');
 await page.goto('/');
 await expect(panelOf(page)).toHaveCSS('background-color',background(.35));
});
