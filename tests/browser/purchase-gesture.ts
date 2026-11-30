import type {Locator} from '@playwright/test';

export async function purchaseTile(tile:Locator){
 const page=tile.page();
 if(!await page.evaluate(()=>navigator.maxTouchPoints>0)){
  await tile.dblclick();
  return;
 }
 await tile.scrollIntoViewIfNeeded();
 const {x,y}=await tile.evaluate(element=>{
  const rect=element.getBoundingClientRect();
  const x=rect.x+rect.width/2,y=rect.y+rect.height/2;
  if(!element.contains(document.elementFromPoint(x,y)))throw new Error('Purchase tile center must be hittable');
  return {x,y};
 });
 await page.touchscreen.tap(x,y);
 await page.touchscreen.tap(x,y);
}
