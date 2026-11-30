"use client";
import {useState} from 'react';
import {DesignSetting} from './design-settings';
import {GuidanceOpacitySetting,GuidanceSetting} from './guidance-settings';
import {AndroidVineyardSetting} from './android-settings';
import {TurnSoundSetting} from './turn-sound';
import {FeedbackSettings} from './game-feedback';
import type {ComponentProps} from 'react';

export function GameSettings({pinned,onPinned,opacity,vineyards,turnSound,onOpen}:{pinned:boolean;onPinned:(value:boolean)=>void;opacity:ComponentProps<typeof GuidanceOpacitySetting>;vineyards:boolean;turnSound:ComponentProps<typeof TurnSoundSetting>;onOpen?:()=>void}){
 const [open,setOpen]=useState(false);
 return <details className="online-game-settings in-game-settings" onToggle={e=>{const next=e.currentTarget.open;setOpen(next);if(next)onOpen?.();}}><summary>⚙ 게임 설정</summary>{open&&<div className="online-settings-options"><GuidanceSetting pinned={pinned} onChange={onPinned} label="상단 턴 안내 따라오기"/><GuidanceOpacitySetting {...opacity}/><DesignSetting label="디자인 1 적용"/><AndroidVineyardSetting enabled={vineyards}/><FeedbackSettings/><TurnSoundSetting {...turnSound}/></div>}</details>;
}
