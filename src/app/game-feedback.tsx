"use client";

import {useSyncExternalStore} from "react";

const key = "burgundy-expanded:game-feedback-v1";
const speeds = {off:0, fast:.5, normal:1, slow:1.5} as const;
type Preference = {speed:keyof typeof speeds; enabled:boolean; volume:number; actions:boolean; actionVolume:number; rewards:boolean};
const defaults:Preference = {speed:"normal",enabled:true,volume:100,actions:true,actionVolume:40,rewards:true};
const listeners = new Set<()=>void>();
let saved:Preference|undefined;

export function feedbackPreference():Preference {
  if (typeof window === "undefined") return defaults;
  if (saved) return saved;
  try {
    const value = JSON.parse(localStorage.getItem(key)??"null");
    saved = {
      speed: typeof value?.speed === "string" && Object.hasOwn(speeds,value.speed) ? value.speed : defaults.speed,
      enabled: typeof value?.enabled === "boolean" ? value.enabled : defaults.enabled,
      volume: Number.isInteger(value?.volume) && value.volume>=0 && value.volume<=100 ? value.volume : defaults.volume,
      actions: typeof value?.actions === "boolean" ? value.actions : defaults.actions,
      actionVolume: Number.isInteger(value?.actionVolume) && value.actionVolume>=0 && value.actionVolume<=100 ? value.actionVolume : defaults.actionVolume,
      rewards: typeof value?.rewards === "boolean" ? value.rewards : defaults.rewards,
    };
  } catch { saved = defaults; }
  return saved;
}

export const subscribeFeedback = (listener:()=>void) => {listeners.add(listener); return ()=>{listeners.delete(listener);};};
const serverPreference = () => defaults;
export const movementSpeed = () => matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : speeds[feedbackPreference().speed];

// Original short percussive sounds, synthesized and cached in the device audio buffer.
type Note = readonly [start:number, decay:number, pitch:number, strength:number, timbre:"wood"|"metal"|"cloth"|"bell"|"horn"];
const cues = {
  take:[[0,.085,270,.43,"wood"],[.026,.07,430,.16,"wood"]],
  place:[[0,.105,175,.61,"wood"],[.014,.072,316,.3,"wood"]],
  dice:[[0,.08,215,.35,"wood"],[.07,.085,325,.45,"wood"],[.15,.094,267,.38,"wood"],[.235,.092,210,.46,"wood"],[.32,.105,328,.35,"wood"],[.415,.095,259,.43,"wood"],[.515,.105,214,.49,"wood"],[.605,.08,295,.26,"wood"]],
  silver:[[0,.15,610,.38,"metal"],[.043,.16,810,.24,"metal"]],
  goods:[[0,.07,380,.32,"wood"]],
  sell:[[0,.09,265,.32,"cloth"],[.032,.08,335,.22,"wood"]],
  worker:[[0,.08,206,.42,"wood"],[.034,.075,304,.24,"wood"]],
  shield:[[0,.16,318,.48,"metal"],[.02,.09,158,.33,"wood"]],
  vine:[[0,.09,236,.34,"wood"],[.018,.095,390,.18,"wood"]],
  trade:[[0,.053,465,.36,"wood"]],
  discard:[[0,.15,145,.36,"cloth"]],
  region:[[0,.17,330,.25,"bell"],[.073,.2,494,.23,"bell"]],
  color:[[0,.21,330,.29,"bell"],[.082,.225,440,.25,"bell"],[.166,.26,554,.29,"bell"]],
  points:[[0,.16,392,.20,"bell"]],
  undo:[[0,.075,410,.24,"wood"],[.06,.15,220,.27,"cloth"]],
  phase:[[0,.28,260,.34,"bell"],[.16,.30,390,.21,"bell"]],
  finish:[[0,.23,262,.35,"horn"],[.16,.24,330,.34,"horn"],[.33,.33,392,.39,"horn"]],
} satisfies Record<string,readonly Note[]>;
export type Cue = keyof typeof cues;
const rewards = new Set<Cue>(["region","color","points","phase","finish"]);
const last = new Map<Cue,number>();
const buffers = new Map<Cue,AudioBuffer>();
const waves=new Map<Cue,string>();
const rate=22050;
type MediaChannel={element:HTMLAudioElement;ready:boolean;priming:boolean;pending?:{cue:Cue;preview:boolean;at:number}};
const media:MediaChannel[]=[];
let audio:AudioContext|undefined;
let mixer:GainNode|undefined;
let priorityUntil = 0;

