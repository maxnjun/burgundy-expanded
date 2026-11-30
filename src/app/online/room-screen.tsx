"use client";
import {GameMotion} from "../game-motion";
import {onlineMotionFrame} from "../movement-state";
import {CurrentScores} from "../current-scores";
import {ShipGoodsGuide,shipGoodsGuide} from "../ship-goods-guide";
import {useSupplyPurchase} from "../supply-purchase";
import {GameSettings} from "../game-settings";
import {useTurnSound} from "../turn-sound";
import {DieFace,diceRollingText,rollForAction,shownDice,useDiceRoll} from "../dice-roll";
import {BoardSupplyLayout} from "../board-supply-layout";
import {FRUIT_NAMES} from "../vineyard-art";
import {ShieldDieChange,ShieldExtraDie,ShieldPairDice} from "../shield-dice";
import {PlacementCost} from "../placement-cost";
import {useGuidanceOpacity,usePinnedGuidance} from "../guidance-settings";
import {EarnedBonusTiles,RewardChoiceLabel} from "../reward-art";
import {ActionLog} from "../action-log";
import {DiscardedTiles} from "../discarded-tiles";
import {ShieldUpkeep,isShieldUpkeep} from "../shield-upkeep";
import {VERIFIED_BOARD_DEFINITIONS} from "../../game/boards/catalog";
import {PersonalScorePages} from "../score-pages";
import {EmptyEstateCell,EstateDecoration} from "../board-surfaces";
import {PLAYER_COLORS,PLAYER_PALETTE,playerColorKey,playerPaint} from "../../game/player-colors";
import type {StarterMethod} from "../../game/starting-player";
import {StarterDialog,StarterMethodSetting} from "../starting-player";
import {connectRoom,roomFetch,connectionError,type Seat,type ConnectionStatus} from "./room-connection";
import {loadRoomAction,queueRoomAction,clearRoomAction,postRoomAction,RoomActionError,type PendingRoomAction} from "./room-actions";
import {GAME_VERSION} from "../../game/release";
import {CustomBoardActions,ShieldDicePair,extensionPair,isCustomBoardAction,type CustomActionPick} from "../custom-board-actions";
import {GoodsInventory,SoldGoods,PlayerTileStorage} from "../player-inventory";
import {FinalScores} from "../final-scores";
import {TileEncyclopedia} from "../tile-encyclopedia";
import {tileHelpId,getTileHelp} from "../../game/tile-help";
import {GRAPES,keyOccupant,type Grape} from "../../game/vineyards";
import {VineyardBoard,VineyardSupply} from "../vineyard-board";
import {TradeRoutePanel} from "../trade-route-panel";
import {CommonBoard} from "../common-board";
import { BoardChoices, RangeOptions } from "../board-choices";
import { FortressMarkers } from "../fortress-markers";
import { fortressLinesFor } from "../../game/boards/fortress-lines";
import type { BoardRange } from "../../game/board-draft";
import { startTransition, useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import Link from "next/link";
import {boardChoice,startVineDiscard,validBoardChoice,vineyardDiscardGuidance,type BoardChoiceDraft} from "../../game/board-choice";
import type { RoomView } from "../../server/rooms";
import type {CSSProperties} from "react";
import type { GameAction, PlayerColor, PlayerState } from "../../game/types";
import { hasTileFrame } from "../tile-frame";
import { EstateTile, EstateGrid } from "../estate-tile";
import { estateCenter, estatePoints } from "../estate-geometry";
import {ResourceIcon} from "../resource-icon";
import type {ActionIntent} from "../../game/types";
import { terrainPaint } from "../tile-art";
import { MountedShield, ShieldDetails, ShieldThumbnail } from "../shield-art";
import { diceShieldStatus } from "../../game/shields";
import { TurnControls } from "../turn-controls";
import { BoardViewport } from "../board-viewport";

type PendingConnection={joining:boolean;id:string;token:string;payload:Record<string,unknown>};
const validSeat=(value:unknown):value is Seat=>{const s=value as Partial<Seat>|null;return !!s&&typeof s.id==="string"&&/^[a-f0-9]{24}$/.test(s.id)&&typeof s.token==="string"&&/^[A-Za-z0-9_-]{43,128}$/.test(s.token);};
const randomHex=(n:number)=>Array.from(crypto.getRandomValues(new Uint8Array(n)),x=>x.toString(16).padStart(2,"0")).join("");
const storageKey="burgundy-online-seat-v1";
function rememberSeat(seat:Seat){localStorage.setItem(storageKey,JSON.stringify(seat));localStorage.setItem(`burgundy-online-room:${seat.id}`,JSON.stringify(seat));window.history.replaceState(null,'',`/online?room=${seat.id}`);}

const identityStyle=(p:PlayerState)=>({"--player-color":playerPaint(p).fill,"--player-ink":playerPaint(p).ink}) as CSSProperties;
function LobbyProfile({player,players,busy,onSave}:{player:PlayerState;players:readonly PlayerState[];busy:boolean;onSave:(profile:{name:string;color:PlayerColor})=>void}){
  const [name,setName]=useState(player.name),[color,setColor]=useState(playerColorKey(player));
  return <fieldset className="online-profile" disabled={busy}><legend>내 이름·색상 수정</legend>
    <label>이름 <input aria-label="내 이름 수정" maxLength={30} value={name} onChange={e=>setName(e.target.value)}/></label>
    <label>색상 <select aria-label="내 색상 수정" value={color} onChange={e=>setColor(e.target.value as PlayerColor)}>{PLAYER_COLORS.map(c=><option value={c} key={c} disabled={players.some(p=>p.id!==player.id&&playerColorKey(p)===c)}>{PLAYER_PALETTE[c].name}</option>)}</select></label>
    <button disabled={!name.trim()||name.trim()===player.name&&color===playerColorKey(player)} onClick={()=>onSave({name:name.trim(),color})}>이름·색상 저장</button>
    <small>게임 시작 전 본인만 수정할 수 있으며, 저장하면 내 준비가 해제됩니다.</small>
  </fieldset>;
}

export default function OnlineGame(){
 const [pinnedGuidance,setPinnedGuidance]=usePinnedGuidance();
  const guidanceOpacity=useGuidanceOpacity();
  const requestInFlight=useRef(false),automaticRequested=useRef("");
  const recoveryAttempts=useRef(0),needsResync=useRef(true);
  const [pendingAction,setPendingAction]=useState<PendingRoomAction|null>(null),[recoveredSeat,setRecoveredSeat]=useState("");
  const [submissionError,setSubmissionError]=useState("");
  const [pendingSupply,setPendingSupply]=useState<string|null>(null);
  const [purchaseMode,setPurchaseMode]=useState(false);
  const [monasteryMode,setMonasteryMode]=useState(false);
  const [selectedVineTileId,setSelectedVineTileId]=useState<string|null>(null);
  const [vineRotation,setVineRotation]=useState(0);
  const [selectedDie,setSelectedDie]=useState<string>(),[storageTile,setStorageTile]=useState<string|null>(null),[goodsSelecting,setGoodsSelecting]=useState<number|null>(null);
  const [randomBoards,setRandomBoards]=useState(false),[boardRange,setBoardRange]=useState<BoardRange>("base");
  const [starterMethod,setStarterMethod]=useState<StarterMethod>("roll");
  const [manualStarter,setManualStarter]=useState(0);
  const [starterDialogClosed,setStarterDialogClosed]=useState<string|null>(null);
  const [shieldDicePair,setShieldDicePair]=useState("");
  const [customPick,setCustomPick]=useState<CustomActionPick|null>(null);
  const [customDraft,setCustomDraft]=useState<{revision:number;mode:"reserve"|"recolor";cellId:string}|null>(null);
  const [pairDie,setPairDie]=useState("");
  const [shieldRules,setShieldRules]=useState(false);
  const [geese,setGeese]=useState(true);
  const [whiteCastles,setWhiteCastles]=useState(false);
  const [inns,setInns]=useState(false);
  const [vineyards,setVineyards]=useState(false);
  const [excludedGrapes,setExcludedGrapes]=useState<Grape[]>([]);
  const [tradeRoutes,setTradeRoutes]=useState(false);
  const [selectedOnlineShield,setSelectedOnlineShield]=useState<string|null>(null),[detailShield,setDetailShield]=useState<number|null>(null),[ordinaryReplacement,setReplacement]=useState<GameAction|null>(null);
  const [choiceDraft,setChoiceDraft]=useState<BoardChoiceDraft|null>(null);
  const [previousSeat,setPreviousSeat]=useState<Seat|null>(null);
  const [seat,setSeat]=useState<Seat|null>(null),[view,setView]=useState<RoomView|null>(null);
  const starterRolls=view?.lobby?.starterRolls;
  const canPrepareStart=!!view?.joined&&!!view.lobby?.ready.every(Boolean)&&(!view.boardDraft||view.boardDraft.seats.every(s=>s.selected));
  const selectedShieldNumber=view?.shields?.slots.find(slot=>slot.id===selectedOnlineShield)?.shieldNumber;
  const shieldStatus=(number:number,playerId=view?.shields?.mounted.find(m=>m.shieldNumber===number)?.playerId)=>
    !view||playerId===undefined?undefined:diceShieldStatus(view.shields,view,view.dice,playerId,number);
  const [color,setColor]=useState<PlayerColor|"">("");
  const [name,setName]=useState(""),[code,setCode]=useState(""),[error,setError]=useState(""),[requestBusy,setBusy]=useState(false);
  const [connection,setConnection]=useState<ConnectionStatus>("connecting"),[updateVersion,setUpdateVersion]=useState(""),[pendingConnection,setPendingConnection]=useState<PendingConnection|null>(null),[copied,setCopied]=useState(false);
  const viewerId=view?.seat??"";
  const onlineTurn=view?.joined&&(!view.lobby||view.lobby.started)
    ?{...view,activePlayerId:view.activePlayerId??view.actions.find(a=>a.action.type==="roll-round")?.action.playerId??null}:null;
  const turnSound=useTurnSound(view&&view.id===seat?.id?view.id:null,onlineTurn,onlineTurn?.activePlayerId===viewerId);
  const diceRoll=useDiceRoll();
  const roundId=view?`${view.id}:${view.phase}:${view.round}`:null;
  const observedRound=useRef<{key:string|null;stage:RoomView["stage"]|undefined}|null>(null);
  const animateObservedRoll=useEffectEvent(()=>{
    const previous=observedRound.current;
    observedRound.current={key:roundId,stage:view?.stage};
    if(view&&previous?.key===roundId&&previous.stage==="round-setup"&&view.stage==="player-turn")
      diceRoll.start({kind:"round",playerId:view.seat});
  });
  useEffect(()=>{animateObservedRoll();},[roundId,view?.stage]);
  const busy=requestBusy||!!pendingAction||!!updateVersion||!!seat&&(!["live","polling"].includes(connection)||recoveredSeat!==`${seat.id}:${viewerId}`);
  const resetSelection=useCallback(()=>{setCustomDraft(null);setCustomPick(null);setShieldDicePair("");setPairDie("");setSelectedOnlineShield(null);setReplacement(null);setSelectedDie(undefined);setPurchaseMode(false);setMonasteryMode(false);setStorageTile(null);setSelectedVineTileId(null);setVineRotation(0);setPendingSupply(null);setGoodsSelecting(null);},[]);
  const custom=customDraft?.revision===view?.revision?customDraft:null;
  const customOptions=(view?.actions??[]).filter(isCustomBoardAction);
  const reserveFor=(id:string)=>customOptions.find(({action})=>action.type==="extension"&&action.command==="reserve-tile"&&(action.payload as {tileId:string}).tileId===id)?.action??null;
  const canRecolor=(id:string)=>custom?.mode==="recolor"&&customOptions.some(o=>o.target.recolor?.cellId===id);
  const choice=boardChoice(view?.actions??[],choiceDraft,view?.revision??-1);
  const replacement=choice.vineAction??ordinaryReplacement;
  const controlsBlocked=busy||!!choice.vine||!!diceRoll.roll;
  const myPlayer=view?.players.find(p=>p.id===view.seat);
  const playerGoodsCapacity=(id:string)=>view?.shields?.effectsActive&&view.shields.mounted.some(m=>m.playerId===id&&m.shieldNumber===23)?6:3;
  const goodsGuide=myPlayer&&view?.activePlayerId===myPlayer.id&&view.actions.some(({target})=>target.goods)
    ?shipGoodsGuide(myPlayer,playerGoodsCapacity(myPlayer.id),view.tradeRoutes?.routes[myPlayer.id]):undefined;
  function updateBoardChoice(draft:BoardChoiceDraft|null){
    setChoiceDraft(draft);
    if(!seat)return;
    try{const key="burgundy-board-choice:"+seat.id;if(draft)localStorage.setItem(key,JSON.stringify(draft));else localStorage.removeItem(key);}catch{}
  }
  const [zoom,setZoom]=useState(1),[commonZoom,setCommonZoom]=useState(1);
  const resumeConnection=useEffectEvent((pending:PendingConnection)=>void connect(pending.joining,pending));
  useEffect(()=>{
    try{
      const invite=new URLSearchParams(location.search).get("room");
      if(invite&&!/^[a-f0-9]{24}$/.test(invite)){startTransition(()=>setError("초대 링크의 방 코드를 확인하세요."));return;}
      const pendingRaw=localStorage.getItem(invite?`burgundy-online-pending:${invite}`:"burgundy-online-pending-v1");
      if(pendingRaw){const pending=JSON.parse(pendingRaw) as PendingConnection;if(validSeat(pending)&&typeof pending.joining==="boolean"&&pending.payload&&typeof pending.payload==="object"){startTransition(()=>{setPendingConnection(pending);setCode(pending.id);});const timer=setTimeout(()=>resumeConnection(pending),0);return()=>clearTimeout(timer);}}
      const raw=localStorage.getItem(invite?`burgundy-online-room:${invite}`:storageKey);
      if(raw){const saved=JSON.parse(raw) as Seat;if(validSeat(saved)){rememberSeat(saved);startTransition(()=>setSeat(saved));return;}}
      if(invite)startTransition(()=>setCode(invite));
    }catch{startTransition(()=>setError("좌석 저장을 읽지 못했습니다. 서버의 원래 자리는 유지됩니다."));}
  },[]);
  useEffect(()=>{
    const update=(e:Event)=>setUpdateVersion(String((e as CustomEvent).detail));window.addEventListener("burgundy-update",update);return()=>window.removeEventListener("burgundy-update",update);
  },[]);
  useEffect(()=>{
    if(!seat)return;
    let draft:BoardChoiceDraft|null=null;
    try{const saved:unknown=JSON.parse(localStorage.getItem("burgundy-board-choice:"+seat.id)??"null");if(validBoardChoice(saved))draft=saved;}catch{}
    startTransition(()=>setChoiceDraft(draft));
    return connectRoom(seat,data=>{if(needsResync.current){resetSelection();needsResync.current=false;}if(data.automaticChoice&&!requestInFlight.current)automaticRequested.current="";setView(old=>old&&(old.revision>data.revision||old.revision===data.revision&&!data.automaticChoice)?old:data);},status=>{if(!["live","polling"].includes(status))needsResync.current=true;setConnection(status);},setError,setUpdateVersion);
  },[seat,resetSelection]);
  useEffect(()=>{
    if(!seat||!viewerId||recoveredSeat===`${seat.id}:${viewerId}`)return;
    let pending:PendingRoomAction|null=null;try{pending=loadRoomAction(seat,viewerId);}catch(e){startTransition(()=>setSubmissionError(e instanceof Error?e.message:"행동 복구 기록을 읽지 못했습니다."));}
    startTransition(()=>{setPendingAction(pending);setRecoveredSeat(`${seat.id}:${viewerId}`);});
  },[seat,viewerId,recoveredSeat]);
  async function connect(joining:boolean,resume?:PendingConnection){
    if(requestInFlight.current)return;requestInFlight.current=true;setBusy(true);setError("");
    setSubmissionError("");
    let attempted:PendingConnection|undefined;
    try{
      if(joining&&!resume&&!/^[a-f0-9]{24}$/.test(code.trim()))throw Error("방 코드를 확인하세요.");
      if(joining&&!resume){const pending=localStorage.getItem(`burgundy-online-pending:${code.trim()}`);if(pending)resume=JSON.parse(pending) as PendingConnection;
        else {const raw=localStorage.getItem(`burgundy-online-room:${code.trim()}`);if(raw){const saved=JSON.parse(raw) as Seat;if(validSeat(saved)){rememberSeat(saved);setView(null);setSeat(saved);return;}}}}
      const pending=resume??(pendingConnection?.joining===joining&&(!joining||pendingConnection.id===code.trim())?pendingConnection:null)??{joining,id:joining?code.trim():randomHex(12),token:randomHex(32),payload:{name:name.trim()||`영주 ${joining?2:1}`,...(color?{color}:{}),...(!joining?{lobby:true,starterMethod,...(starterMethod==="manual"?{manualStarter}:{}),chooseStartingCastles:true,shieldRules,geese,whiteCastles,inns,tradeRoutes,vineyards,excludedGrapes:vineyards?excludedGrapes:[],boardRange:randomBoards?boardRange:null}:{})}};
      if(!validSeat(pending))throw Error("재접속 정보를 확인하세요.");
      attempted=pending;localStorage.setItem("burgundy-online-pending-v1",JSON.stringify(pending));localStorage.setItem(`burgundy-online-pending:${pending.id}`,JSON.stringify(pending));setPendingConnection(null);
      let response:Response|undefined,data:Record<string,unknown>={};
      for(let attempt=0;attempt<2;attempt++){
        try{
          response=await roomFetch(joining?`/api/rooms/${pending.id}/join`:'/api/rooms',{method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(15_000),body:JSON.stringify({...pending.payload,roomId:pending.id,seatToken:pending.token})});data=await response.json();
          if(response.status<500||attempt===1)break;
        }catch(error){if(attempt===1||!navigator.onLine)throw error;}
        setError('서버 응답을 기다리고 있습니다. 새 방을 만들지 않고 같은 요청으로 한 번 더 확인합니다.');await new Promise(resolve=>setTimeout(resolve,1200));
      }
      if(!response)throw Error('서버에 연결하지 못했습니다. 같은 요청으로 다시 시도하세요.');
      if(!response.ok){
        if(data.code==="ROOM_STORAGE_FULL"||response.status===409||response.status===400){
          for(const key of ["burgundy-online-pending-v1",`burgundy-online-pending:${pending.id}`]){const saved=localStorage.getItem(key);if(saved&&JSON.parse(saved).token===pending.token)localStorage.removeItem(key);}
          attempted=undefined;
        }
        throw Error(typeof data.error==="string"?data.error:"방 연결에 실패했습니다.");
      }
      if(!validSeat(data))throw Error("좌석 응답 검증 실패");rememberSeat(data);localStorage.removeItem("burgundy-online-pending-v1");localStorage.removeItem(`burgundy-online-pending:${data.id}`);setPendingConnection(null);setView(null);setSeat(data);
    }catch(e){setPendingConnection(attempted??null);setError(connectionError(e));}finally{requestInFlight.current=false;setBusy(false);}
  }
  function control(command:"ready"|"start"|"profile",profile?:{name:string;color:PlayerColor}){
    if(view)void act({type:"room-control",playerId:view.seat,command,...profile,...(command==="ready"?{ready:!view.lobby?.ready[view.seat==="seat-1"?0:1]}:{})});
  }
  async function copyInvite(){const url=new URL("/online",location.origin);url.searchParams.set("room",seat!.id);try{await navigator.clipboard.writeText(url.href);setCopied(true);}catch{setError("초대 링크 입력칸의 주소를 선택해 복사하세요.");}}
  function chooseBoard(choice:{boardId?:string;range?:BoardRange}){
    if(view)void act({type:"choose-board",playerId:view.seat,...choice});
  }
  const act=useCallback(async(action:unknown,resume?:PendingRoomAction)=>{
    if(!seat||!view||requestInFlight.current||!!updateVersion||!["live","polling"].includes(connection)||(!resume&&busy))return;
    requestInFlight.current=true;setBusy(true);setSubmissionError("");let attempted=resume;
    try{
      attempted=resume??queueRoomAction(seat,view.revision,action);setPendingAction(attempted);
      const data=await postRoomAction(seat,attempted);clearRoomAction(seat,attempted.requestId);setPendingAction(null);recoveryAttempts.current=0;
      setView(old=>old&&old.revision>data.revision?old:data);resetSelection();
    }catch(e){
      if(attempted&&e instanceof RoomActionError&&!e.retryable){try{clearRoomAction(seat,attempted.requestId);setPendingAction(null);recoveryAttempts.current=0;}catch{}}
      setSubmissionError(e instanceof Error?e.message:"행동 저장 여부를 확인하지 못했습니다. 서버 재연결 후 같은 요청으로 확인합니다.");
      if(attempted){setConnection("retrying");window.dispatchEvent(new Event("burgundy-room-retry"));}
    }finally{requestInFlight.current=false;setBusy(false);}
  },[seat,view,busy,updateVersion,connection,resetSelection]);
  const resumeAction=useEffectEvent((pending:PendingRoomAction)=>void act(pending.action,pending));
  useEffect(()=>{
    if(!pendingAction||requestBusy||updateVersion||!["live","polling"].includes(connection))return;
    const timer=setTimeout(()=>{recoveryAttempts.current++;resumeAction(pendingAction);},Math.min(15_000,1000*2**Math.min(recoveryAttempts.current,4)));
    return()=>clearTimeout(timer);
  },[pendingAction,requestBusy,updateVersion,connection]);
  useEffect(()=>{
    const action=view?.automaticChoice,key=seat&&view?`${seat.id}:${view.revision}`:"";
    if(!action||busy||diceRoll.roll||automaticRequested.current===key)return;
    const timer=setTimeout(()=>{if(requestInFlight.current)return;automaticRequested.current=key;void act(action);},0);return()=>clearTimeout(timer);
  },[view,seat,busy,act,diceRoll.roll]);
  function vineDiscard(action:GameAction):boolean {
    if(action.type==='use-die'&&action.intent.kind==='vineyard')return !!action.intent.discardIds?.length;
    if(action.type==='extension'&&action.extensionId==='vineyards')return !!(action.payload as {discardIds?:string[]})?.discardIds?.length;
    if(action.type==='resolve-choice'){try{const data=JSON.parse(action.optionId);return !!data.discardIds?.length||!!data.discardTileId;}catch{return false;}}
    return false;
  }
  function requestAction(action:GameAction){if(controlsBlocked||diceRoll.active())return;const roll=rollForAction(action);if(roll){diceRoll.start(roll,()=>act(action));return;}const target=view?.actions.find(item=>item.action===action)?.target;const draft=target&&view&&startVineDiscard(action,target,view.revision);if(draft){updateBoardChoice(draft);return;}const discard=action.type==="use-die"&&action.intent.kind==="take-tile"&&action.intent.discardTileId||(action.type==="buy-black-tile"||action.type==="use-monastery-six")&&action.discardTileId||action.type==="resolve-choice"&&view?.actions.find(a=>a.action===action)?.target.intent?.kind==="take-tile"&&(view.actions.find(a=>a.action===action)?.target.intent as Extract<ActionIntent,{kind:"take-tile"}>).discardTileId;if(discard||vineDiscard(action))setReplacement(action);else void act(action);}
  const pairIds=[...new Set(view?.actions.flatMap(a=>a.target.shield?.dieId?[a.target.shield.dieId]:[])??[])];
  const freeShield=view?.actions.some(a=>a.target.shield&&!a.target.shield.dieId),pairId=pairIds.includes(pairDie)?pairDie:freeShield?"":pairIds[0];
  function selectShieldDie(id:string){resetSelection();setPairDie(id);}
  const allShieldTargets=(controlsBlocked?[]:view?.actions)?.filter(a=>(a.action.type==="extension"&&a.action.command==="acquire"&&(a.action.payload as {slotId:string}).slotId===selectedOnlineShield||!selectedDie&&a.target.shield?.slotId===selectedOnlineShield&&(a.target.shield.dieId?a.target.shield.dieId===pairId:!pairId)))??[];
  const regularShields=allShieldTargets.filter(a=>a.action.type==="extension"&&a.action.command==="acquire");
  const pair=regularShields.some(a=>extensionPair(a.action)===shieldDicePair)?shieldDicePair:regularShields[0]?extensionPair(regularShields[0].action):"";
  const shieldTargets=allShieldTargets.filter(a=>a.action.type!=="extension"||extensionPair(a.action)===pair);
  const menuAction=(a:RoomView["actions"][number])=>a.action.type!=="advance-phase"&&!isCustomBoardAction(a)&&!choice.vine&&!a.target.phaseTile&&!a.target.intent&&!a.target.goods&&!a.target.shield&&!a.target.blackTile&&a.action.type!=="place-starting-castle"&&a.action.type!=="end-turn"&&a.action.type!=="buy-black-tile"&&a.action.type!=="use-monastery-six"&&!(a.action.type==="extension"&&(a.action.extensionId==="vineyards"||["acquire","acquire-preview","change-die","use-extra-die"].includes(a.action.command)));
  const effectActions=view?.actions.filter(menuAction)??[];
  const intentAction=(match:(i:ActionIntent)=>boolean)=>{
    if(controlsBlocked||monasteryMode||!view)return;
    const dieId=selectedDie??(!view.castleAction?view.dice.players[view.seat].find(d=>!d.used)?.id:undefined);
    return view.actions.filter(a=>a.target.intent&&match(a.target.intent)&&((selectedDie&&view.castleAction)||a.action.type==='use-die'?a.action.type==='use-die'&&a.action.dieId===dieId:a.action.type==='resolve-choice')).sort((a,b)=>(a.action.type==='use-die'?a.action.adjustment.workersSpent:0)-(b.action.type==='use-die'?b.action.adjustment.workersSpent:0))[0];
  };
  const marketAction=(id:string)=>!controlsBlocked?view?.actions.find(a=>((a.action.type==='use-monastery-six'&&monasteryMode)||(a.action.type==='buy-black-tile'&&!monasteryMode&&(!view.actions.some(a=>a.action.type==='resolve-choice')||purchaseMode)))&&a.action.tileId===id):undefined;
  const pickTileImmediate=(tileId:string)=>{if(!view||controlsBlocked||diceRoll.active())return;const owner=view.players.find(p=>p.id===view.seat),index=owner?.storage.findIndex((_,i)=>keyOccupant(owner,i)===tileId)??-1;if(index>=0){if(pendingSupply){const a=view.actions.find(a=>{if(monasteryMode&&a.action.type!=="use-monastery-six"||purchaseMode&&a.action.type!=="buy-black-tile"||!monasteryMode&&a.action.type==="use-monastery-six")return false;const i=a.target.intent;if(!purchaseMode&&a.target.blackTile?.tileId===pendingSupply&&a.target.blackTile.storageSlot===index)return true;return i?.kind==="take-tile"&&i.tileId===pendingSupply&&i.storageSlot===index||(a.action.type==="buy-black-tile"||a.action.type==="use-monastery-six")&&a.action.tileId===pendingSupply&&a.action.storageSlot===index;});if(a)requestAction(a.action);return;}setStorageTile(tileId===storageTile?null:tileId);return;}const item=monasteryMode?marketAction(tileId):(!purchaseMode?view.actions.find(a=>a.target.blackTile?.tileId===tileId):undefined)??intentAction(i=>i.kind==='take-tile'&&i.tileId===tileId)??(!view.actions.some(a=>a.action.type==='resolve-choice')||purchaseMode?view.actions.find(a=>a.action.type==='buy-black-tile'&&a.action.tileId===tileId):undefined);if(item){const i=item.target.intent;if(item.target.blackTile?.discardTileId){setPendingSupply(tileId);return;}if(i?.kind==="take-tile"&&i.discardTileId||(item.action.type==="buy-black-tile"||item.action.type==="use-monastery-six")&&item.action.discardTileId){setPendingSupply(tileId);return;}requestAction(item.action);}};

  const noView=useRef({});
  const quickPurchase=useSupplyPurchase(view??noView.current,action=>{
    const item=view?.actions.find(a=>a.action===action);if(!item||busy)return;
    const intent=item.target.intent,id=action.type==='use-monastery-six'||action.type==='buy-black-tile'?action.tileId:intent?.kind==='take-tile'?intent.tileId:'';
    if(item.target.blackTile?.discardTileId||intent?.kind==='take-tile'&&intent.discardTileId||(action.type==='buy-black-tile'||action.type==='use-monastery-six')&&action.discardTileId){setMonasteryMode(action.type==='use-monastery-six');setPurchaseMode(action.type==='buy-black-tile');if(action.type==='use-die')setSelectedDie(action.dieId);setPendingSupply(id);}else requestAction(action);
  },()=>setError('현재 차례, 구매 기회, 자원과 저장고 조건을 확인하세요.'));
  const hasDraft=!!(replacement||choice.selected||choice.vine||selectedDie||pendingSupply||purchaseMode||monasteryMode||storageTile||selectedVineTileId||selectedOnlineShield||goodsSelecting||custom||customPick?.revision===view?.revision&&!!customPick||quickPurchase.selected);
  function stepBack(){
    if(!view||busy||diceRoll.active())return;
    if(hasDraft){quickPurchase.cancel();resetSelection();updateBoardChoice(null);return;}
    return act({type:"undo-action",playerId:view.seat});
  }
  const pickTile=(id:string)=>{
    if(!view||controlsBlocked)return;
    if(custom?.mode==="reserve"){const action=reserveFor(id);if(action)requestAction(action);return;}
    if(choice.shieldGuidance){
      if(choice.phaseTiles.some(t=>t.tileId===id))updateBoardChoice({kind:"phase-tile",revision:view.revision,tileId:id});
      return;
    }
    const owner=view.players.find(p=>p.id===view.seat)!;
    if(pendingSupply||owner.storage.includes(id)||purchaseMode||monasteryMode){pickTileImmediate(id);return;}
    const normal=tileAction(id),worker=view.actions.find(a=>a.action.type==='use-monastery-six'&&a.action.tileId===id)?.action;
    if(normal&&normal.type!=='buy-black-tile'&&normal.type!=='use-monastery-six'&&!worker){pickTileImmediate(id);return;}
    quickPurchase.tap(id,[...(normal&&normal!==worker?[normal]:[]),...(worker?[worker]:[])]);
  };
  const tileAction=(id:string)=>controlsBlocked?null:custom?.mode==="reserve"?reserveFor(id):choice.shieldGuidance?choice.phaseTiles.find(t=>t.tileId===id)?.action??null:monasteryMode?marketAction(id)?.action??null:(!busy&&!purchaseMode?view?.actions.find(a=>a.target.blackTile?.tileId===id)?.action:undefined)??intentAction(i=>i.kind==="take-tile"&&i.tileId===id)?.action??marketAction(id)?.action??(!busy?view?.actions.find(a=>a.action.type==="use-monastery-six"&&a.action.tileId===id)?.action:undefined)??null;
  const shieldAction=(id:string)=>!controlsBlocked?view?.actions.find(a=>a.action.type==="extension"&&a.action.command==="acquire"&&(a.action.payload as {slotId:string}).slotId===id||!selectedDie&&a.target.shield?.slotId===id&&(a.target.shield.dieId?a.target.shield.dieId===pairId:!pairId))?.action??null:null;
  const touchBrowse=!custom&&(view?.status!=="setup"||!!view?.lobby&&!view.lobby.started)&&!selectedDie&&!selectedVineTileId&&!storageTile&&!selectedOnlineShield&&!pendingSupply&&!goodsSelecting&&!replacement&&!purchaseMode&&!monasteryMode&&!controlsBlocked&&!view?.actions.some(a=>a.action.type==="resolve-choice")&&!view?.castleAction;
  const canMonasteryPurchase=!controlsBlocked&&view?.actions.some(a=>a.action.type==="use-monastery-six");
  const canPurchase=!controlsBlocked&&view?.actions.some(a=>a.action.type==="buy-black-tile"||a.action.type==="extension"&&a.action.extensionId==="vineyards"&&(a.action.payload as {source?:string}).source==="store");
  return <main data-guidance-pinned={pinnedGuidance} style={{"--guidance-opacity":guidanceOpacity.value/100} as CSSProperties} data-tile-help-touch-browse={touchBrowse} data-game-revision={view?.revision} className="app-shell table-view online-screen"><GameMotion frame={onlineMotionFrame(view,connection==="live"||connection==="polling")}/>{quickPurchase.dialog}<header className="topbar"><h1>Burgundy · 2인 온라인 방</h1><Link href="/">로컬 게임으로</Link><GameSettings opacity={guidanceOpacity} pinned={pinnedGuidance} onPinned={setPinnedGuidance} vineyards={!!view?.vineyards} turnSound={turnSound}/></header>
    <p className="live-scope">온라인 2인 · 초대 링크로 같은 방에 참가하세요. 서버가 행동과 자리를 보호하고, 연결이 끊기면 최신 상태를 다시 받아옵니다.</p>
    {detailShield!==null&&<ShieldDetails status={shieldStatus(detailShield)} number={detailShield} onClose={()=>setDetailShield(null)}/>}
    {replacement&&<section role="alertdialog" aria-label={vineDiscard(replacement)?"온라인 포도 폐기 확인":"온라인 타일 교체 확인"} className="direct-confirm"><p>{vineDiscard(replacement)?"선택한 보관 타일이 영구 폐기됩니다. 획득을 확정하시겠습니까?":"기존 보관 타일이 영구 제거됩니다. 교체하시겠습니까?"}</p><button disabled={!!busy} onClick={()=>void act(replacement)}>온라인 교체 확정</button><button disabled={!!busy} onClick={()=>choice.vine?updateBoardChoice({...choice.vine,discardIds:[]}):setReplacement(null)}>취소</button></section>}
    {updateVersion&&<section role="alert" className="release-update"><strong>새 게임 버전 {updateVersion.slice(0,12)}이 준비되었습니다.</strong><p>진행은 서버에 저장되어 있습니다. 새로고침 후 같은 자리로 돌아옵니다.</p><button onClick={()=>location.reload()}>업데이트 새로고침</button></section>}{!seat&&requestBusy&&<p role="status" aria-label="방 연결 진행">서버 연결 중 · 지연되면 같은 방 코드와 자리로 확인합니다.</p>}{!seat&&pendingConnection&&<button disabled={requestBusy} onClick={()=>void connect(pendingConnection.joining,pendingConnection)}>중단된 방 연결 다시 시도</button>}
    {!seat ? <section className="panel online-entry"><h2>방 만들기 / 참가</h2>{previousSeat&&<button className="primary-button" onClick={()=>{try{rememberSeat(previousSeat);setError("");setSubmissionError("");setView(null);setSeat(previousSeat);resetSelection();}catch{setError("저장된 자리 정보를 복원할 수 없습니다. 브라우저 저장 공간을 확인하고 다시 시도하세요.");}}}>기존 게임으로 돌아가기</button>}<label><input type="checkbox" aria-label="온라인 포도밭 확장" checked={vineyards} onChange={e=>setVineyards(e.target.checked)}/>포도밭 · 프로젝트 복원판 v0.1</label><details className="developer-settings"><summary>개발자 설정</summary>{vineyards&&<fieldset><legend>포도 품종 축소 (선택 · 최대2종)</legend>{GRAPES.map(g=><label key={g}><input type="checkbox" aria-label={`온라인 제외 포도 ${g}`} checked={excludedGrapes.includes(g)} disabled={!excludedGrapes.includes(g)&&excludedGrapes.length>=2} onChange={e=>setExcludedGrapes(old=>e.target.checked?[...old,g]:old.filter(x=>x!==g))}/>{FRUIT_NAMES[g]}</label>)}</fieldset>}</details><label><input type="checkbox" aria-label="온라인 무역로 확장" checked={tradeRoutes} onChange={e=>setTradeRoutes(e.target.checked)}/>커스텀 무역로</label><label><input type="checkbox" aria-label="온라인 여관 확장" checked={inns} onChange={e=>setInns(e.target.checked)}/>여관 확장</label><label><input type="checkbox" checked={randomBoards} onChange={e=>setRandomBoards(e.target.checked)}/>랜덤 후보2개 중 영지 선택</label>{randomBoards&&<label>초기 영지 범위<select aria-label="온라인 초기 영지 범위" value={boardRange} onChange={e=>setBoardRange(e.target.value as BoardRange)}><RangeOptions/></select></label>}<label>내 이름 <input aria-label="온라인 이름" placeholder={code?"영주 2":"영주 1"} value={name} maxLength={30} onChange={e=>setName(e.target.value)}/></label><label>내 색상 <select aria-label="온라인 색상" value={color} onChange={e=>setColor(e.target.value as PlayerColor|"")}><option value="">자동 · 빈 색상</option>{PLAYER_COLORS.map(c=><option key={c} value={c}>{PLAYER_PALETTE[c].name}</option>)}</select></label><label><input type="checkbox" aria-label="온라인 흰 성 확장" checked={whiteCastles} onChange={e=>setWhiteCastles(e.target.checked)}/>흰 성 · 수도원29</label><label><input type="checkbox" aria-label="온라인 방패 확장" checked={shieldRules} onChange={e=>setShieldRules(e.target.checked)}/>방패 확장 · 24종</label><label><input type="checkbox" aria-label="온라인 하프물범 확장" checked={geese} onChange={e=>setGeese(e.target.checked)}/>하프물범 (거위) 확장</label><StarterMethodSetting method={starterMethod} onChange={setStarterMethod}/>{starterMethod==="manual"&&<label>시작 플레이어 <select aria-label="시작 플레이어" value={manualStarter} onChange={e=>setManualStarter(Number(e.target.value))}><option value={0}>방장</option><option value={1}>참가자</option></select></label>}<button disabled={busy} className="primary-button" onClick={()=>void connect(false)}>2인 방 만들기</button><label>방 코드 <input aria-label="방 코드" value={code} maxLength={24} onChange={e=>setCode(e.target.value)}/></label><button disabled={busy} className="outline-button" onClick={()=>void connect(true)}>방 참가</button></section> : <>
    <section className="panel online-entry"><label>공유할 방 코드 <input aria-label="공유할 방 코드" readOnly value={seat.id}/></label><label>초대 링크 <input aria-label="초대 링크" readOnly value={new URL(`/online?room=${seat.id}`,location.origin).href} onFocus={e=>e.target.select()}/></label><button onClick={()=>void copyInvite()}>초대 링크 복사</button>{copied&&<span role="status">초대 링크를 복사했습니다.</span>}<p>초대 링크에는 자리 인증 정보가 없습니다. 같은 브라우저로 다시 열면 내 자리로 복귀합니다.</p><button className="outline-button" onClick={()=>{setPreviousSeat(seat);setSeat(null);setView(null);resetSelection();}}>다른 방 선택</button><small>현재 화면의 방 선택만 해제합니다. 자리 인증 정보는 보존됩니다. 기존 게임으로 돌아가기 버튼으로 복귀할 수 있습니다.</small></section>
    {seat&&<p className={`connection-status ${connection}`} role="status" aria-label="온라인 연결 상태">{({connecting:"서버 재연결 중",live:"실시간 연결",polling:"연결됨 · 상태 동기화",offline:"인터넷 연결 끊김 · 자동 재연결 대기",retrying:"서버 재연결 중 · 진행은 서버에 보존됨",expired:"좌석 인증 확인 필요",incompatible:"저장 형식 또는 게임 버전 확인 필요"})[connection]} · 버전 {GAME_VERSION.slice(0,12)}{pendingAction&&" · 행동 저장 확인 중"}{!["live","polling"].includes(connection)&&<button disabled={requestBusy} onClick={()=>window.dispatchEvent(new Event("burgundy-room-retry"))}>연결 다시 시도</button>}</p>}
    {view ? <>{canPrepareStart&&starterRolls&&!view.lobby?.started&&starterDialogClosed!==view.id&&<StarterDialog players={view.players.map(p=>({name:p.name,color:playerColorKey(p)}))} rolls={starterRolls} seat={view.players.findIndex(p=>p.id===view.seat)} disabled={busy} error={submissionError||error} onRoll={()=>void act({type:"room-control",command:"roll-starter",playerId:view.seat,round:starterRolls.round})} onStart={view.seat==="seat-1"?()=>control("start"):undefined} onClose={()=>setStarterDialogClosed(view.id)}/>}{view.lobby&&!view.lobby.started&&<section className="panel online-lobby" aria-label="게임 시작 준비"><h2>게임 준비 · {(view.joined?2:1)}/2명</h2>{view.players.map((p,i)=><p key={p.id} style={{color:playerPaint(p).ink}} data-player-color={playerColorKey(p)}>{p.name} · {PLAYER_PALETTE[playerColorKey(p)].name} · {view.lobby!.ready[i]?"준비 완료":"준비 대기"}</p>)}<LobbyProfile key={`${view.seat}:${view.players.find(p=>p.id===view.seat)!.name}:${view.players.find(p=>p.id===view.seat)!.color}`} player={view.players.find(p=>p.id===view.seat)!} players={view.joined?view.players:view.players.filter(p=>p.id===view.seat)} busy={!!busy} onSave={profile=>void control("profile",profile)}/><button disabled={busy} aria-pressed={view.lobby.ready[view.seat==="seat-1"?0:1]} onClick={()=>void control("ready")}>{view.lobby.ready[view.seat==="seat-1"?0:1]?"준비 취소":"준비 완료"}</button>{view.seat==="seat-1"&&<button disabled={busy||!canPrepareStart||starterRolls?.winner===null} onClick={()=>void control("start")}>게임 시작</button>}{canPrepareStart&&starterRolls&&starterDialogClosed===view.id&&<button onClick={()=>setStarterDialogClosed(null)}>시작 플레이어 결정 열기</button>}<small>{starterRolls?"두 플레이어가 준비하면 각자 주사위를 굴립니다.":"두 플레이어의 준비와 영지 선택 후 방장이 시작합니다."}</small></section>}<section className="live-scope" aria-label="온라인 상태"><strong style={view.activePlayerId?{color:playerPaint(view.players.find(p=>p.id===view.activePlayerId)!).ink}:undefined}>{view.phase}{view.round} · {view.status==="finished"?"게임 종료":view.boardDraft&&!view.boardDraft.seats.every(s=>s.selected)?"영지 선택 대기":!view.joined?"참가 대기":view.lobby&&!view.lobby.started?"게임 시작 대기":view.activePlayerId?`${view.players.find(p=>p.id===view.activePlayerId)?.name}의 차례`:view.stage==="phase-end"?"단계 정산":"라운드 준비"}</strong><span> · 내 좌석 {view.players.find(p=>p.id===view.seat)?.name} · 상태 {view.revision}</span>{view.winnerIds.length>0&&<p>승자: {view.winnerIds.map(id=>view.players.find(p=>p.id===id)?.name).join(", ")}</p>}</section>
      {view.boardDraft&&!view.boardDraft.seats.every(s=>s.selected)&&<section className="panel" aria-label="온라인 영지 선택">{view.boardDraft.seats.map(s=><div key={s.playerId}><h3>{view.players.find(p=>p.id===s.playerId)?.name} · {s.selected?"선택 완료":"선택 대기"}</h3><BoardChoices seat={s} disabled={busy||s.playerId!==view.seat} onSelect={boardId=>void chooseBoard({boardId})} onRange={range=>void chooseBoard({range})}/></div>)}</section>}
      <section className="panel online-controls" aria-label="온라인 합법 행동"><CurrentScores players={view.players} current={view.seat} online ledger={view.regionRefunds} shieldForecast={view.shieldForecast}/><h2>내 합법 행동 <small>{view.phase}{view.round} · {view.players.find(p=>p.id===view.activePlayerId)?.name??"준비/정산"}</small></h2><p className="action-guidance" role="status" aria-label="현재 행동 안내">{diceRoll.roll?diceRollingText:!view.joined?"다른 플레이어의 참가를 기다리고 있습니다.":view.lobby&&!view.lobby.started?"게임 시작 준비를 마쳐 주세요.":view.actions.some(a=>a.action.type==="roll-round")?"라운드 주사위를 굴려 상품을 공급하세요.":view.status==="setup"?(view.actions.some(a=>a.action.type==="place-starting-castle")?(view.startingPreview?"시작 성 위치를 바꾸거나 턴 종료로 확정하세요.":"시작 성 타일을 배치할 위치를 선택하세요."):"상대방의 시작 성 선택을 기다리고 있습니다."):view.activePlayerId&&view.activePlayerId!==view.seat?"상대방의 차례를 기다리고 있습니다.":choice.vine?vineyardDiscardGuidance:pendingSupply?"교체할 저장고 타일을 선택하세요.":choice.shieldGuidance??(monasteryMode?"수도원 6 · 일꾼 2개로 구매할 번호 공급처 타일을 선택하세요.":purchaseMode?"은화 2개로 구매할 타일을 선택하세요. 남은 보상은 유지됩니다.":selectedOnlineShield?<>{selectedShieldNumber&&selectedShieldNumber>=19?<ShieldThumbnail number={selectedShieldNumber}/>:null}방패를 장착할 성을 선택하세요.</>:goodsSelecting?"가져올 상품 종류를 선택하세요.":storageTile?"타일을 배치할 영지를 선택하세요.":selectedDie?"주사위 행동의 대상을 선택하세요.":view.guidance)}</p>{(choice.selected||choice.vine)&&<button className="outline-button" disabled={!!busy} onClick={()=>updateBoardChoice(null)}>{choice.vine?"포도 타일 선택 취소":"다른 타일 선택"}</button>}
      <div className="turn-action-row" data-ship-goods={!!goodsGuide||undefined}><div className="online-direct-resources" aria-busy={!!diceRoll.roll}>{shownDice(view.dice.players[view.seat],diceRoll.roll).map((d,i)=><button key={d.id} data-motion-piece={`die:${view.seat}:${i}`} data-motion-owner={view.seat} className={`online-die${d.used?" used":""}`} style={identityStyle(view.players.find(p=>p.id===view.seat)!)} data-player-color={playerColorKey(view.players.find(p=>p.id===view.seat)!)} title={`눈 ${d.value} · ${d.used?"사용 완료":"사용 가능"}`} disabled={controlsBlocked||view.stage!=="player-turn"||d.used||view.activePlayerId!==view.seat||view.actions.some(a=>a.action.type==="resolve-choice")&&!view.castleAction} aria-label={`온라인 주사위 ${i+1}`} aria-pressed={selectedDie===d.id} onClick={()=>{setPurchaseMode(false);setMonasteryMode(false);setSelectedDie(selectedDie===d.id?undefined:d.id);}}><DieFace value={d.value} index={i} rolling={!!diceRoll.roll&&(diceRoll.roll.kind==="round"||i===2)} confirmed={diceRoll.roll?.kind==="extra"?view.dice.players[view.seat].length===3:view.dice.rolledForRound}/></button>)}<button aria-label="온라인 일꾼 획득" disabled={controlsBlocked||!intentAction(i=>i.kind==="take-workers")} onClick={()=>{const a=intentAction(i=>i.kind==="take-workers");if(a)requestAction(a.action);}}><span data-motion-piece={`resource:${view.seat}:worker`} data-motion-owner={view.seat}><ResourceIcon type="worker"/></span>일꾼 획득</button><label className="tile-help-touch-purchase"><input type="checkbox" checked={purchaseMode} disabled={controlsBlocked||!purchaseMode&&!canPurchase} onChange={e=>{setPurchaseMode(e.target.checked);setMonasteryMode(false);setSelectedDie(undefined);}}/>보드에서 은화 구매 선택</label>{(monasteryMode||view.purchase?.monasterySix||canMonasteryPurchase)&&<label className="tile-help-touch-purchase"><input type="checkbox" aria-label="온라인 수도원6 일꾼 구매" checked={monasteryMode} disabled={busy||!canMonasteryPurchase} onChange={e=>{setMonasteryMode(e.target.checked);setPurchaseMode(false);setSelectedDie(undefined);}}/>수도원6 · 일꾼2 타일 구매</label>}{view.purchase?.used&&<small role="status">이번 턴의 타일 구매 기회를 이미 사용했습니다.</small>}{view.purchase?.monasterySix&&!view.purchase.used&&!canMonasteryPurchase&&<small>일꾼 2개, 번호 공급처의 남은 타일과 저장고 조건을 확인하세요.</small>}</div>
      {goodsGuide&&<ShipGoodsGuide guide={goodsGuide}/>}
      <div className="turn-effect-tools" aria-label="사용 가능한 효과">{!controlsBlocked&&<CustomBoardActions pick={customPick} onPick={setCustomPick} options={customOptions} players={view.players} tiles={view.tiles} actor={view.players.find(p=>p.id===view.seat)!} revision={view.revision} onAction={requestAction} reserveMode={custom?.mode==="reserve"} onReserve={open=>setCustomDraft(open?{revision:view.revision,mode:"reserve",cellId:""}:null)} recolorMode={custom?.mode==="recolor"} onRecolor={open=>setCustomDraft(open?{revision:view.revision,mode:"recolor",cellId:""}:null)} cellId={custom?.cellId??""} onCell={cellId=>setCustomDraft(cellId?{revision:view.revision,mode:"recolor",cellId}:null)} tileName={id=>getTileHelp(tileHelpId(view.tiles[id]))?.name??view.tiles[id].type}/>}<ShieldDicePair actions={regularShields.map(a=>a.action)} dice={view.dice.players[view.seat]} selected={shieldDicePair} onSelect={setShieldDicePair}/><ShieldDieChange status={shieldStatus(16,view.seat)} dice={view.dice.players[view.seat]} player={view.players.find(p=>p.id===view.seat)!} actions={view.actions.map(a=>a.action)} disabled={!!controlsBlocked} onAction={requestAction}/><ShieldExtraDie status={shieldStatus(22,view.seat)} actions={view.actions.map(a=>a.action)} disabled={!!controlsBlocked||!!choice.selected||!!choice.vine} onAction={requestAction}/>{freeShield&&<button disabled={!!busy} aria-pressed={!pairId} onClick={()=>selectShieldDie("")}>방패11 · 보상만 사용</button>}{!busy&&pairIds.length>0&&<ShieldPairDice dice={view.dice.players[view.seat]} player={view.players.find(p=>p.id===view.seat)!} ids={pairIds} selected={pairId} onSelect={selectShieldDie}/>}<div className="turn-effect-choices" aria-label="필수 효과 및 준비 행동">{isShieldUpkeep(effectActions.flatMap(a=>a.action.type==="resolve-choice"?[{id:a.action.optionId,label:a.label,payload:null}]:[]))&&effectActions.every(a=>a.action.type==="resolve-choice")?<ShieldUpkeep key={view.revision} options={effectActions.map(a=>({id:(a.action as Extract<GameAction,{type:"resolve-choice"}>).optionId,label:a.label,payload:null}))} disabled={!!busy} onChoose={id=>{const a=effectActions.find(a=>a.action.type==="resolve-choice"&&a.action.optionId===id);if(a)requestAction(a.action);}}/>:effectActions.map((a,i)=><button key={i} disabled={controlsBlocked} onClick={()=>requestAction(a.action)}>{a.action.type==="roll-round"?"주사위 굴리기":<RewardChoiceLabel depots={view.depots} id={a.action.type==="resolve-choice"?a.action.optionId:""} label={a.label}/>}</button>)}</div></div>
      <TurnControls state={view} undoReason={controlsBlocked||hasDraft?"현재 선택을 취소하거나 완료하세요.":view.undo?.turnReason??"되돌리기 기록을 확인 중입니다."} stepReason={busy||diceRoll.roll?"행동 처리가 끝날 때까지 기다려 주세요.":hasDraft?"":view.undo?.actionReason??"되돌리기 기록을 확인 중입니다."} endReason={controlsBlocked||hasDraft||!view.actions.some(a=>a.action.type==="end-turn")?"내 차례의 필수 행동과 선택을 먼저 완료하세요.":""} onUndo={()=>act({type:"undo-turn",playerId:view.seat})} onStep={stepBack} onEnd={()=>{const a=view.actions.find(a=>a.action.type==="end-turn");if(a)return act(a.action);}}/></div></section>
      {view.finalScores&&<FinalScores scores={view.finalScores} players={view.players} winners={view.winnerIds}/>}<section className="online-common-table" aria-label="온라인 공용 게임판">
       <BoardSupplyLayout online zoom={commonZoom} onZoom={setCommonZoom} supply={view.vineyards&&<VineyardSupply costFor={a=>view.actions.find(x=>x.action===a)?.cost??0} purchaseAllowed={!view.actions.some(a=>a.action.type==='resolve-choice')||purchaseMode} v={view.vineyards} intentFor={a=>view.actions.find(x=>x.action===a)?.target.intent} actions={!controlsBlocked?view.actions.filter(a=>!selectedDie||!view.castleAction||a.action.type!=="resolve-choice").map(a=>a.action):[]} dieId={selectedDie} onAction={requestAction}/>}>{(displayZoom,onDisplayZoom,tools,nativeDisplay)=><CommonBoard fit={!nativeDisplay} game={{revision:view.revision,tileReservations:view.tileReservations,tiles:view.tiles,players:view.players,dice:view.dice,vineyards:view.vineyards,config:{marketRecipeId:view.commonBoard.marketRecipeId,customRules:view.customRules},turn:{phase:view.phase,round:view.round,activePlayerId:view.activePlayerId,orderTrack:view.commonBoard.orderTrack},market:{numberedDepots:view.depots,blackDepot:view.blackDepot,inns:view.inns,bonusTiles:view.commonBoard.bonusTiles,phaseGoods:Object.fromEntries(Object.entries(view.commonBoard.phaseGoodsCounts).map(([phase,length])=>[phase,{length}])) as Record<typeof view.phase,{length:number}>,revealedGoods:view.commonBoard.revealedGoods,roundGoods:Array.from({length:view.commonBoard.roundGoodsCount},()=>null)}}} shields={view.shields} costFor={a=>view.actions.find(x=>x.action===a)?.cost??0} quickPurchase selectedTileId={choice.selected??quickPurchase.selected??pendingSupply} onSelect={pickTile} titleFor={id=>getTileHelp(tileHelpId(view.tiles[id]))?.name??view.tiles[id].type} zoom={displayZoom} onZoom={onDisplayZoom} tools={tools} showCosts={!!selectedDie||monasteryMode||pairIds.length>0||!!freeShield} actionFor={tileAction} goodsGuide={goodsGuide} goodsDepot={goodsSelecting} goodsOptions={depot=>!controlsBlocked?view.actions.flatMap(a=>a.target.goods?.depot===depot?[{action:a.action,goodsIds:a.target.goods.goodsIds}]:[]):[]} onGoods={requestAction} onGoodsSelecting={setGoodsSelecting} shieldSelection={{slotId:selectedOnlineShield,cost:shieldAction,onSelect:id=>{if(shieldAction(id)){setSelectedOnlineShield(selectedOnlineShield===id?null:id);setStorageTile(null);setSelectedVineTileId(null);setPendingSupply(null);setGoodsSelecting(null);}}}}/>}</BoardSupplyLayout>
      </section><div className="online-estates">{view.players.map(p=><section className={`panel estate-panel online-player${p.id===view.activePlayerId?" active-player":""}`} key={p.id} data-player-id={p.id} style={identityStyle(p)} data-player-color={playerColorKey(p)}><div className="estate-heading"><h2>{p.name} · {p.victoryPoints}점 {p.id===view.activePlayerId&&<small>현재 차례</small>}</h2><span className="board-number">{VERIFIED_BOARD_DEFINITIONS.find(b=>b.id===p.duchy.boardId)?`영지 보드 ${VERIFIED_BOARD_DEFINITIONS.find(b=>b.id===p.duchy.boardId)!.officialNumber}번`:"비공식 연습 보드"}</span><span>일꾼{p.workers} · 은화{p.silver}</span></div><>{view.status==="setup"&&p.storage.includes(`practice-start:${p.seat}`)&&<p className="starting-castle-guidance">{p.id===view.seat?"시작 성 타일을 배치할 위치를 선택하세요.":`${p.name}의 시작 성 선택 대기`}</p>}</><div className="estate-inventory"><GoodsInventory costFor={type=>intentAction(i=>i.kind==="sell-goods"&&i.goodsType===type)?.cost??0} player={p} capacity={playerGoodsCapacity(p.id)} canSell={type=>p.id===view.seat&&!busy&&!!intentAction(i=>i.kind==="sell-goods"&&i.goodsType===type)} onSell={type=>{const a=intentAction(i=>i.kind==="sell-goods"&&i.goodsType===type);if(a)requestAction(a.action);}}/><SoldGoods player={p}/><div className="estate-dice">{view.dice.players[p.id].map((d,i)=><button key={d.id} className={`mini-die${d.used?" used":""}`} data-player-color={playerColorKey(p)} aria-label={`${p.name} 개인 주사위 ${i+1} 눈 ${d.value}`} aria-pressed={p.id===view.seat&&selectedDie===d.id} disabled={controlsBlocked||view.stage!=="player-turn"||p.id!==view.seat||view.activePlayerId!==view.seat||d.used||view.actions.some(a=>a.action.type==="resolve-choice")&&!view.castleAction} onClick={()=>{setPurchaseMode(false);setMonasteryMode(false);setSelectedDie(selectedDie===d.id?undefined:d.id);}}>{["","⚀","⚁","⚂","⚃","⚄","⚅"][d.value]}</button>)}</div><EarnedBonusTiles player={p}/><div className="estate-resources"><button aria-label={`${p.name} 일꾼 자원`} disabled={p.id!==view.seat||busy||!intentAction(i=>i.kind==="take-workers")} onClick={()=>{const a=intentAction(i=>i.kind==="take-workers");if(a)requestAction(a.action);}}><span data-motion-piece={`resource:${p.id}:worker`}><ResourceIcon type="worker"/></span> 일꾼 <b>{p.workers}</b></button><span><span data-motion-piece={`resource:${p.id}:silver`}><ResourceIcon type="silver"/></span> 은화 <b>{p.silver}</b></span></div></div><div className={view.vineyards?"estate-vineyard-row":""}><div className="estate-original-board"><BoardViewport onZoom={delta=>setZoom(z=>Math.max(.5,Math.min(2,+(z+delta).toFixed(2))))}><svg style={view.vineyards?{width:`${zoom*100}%`,height:"auto"}:undefined} width={360*zoom} height={(fortressLinesFor(p.duchy.boardId).length?372:330)*zoom} viewBox={fortressLinesFor(p.duchy.boardId).length?"0 0 620 640":"0 0 620 565"} role="group" aria-label={`온라인 ${p.name} 영지`}><EstateDecoration/>{p.duchy.cells.map(original=>{const preview=view.startingPreview?.playerId===p.id&&view.startingPreview.cellId===original.id;const c=preview?{...original,tileId:p.storage[0]}:original;const {x,y}=estateCenter(c.coord);const mounted=c.tileId&&view.tiles[c.tileId]?.type==="castle"?view.shields?.mounted.find(m=>m.playerId===p.id&&m.cellId===c.id):null;const target=p.id===view.seat?shieldTargets.find(a=>(a.action.type==="extension"&&(a.action.payload as {castleCellId:string}).castleCellId===c.id||a.target.shield?.castleCellId===c.id)):null;const placement=p.id===view.seat&&!controlsBlocked?(choice.placements.find(t=>t.cellId===c.id)??view.actions.find(a=>a.action.type==="place-starting-castle"&&a.action.cellId===c.id)??(storageTile?intentAction(i=>i.kind==="place-tile"&&i.tileId===storageTile&&i.cellId===c.id):null)):null;const recolor=p.id===view.seat&&canRecolor(c.id);const select=()=>{if(recolor)setCustomDraft({revision:view.revision,mode:"recolor",cellId:c.id});else if(target)requestAction(target.action);else if(placement)requestAction(placement.action);else if(mounted)setDetailShield(mounted.shieldNumber); };return <g key={c.id} data-estate-cell={c.id} data-region-complete={p.duchy.completedRegionIds.includes(c.regionId)} data-recolor-selected={p.id===view.seat&&custom?.cellId===c.id||undefined} data-starting-preview={preview||undefined} data-can-start={placement?.action.type==="place-starting-castle"||undefined} data-tile-help-terrain={c.tileId&&view.tiles[c.tileId]?.type==="inn"?c.terrain:undefined} data-tile-help={mounted?`shield:${mounted.shieldNumber}`:c.tileId?tileHelpId(view.tiles[c.tileId]):undefined} data-q={c.coord.q} data-r={c.coord.r} data-can-mount={!!target} role="button" tabIndex={recolor||target||placement||mounted?0:-1} aria-disabled={!recolor&&!target&&!placement&&!mounted} className={recolor||target||placement?"direct-legal":""} aria-label={`온라인 ${p.name} 칸 ${c.id} 눈 ${c.number}${c.tileId?" 배치됨":" 빈칸"}${target?" 방패 장착 가능":placement?" 배치 가능":""}${mounted?` 장착 방패 ${mounted.shieldNumber}`:""}`} onClick={select} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();select();}}}><polygon data-estate-fill="true" points={estatePoints(c.coord)} fill={terrainPaint[c.terrain]} fillOpacity={1} stroke="none"/>{c.tileId?<EstateTile tile={view.tiles[c.tileId]} coord={c.coord}/>:<EmptyEstateCell coord={c.coord} terrain={c.terrain} value={c.number}/>}{mounted&&<MountedShield status={shieldStatus(mounted.shieldNumber,p.id)} number={mounted.shieldNumber} tileId={c.tileId!} x={x} y={y}/>}
{!c.tileId&&placement&&placement.action.type!=="place-starting-castle"&&<PlacementCost x={x} y={y} count={placement.cost??0}/>}</g>;})}<EstateGrid cells={p.duchy.cells} framed={p.duchy.cells.filter(c=>c.tileId&&hasTileFrame(view.tiles[c.tileId])).map(c=>c.id)} legal={p.id===view.seat?p.duchy.cells.filter(c=>canRecolor(c.id)||choice.placements.some(t=>t.cellId===c.id)||shieldTargets.some(a=>(a.target.shield?.castleCellId??(a.action as import("../../game/shields").ShieldAcquireAction).payload?.castleCellId)===c.id)||!!storageTile&&!!intentAction(i=>i.kind==="place-tile"&&i.tileId===storageTile&&i.cellId===c.id)).map(c=>c.id):[]}/><FortressMarkers player={p} entries={view.fortressScores?.[p.id]??[]}/></svg></BoardViewport><PersonalScorePages player={p} vineyards={view.vineyards}/></div>{view.vineyards&&<VineyardBoard costFor={a=>view.actions.find(x=>x.action===a)?.cost??0} revision={view.revision} rotation={vineRotation} onRotation={setVineRotation} selection={p.id===view.seat?selectedVineTileId:null} onSelection={p.id===view.seat?setSelectedVineTileId:undefined} v={view.vineyards} player={p} dieId={selectedDie} intentFor={a=>view.actions.find(x=>x.action===a)?.target.intent} actions={p.id===view.seat&&!controlsBlocked?view.actions.filter(a=>!selectedDie||!view.castleAction||a.action.type!=="resolve-choice").map(a=>a.action):[]} onAction={requestAction}/>}</div><PlayerTileStorage vineRotation={vineRotation} player={p} tiles={view.tiles} disabled={view.status==="setup"||p.id!==view.seat||busy||!!choice.shieldGuidance} selected={selectedVineTileId??storageTile} discardable={p.id===view.seat?choice.discardable:undefined} discards={p.id===view.seat?choice.vine?.discardIds:undefined} onSelect={id=>{if(choice.vine){if(id){const next=choice.discard(id);if(next)updateBoardChoice(next);}return;}if(choice.shieldGuidance)return;if(id&&pendingSupply)pickTile(id);else if(id&&p.vineyardReserve?.some(r=>r.tileId===id))setSelectedVineTileId(selectedVineTileId===id?null:id);else if(id)pickTile(id);}} titleFor={id=>view.tiles[id].type}/>{view.shields?.rules?.monasteryTarget&&view.shields.mounted.some(m=>m.playerId===p.id&&m.shieldNumber===6)&&<small className="online-shared-monastery">방패6 공유 대상: {view.players.find(other=>other.id===view.shields!.rules!.monasteryTarget)?.name}</small>}<TradeRoutePanel playerId={p.id} route={view.tradeRoutes?.routes[p.id]} name={p.name}/></section>)}</div><details className="panel compact-log action-log-panel" open><summary>행동 기록 · {view.logs.length}개</summary><div className="online-logs">{view.logs.map((log,i)=><p key={`${view.revision}-${i}`}><ActionLog record={log} tiles={view.tiles} players={view.players}/></p>)}</div></details><DiscardedTiles history={view.discardedTiles} tiles={view.tiles}/>
    </>:<p className="live-scope">저장된 방에 연결하는 중…</p>}</>}
    {(error||submissionError)&&<p role="alert" aria-label="온라인 오류" className="live-scope">{error||submissionError}</p>}
    {view&&<TileEncyclopedia/>}
  </main>;
}
