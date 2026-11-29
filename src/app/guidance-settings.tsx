"use client";
import {startTransition,useEffect,useState} from "react";
const key="burgundy-expanded:pinned-guidance-v1";
export function usePinnedGuidance(){
 const [pinned,setPinned]=useState(true);
 useEffect(()=>{try{const value=localStorage.getItem(key);startTransition(()=>setPinned(value!=="off"));}catch{}},[]);
 const change=(value:boolean)=>{setPinned(value);try{localStorage.setItem(key,value?"on":"off");}catch{}};
 return [pinned,change] as const;
}
export function GuidanceSetting({pinned,onChange,label="합법 행동 및 안내 문구 상단 고정"}:{pinned:boolean;onChange:(value:boolean)=>void;label?:string}){
 return <label className="guidance-setting"><input type="checkbox" checked={pinned} onChange={e=>onChange(e.target.checked)}/>{label}</label>;
}

const opacityKey="burgundy-expanded:guidance-opacity-v1";
export function useGuidanceOpacity(){
 const [value,setValue]=useState(100);
 useEffect(()=>{
  try{
   const stored=localStorage.getItem(opacityKey);
   if(stored!==null&&/^(100|[0-9]{1,2})$/.test(stored))startTransition(()=>setValue(Number(stored)));
  }catch{}
 },[]);
 const onChange=(opacity:number)=>{
  setValue(opacity);
  try{localStorage.setItem(opacityKey,String(opacity));}catch{}
 };
 return {value,onChange};
}

export function GuidanceOpacitySetting({value,onChange}:{value:number;onChange:(value:number)=>void}){
 return <label className="guidance-opacity-setting">
  <span>상단 안내 패널 불투명도</span>
  <input type="range" min={0} max={100} value={value} aria-valuetext={`${value}%`} onChange={e=>onChange(e.target.valueAsNumber)}/>
  <span aria-hidden="true">{value}%</span>
 </label>;
}