export const masterSoundGain = () => feedbackPreference().enabled ? feedbackPreference().volume/100 : 0;

export function prioritizeTurnSound(){
  priorityUntil = performance.now()+350;
  for(const channel of media)if(!channel.element.paused)channel.element.volume*=.2;
  if(!audio||!mixer)return;
  const now=audio.currentTime;
  mixer.gain.cancelScheduledValues(now);
  mixer.gain.setValueAtTime(.16,now);
  mixer.gain.setValueAtTime(.16,now+.27);
  mixer.gain.linearRampToValueAtTime(1,now+.35);
}

export function unlockFeedback(event:Event){
  if(!event.isTrusted || !masterSoundGain()) return;
  try {
    const Context = window.AudioContext ?? (window as Window & {webkitAudioContext?:typeof AudioContext}).webkitAudioContext;
    if(!Context){
      while(media.length<2)media.push({element:new Audio(),ready:false,priming:false});
      for(const channel of media){
        if(channel.ready||channel.priming)continue;
        const {element}=channel;
        channel.priming=true;
        element.src=wave("trade");element.muted=true;
        void element.play().then(()=>{
          element.pause();channel.ready=true;
          const pending=channel.pending;delete channel.pending;
          if(pending&&performance.now()-pending.at<500)playCue(pending.cue,pending.preview);
        }).catch(()=>{}).finally(()=>{channel.priming=false;});
      }
      return;
    }
    if(!audio){
      audio=new Context();
      mixer=audio.createGain();
      mixer.connect(audio.destination);
    }
    if(audio.state!=="running")void audio.resume().catch(()=>{});
  } catch { /* Browser audio availability never blocks a game action. */ }
}

function samples(cue:Cue){
  const notes:readonly Note[] = cues[cue];
  const out=new Float32Array(Math.ceil(Math.max(...notes.map(([start,decay])=>start+decay))*rate));
  let seed=29;
  for(const [start,length,pitch,strength,timbre] of notes){
    const offset=Math.round(start*rate);
    let smooth=0;
    for(let i=0;i<Math.floor(length*rate);i++){
      const t=i/rate, angle=2*Math.PI*pitch*t, fade=Math.min(t/.004,1)*Math.pow(1-t/length,2.5);
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      smooth=.74*smooth+.26*(seed/2147483648-1);
      const tone=Math.sin(angle);
      const texture=timbre==="wood"?.69*tone+.70*smooth
        :timbre==="metal"?.53*tone+.29*Math.sin(angle*2.71)+.12*Math.sin(angle*4.08)
        :timbre==="cloth"?1.55*smooth+.12*tone
        :timbre==="bell"?.73*tone+.17*Math.sin(angle*2.01)+.07*Math.sin(angle*3.6)
        :.77*tone+.14*Math.sin(angle*2)+.06*Math.sin(angle*3);
      out[offset+i]+=strength*fade*texture;
    }
  }
  return out;
}

function wave(cue:Cue){
  const previous=waves.get(cue);
  if(previous)return previous;
  const pcm=samples(cue),bytes=new ArrayBuffer(44+pcm.length*2),header=new DataView(bytes);
  const word=(offset:number,text:string)=>{for(let i=0;i<text.length;i++)header.setUint8(offset+i,text.charCodeAt(i));};
  word(0,"RIFF");header.setUint32(4,bytes.byteLength-8,true);word(8,"WAVEfmt ");header.setUint32(16,16,true);
  header.setUint16(20,1,true);header.setUint16(22,1,true);header.setUint32(24,rate,true);header.setUint32(28,rate*2,true);
  header.setUint16(32,2,true);header.setUint16(34,16,true);word(36,"data");header.setUint32(40,pcm.length*2,true);
  for(let i=0;i<pcm.length;i++)header.setInt16(44+i*2,Math.max(-1,Math.min(1,pcm[i]))*32767,true);
  const url=URL.createObjectURL(new Blob([bytes],{type:"audio/wav"}));
  waves.set(cue,url);
  return url;
}

export function playCue(cue:Cue,preview=false):(()=>void)|undefined {
  const p=feedbackPreference(), reward=rewards.has(cue), master=masterSoundGain();
  if(!master || !p.actionVolume || !(reward?p.rewards:p.actions) || document.hidden)return;
  const now=performance.now();
  if(!preview && now-(last.get(cue)??-Infinity)<(cue==="goods"?55:145))return;
  const level=master*p.actionVolume/100*(now<priorityUntil?.48:1);
  if(!audio||!mixer){
    const channel=media[Number(reward)];
    if(!channel)return;
    if(!channel.ready){if(channel.priming)channel.pending={cue,preview,at:now};return;}
    last.set(cue,now);
    const {element}=channel;
    element.src=wave(cue);element.volume=level;element.muted=false;
    void element.play().catch(()=>{channel.ready=false;});
    return ()=>element.pause();
  }
  if(audio.state!=="running")return;
  last.set(cue,now);
  try {
    const source=audio.createBufferSource(), volume=audio.createGain();
    let buffer=buffers.get(cue);
    if(!buffer){const pcm=samples(cue);buffer=audio.createBuffer(1,pcm.length,rate);buffer.getChannelData(0).set(pcm);buffers.set(cue,buffer);}
    source.buffer=buffer;
    volume.gain.value=level;
    source.connect(volume);
    volume.connect(mixer);
    source.onended=()=>{source.disconnect();volume.disconnect();};
    source.start();
    return ()=>{try{source.stop();}catch{}};
  } catch { return; }
}

export function FeedbackSettings(){
  const p=useSyncExternalStore(subscribeFeedback,feedbackPreference,serverPreference);
  function change(fields:Partial<Preference>){
    saved={...feedbackPreference(),...fields};
    try{localStorage.setItem(key,JSON.stringify(saved));}catch{}
    if(audio&&mixer){
      const now=audio.currentTime;
      mixer.gain.cancelScheduledValues(now);
      mixer.gain.setTargetAtTime(saved.enabled&&saved.volume&&saved.actionVolume?1:0,now,.015);
    }
    for(const [index,channel] of media.entries())if(!saved.enabled||!saved.volume||!saved.actionVolume||!(index?saved.rewards:saved.actions))channel.element.pause();
    for(const notify of listeners)notify();
  }
  return <div className="feedback-settings" role="group" aria-label="이동 애니메이션 및 효과음">
    <label>애니메이션 속도 <select value={p.speed} onChange={e=>change({speed:e.target.value as Preference["speed"]})}>
      <option value="off">끄기</option><option value="fast">빠르게</option><option value="normal">보통</option><option value="slow">느리게</option>
    </select></label>
    <label><input type="checkbox" checked={p.enabled} onChange={e=>change({enabled:e.target.checked})}/>전체 효과음</label>
    <label>전체 효과음 음량 <input type="range" min={0} max={100} value={p.volume} aria-valuetext={`${p.volume}%`} onChange={e=>change({volume:e.currentTarget.valueAsNumber})}/><span aria-hidden="true">{p.volume}%</span></label>
    <label><input type="checkbox" checked={p.actions} onChange={e=>change({actions:e.target.checked})}/>행동 효과음</label>
    <label>행동 효과음 음량 <input type="range" min={0} max={100} value={p.actionVolume} aria-valuetext={`${p.actionVolume}%`} onChange={e=>change({actionVolume:e.currentTarget.valueAsNumber})}/><span aria-hidden="true">{p.actionVolume}%</span></label>
    <label><input type="checkbox" checked={p.rewards} onChange={e=>change({rewards:e.target.checked})}/>보상 및 완성 효과음</label>
    <div className="feedback-previews"><button type="button" disabled={!p.enabled||!p.actions||!p.volume||!p.actionVolume} onClick={()=>playCue("place",true)}>행동음 미리 듣기</button><button type="button" disabled={!p.enabled||!p.rewards||!p.volume||!p.actionVolume} onClick={()=>playCue("color",true)}>보상음 미리 듣기</button></div>
  </div>;
}
