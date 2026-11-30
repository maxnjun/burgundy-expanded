"use client";
import {GameMotion} from "./game-motion";
import {localMotionFrame} from "./movement-state";
import {FeedbackSettings} from "./game-feedback";
import {CurrentScores} from "./current-scores";
import {ShipGoodsGuide,shipGoodsGuide} from "./ship-goods-guide";
import {useSupplyPurchase} from "./supply-purchase";

import {CustomBoardActions,ShieldDicePair,extensionPair,isCustomBoardAction,type CustomActionPick} from "./custom-board-actions";
import {goodsCapacity} from "../game/shields";
import {purchaseBlocked} from "../game/purchases";
import {AndroidVineyardSetting,useAndroid} from "./android-settings";
import {GameSettings} from "./game-settings";
import {TurnSoundSetting,useTurnSound} from "./turn-sound";
import {DieFace,diceRollingText,rollForAction,shownDice,useDiceRoll} from "./dice-roll";
import {BoardSupplyLayout} from "./board-supply-layout";
import {DesignSetting} from "./design-settings";
import {FRUIT_NAMES} from "./vineyard-art";
import {GuidanceOpacitySetting,GuidanceSetting,useGuidanceOpacity,usePinnedGuidance} from "./guidance-settings";
import {EarnedBonusTiles,RewardChoiceLabel} from "./reward-art";
import {ActionLog} from "./action-log";
import {DiscardedTiles} from "./discarded-tiles";
import {createActionLog,readActionLog} from "../game/action-log";
import {ShieldUpkeep,isShieldUpkeep} from "./shield-upkeep";
import {PersonalScorePages} from "./score-pages";
import {EmptyEstateCell,EstateDecoration} from "./board-surfaces";
import {ShieldDieChange,ShieldExtraDie,ShieldPairDice} from "./shield-dice";
import {PlacementCost} from "./placement-cost";
import {PLAYER_COLORS,PLAYER_PALETTE,normalizeSeatColors,playerPaint} from "../game/player-colors";
import {startingCastlePending,type StartingCastlePreview} from "../game/starting-castles";
import {applyStarterRoll,prepareStarterRolls,type StarterMethod,type StarterRolls} from "../game/starting-player";
import {StarterDialog,StarterMethodSetting} from "./starting-player";
import {GoodsInventory,SoldGoods,PlayerTileStorage} from "./player-inventory";
import {FinalScores} from "./final-scores";
import {TileEncyclopedia} from "./tile-encyclopedia";
import {tileHelpId} from "../game/tile-help";
import { LIVESTOCK_NAMES } from "../game/tile-help";
import { ResourceIcon } from "./resource-icon";
import {VineyardBoard,VineyardSupply} from "./vineyard-board";
import {GRAPES,type Grape,keyOccupant} from "../game/vineyards";
import {TradeRoutePanel} from "./trade-route-panel";
import { LocalBoardDraft } from "./board-choices";

import { startTransition, useEffect, useEffectEvent, useCallback, useRef, useState, useMemo, type CSSProperties } from "react";
import Link from "next/link";
import { shieldLayout, hasShield, diceShieldStatus } from "../game/shields";
import { shieldLabel, MountedShield, ShieldDetails, ShieldThumbnail } from "./shield-art";
import type { DieValue, GameAction, GameState, PlayerState, PlayerColor, TileType } from "../game/types";
import { applyCoreAction, validateCoreAction, orderedPlayers, checkCoreGameEnd } from "../game/core";
import {isCastleAction} from "../game/castle-actions";
import { monasteryNumbers } from "../game/core/state";
import { shieldSevenForecast } from "../game/core/phases";
import { hasTileFrame } from "./tile-frame";
import { EstateTile, EstateGrid } from "./estate-tile";
import { estateCenter, estatePoints } from "./estate-geometry";
import { BoardViewport } from "./board-viewport";
import { TurnControls } from "./turn-controls";
import {boardChoice,startVineDiscard,vineyardDiscardGuidance,type BoardChoiceDraft} from "../game/board-choice";
import {actionGuidance,canEndTurn} from "../game/action-guidance";
import {restoreTurnHistory,serializeTurnHistory} from "../game/turn-history-cache";
import {beginHistory,recordTurnAction,undoTurn,canUndoTurn} from "../game/turn-history";
import {isVineNavigation} from "../game/core/vineyard-effects";
import { CommonBoard } from "./common-board";
import { createPracticeSession,publicPhaseGoods } from "../game/practice";
import { getSelectableBoards, VERIFIED_BOARD_DEFINITIONS } from "../game/boards/catalog";
import { parseSavedGame, serializeSavedGame, type SavedGame } from "../game/save";
import {downloadSave} from './save-download';
import {readLocalSave,writeLocalSave} from './local-save';
import { chooseComputerAction } from "../game/computer";
import { directActions, directBoardAction, boardTarget, directShieldActions, directCost, automaticAction, isAutomaticEffect } from "../game/direct-actions";
import { FortressMarkers } from "./fortress-markers";
import { fortressLinesFor } from "../game/boards/fortress-lines";

const tileInfo: Record<TileType, { name: string; icon: string; color: string }> = {
  castle: { name: "성", icon: "♜", color: "#6a896e" }, ship: { name: "선박", icon: "⚓", color: "#6c99aa" },
  livestock: { name: "가축", icon: "♧", color: "#a2ac76" }, building: { name: "건물", icon: "⌂", color: "#cbac82" },
  mine: { name: "광산", icon: "⚒", color: "#92929b" }, monastery: { name: "수도원", icon: "✦", color: "#d2bc70" },
};
const tableColors: Record<TileType, string> = { castle: "#247d62", ship: "#279db9", livestock: "#98bc45", building: "#c3a545", mine: "#a09f97", monastery: "#e2d337" };
const buildingNames = { "white-castle": "흰 성", crane: "기중기", bank: "은행", "boarding-house": "숙소", watchtower: "감시탑", market: "시장", "carpenters-workshop": "목공소", church: "교회", warehouse: "창고", "town-hall": "시청" };
const playerColor = (p: PlayerState) => playerPaint(p).fill;
const initialNames = ["엘레오노르", "루이", "마리", "필리프"];


export default function GameScreen() {
  const [pinnedGuidance,setPinnedGuidance]=usePinnedGuidance();
  const guidanceOpacity=useGuidanceOpacity();
  const [game, setGame] = useState<GameState>(() => createPracticeSession({ customRules:true,chooseStartingCastles:true,names: initialNames.slice(0, 2), seed: "burgundy-practice-1", geese:true, fullEffects: true, officialSlots: true, boardIds: ["se:base:2", "se:base:2"] }));
  const [logs, setLogs] = useState(["연습을 준비했습니다. 주사위를 굴려 시작하세요."]);
  const [history,setHistory]=useState(()=>beginHistory(game,[]));
  const [notice, setNotice] = useState("");
  const [saveIssue,setSaveIssue]=useState("");
  const [draftEnabled,setDraftEnabled]=useState(false),[boardDraftReady,setBoardDraftReady]=useState(false);
  const boardsChosen=useCallback((ids:(string|null)[])=>{setBoardDraftReady(ids.every(Boolean));setBoardIds(old=>old.map((id,i)=>ids[i]??id));},[]);
  useEffect(()=>{try{if(localStorage.getItem("burgundy-expanded:board-draft-v1"))startTransition(()=>setDraftEnabled(true));}catch{/* Existing save diagnostics report unavailable browser storage. */}},[]);
  const [settings, setSettings] = useState(false);
  const [computerPlayerIds, setComputerPlayerIds] = useState<readonly string[]>([]);
  const [hotseatComputerSeats,setHotseatComputerSeats]=useState<readonly number[]>([]);
  const computerWorker=useRef<Worker|null>(null);
  const [soundSession,setSoundSession]=useState(0);
  const [computerPaused, setComputerPaused] = useState(false);
  const [playMode, setPlayMode] = useState("local");
  const native=useAndroid();
  const [hotseat,setHotseat]=useState(false);
  const [startingPreview,setStartingPreview]=useState<StartingCastlePreview|null>(null);
  const [shieldRules,setShieldRules]=useState(false);
  const [shieldTarget,setShieldTarget]=useState("");
  const [pairDie,setPairDie]=useState("");
  const [shieldPreview,setShieldPreview]=useState(false);
  const [selectedShieldSlot,setSelectedShieldSlot]=useState<string|null>(null);
  const [detailShield,setDetailShield]=useState<number|null>(null);
  const [geese, setGeese] = useState(true);
  const [additionalHexes, setAdditionalHexes] = useState(false);
  const [whiteCastles, setWhiteCastles] = useState(false);
  const [inns, setInns] = useState(false);
  const [vineyards,setVineyards]=useState(false);
  const [excludedGrapes,setExcludedGrapes]=useState<Grape[]>([]);
  const [tradeRoutes,setTradeRoutes]=useState(false);
  const [borderPosts, setBorderPosts] = useState(false);
  const [count, setCount] = useState(2);
  const [names, setNames] = useState(initialNames);
  const [boardIds, setBoardIds] = useState(["se:base:2", "se:base:2", "se:base:2", "se:base:2"]);
  const [firstSeat, setFirstSeat] = useState(0);
  const [starterMethod,setStarterMethod]=useState<StarterMethod>("roll");
  const [starterRolls,setStarterRolls]=useState<StarterRolls|null>(null);
  const [colors, setColors] = useState<PlayerColor[]>(["blue","red","green","yellow"]);
  const estateArea = useRef<HTMLDivElement>(null);
  const [seed, setSeed] = useState("burgundy-practice-1");
  const [dieIndex, setDieIndex] = useState(-1);
  const [selectedVineTileId,setSelectedVineTileId]=useState<string|null>(null);
  const [vineRotation,setVineRotation]=useState(0);
  const dispatched=useRef<GameState|null>(null);
  const [ordinaryConfirmation,setConfirmation]=useState<GameAction|null>(null);
  const [choiceDraft,setChoiceDraft]=useState<BoardChoiceDraft|null>(null);
  const [shieldDicePair,setShieldDicePair]=useState("");
  const [customPick,setCustomPick]=useState<CustomActionPick|null>(null);
  const [customDraft,setCustomDraft]=useState<{revision:number;mode:"reserve"|"recolor";cellId:string}|null>(null);
  const [specialMode,setSpecialMode]=useState(false);
  const [purchaseMode,setPurchaseMode]=useState(false);
  const [selectedTileId, setSelectedTileId] = useState<string | null>(null);
  const [globalZoom, setGlobalZoom] = useState(1);
  const [commonZoom, setCommonZoom] = useState(1);
  const [boardZooms, setBoardZooms] = useState<Record<string, number>>({});
  const [focus, setFocus] = useState(false);
  const [tableView, setTableView] = useState(true);
  const [saveReady, setSaveReady] = useState(false);
  const [saveBlocked, setSaveBlocked] = useState(false);
  const creating=useRef(false);
  const [creatingGame,setCreatingGame]=useState(false);
  function restore(saved: SavedGame, cachedHistory:string|null=null) {
    dispatched.current=null;
    setSoundSession(session=>session+1);
    setChoiceDraft(saved.view.boardChoice??null);setCustomDraft(null);
    setStarterRolls(null);
    setSelectedVineTileId(null);
    setHistory(restoreTurnHistory(cachedHistory??saved.undo??null,saved.game,saved.logs));
    setHotseat(saved.view.hotseat??false);setStartingPreview(saved.view.startingPreview??null);
    setPlayMode(saved.view.hotseat?'hotseat':saved.view.computerPlayerIds?.length?'computer':'local');
    if(saved.view.hotseat){
      const s=saved.game;setCount(s.players.length);setNames(Array.from({length:4},(_,i)=>s.players[i]?.name??`플레이어 ${i+1}`));
      setHotseatComputerSeats(s.players.filter(p=>saved.view.computerPlayerIds?.includes(p.id)).map(p=>p.seat));
      setColors(normalizeSeatColors(s.players.map(p=>p.color??PLAYER_COLORS[p.seat%4])));
      setBoardIds(Array.from({length:4},(_,i)=>{const id=s.players[i]?.duchy.boardId;return id?VERIFIED_BOARD_DEFINITIONS.some(b=>b.id===id)?id:'':'se:base:2';}));
      setVineyards(!!s.vineyards);setTradeRoutes(!!s.tradeRoutes);setGeese(s.config.extensions.some(e=>e.id==='geese'));
      setSeed(s.config.seed);setFirstSeat(Math.max(0,s.players.findIndex(p=>p.id===s.config.startingPlayerId)));setExcludedGrapes([...(s.vineyards?.excluded??[])]);
      setInns(s.config.extensions.some(e=>e.id==='inns'));setWhiteCastles(s.config.extensions.some(e=>e.id==='white-castles'));
      setAdditionalHexes(s.config.extensions.some(e=>e.id==='additional-hexes'));setBorderPosts(s.config.extensions.some(e=>e.id==='border-posts'));
    }
    setConfirmation(null);setSpecialMode(false);setPurchaseMode(false);setSelectingGoods(null);
    setShieldPreview(!!shieldLayout(saved.game)&&!shieldLayout(saved.game)?.effectsActive);setShieldRules(!!shieldLayout(saved.game)?.effectsActive);
    setSaveBlocked(false); setGame(saved.game); setComputerPlayerIds(saved.view.computerPlayerIds ?? []); setComputerPaused(saved.view.computerPaused ?? false); setLogs([...saved.logs]); setGlobalZoom(saved.view.zoom); setCommonZoom(saved.view.commonZoom ?? 1); setFocus(saved.view.focus); setTableView(shieldLayout(saved.game) ? true : saved.view.table ?? true); setBoardZooms({ ...saved.view.boardZooms });
    setSelectedShieldSlot(null);
    setSelectedTileId(null);   setDieIndex(-1);  setSettings(false);
  }
  useEffect(() => {
    let mounted=true;
    void readLocalSave().then(({text,history})=>{
      const saved=text?parseSavedGame(text):undefined;
      if(mounted)startTransition(()=>{if(saved)restore(saved,history);setSaveReady(true);});
    }).catch(()=>{if(mounted)startTransition(()=>{setNotice("기존 자동 저장을 읽지 못했습니다. 저장 원본은 유지했습니다.");setSaveBlocked(true);setSaveReady(true);});});
    return()=>{mounted=false;};
  }, []);
  useEffect(() => {
    if (!saveReady || saveBlocked || creating.current) return;
    let current=true;
    try {
      const undo=serializeTurnHistory(game,logs,history);
      const text=serializeSavedGame({...(hotseat?{undo}:{}),format:"burgundy-local-v1",randomAlgorithm:"counter-v1",game,logs,view:{zoom:globalZoom,commonZoom,computerPlayerIds,computerPaused,focus,boardZooms,table:tableView,hotseat,startingPreview:startingPreview??undefined,boardChoice:choiceDraft??undefined}});
      void writeLocalSave(text,undo).then(()=>{if(current)startTransition(()=>setSaveIssue(""));}).catch(error=>{if(current)startTransition(()=>setSaveIssue(error instanceof Error?error.message:"자동 저장 실패"));});
    }catch(error){startTransition(()=>setSaveIssue(error instanceof Error?error.message:"자동 저장 실패"));}
    return()=>{current=false;};
  }, [game, logs, history, globalZoom, commonZoom, computerPlayerIds, computerPaused, focus, boardZooms, tableView, hotseat, startingPreview, choiceDraft, saveReady, saveBlocked]);
  useEffect(()=>{if(!notice)return;const timer=setTimeout(()=>setNotice(""),6000);return()=>clearTimeout(timer);},[notice]);
  async function exportSave() {
    try {
      const text = serializeSavedGame({ ...(hotseat?{undo:serializeTurnHistory(game,logs,history)}:{}),format: "burgundy-local-v1", randomAlgorithm: "counter-v1", game, logs, view: { zoom: globalZoom, commonZoom, computerPlayerIds, computerPaused, focus, boardZooms, table: tableView, hotseat,startingPreview:startingPreview??undefined,boardChoice:choiceDraft??undefined } });
      if(new Blob([text]).size>6_000_000)throw new Error('저장 파일 용량 초과');
      await downloadSave(text);
    } catch { setNotice("현재 상태를 저장하지 못했습니다."); }
  }
  const [selectingGoods,setSelectingGoods]=useState<number|null>(null);
  const actorId = game.turn.activePlayerId ?? orderedPlayers(game)[0];
  const turnSound=useTurnSound(saveReady?String(soundSession):null,{...game.turn,activePlayerId:actorId},!computerPlayerIds.includes(actorId));
  const diceRoll=useDiceRoll();
  const active = game.players.find(p => p.id === actorId)!;
  const activeGoodsCapacity=goodsCapacity(game,actorId);
  const dice = game.dice.players[actorId];
  const die = dice[dieIndex];
  const officialOptions = getSelectableBoards();
  const legalActions=useMemo(()=>directActions(game,actorId),[game,actorId]);
  const boardOptions=useMemo(()=>diceRoll.roll?[]:legalActions.map(action=>({action,target:boardTarget(game,action)})),[diceRoll.roll,game,legalActions]);
  const goodsGuide=boardOptions.some(({target})=>target.goods)?shipGoodsGuide(active,activeGoodsCapacity,game.tradeRoutes?.routes[actorId]):undefined;
  const custom=customDraft?.revision===game.revision?customDraft:null;
  const customOptions=boardOptions.filter(isCustomBoardAction);
  const reserveFor=(id:string)=>customOptions.find(({action})=>action.type==="extension"&&action.command==="reserve-tile"&&(action.payload as {tileId:string}).tileId===id)?.action??null;
  const canRecolor=(id:string)=>custom?.mode==="recolor"&&customOptions.some(o=>o.target.recolor?.cellId===id);
  const choice=useMemo(()=>boardChoice(boardOptions,choiceDraft,game.revision),[boardOptions,choiceDraft,game.revision]);
  const confirmation=choice.vineAction??ordinaryConfirmation;
  const actions=useMemo(()=>choice.vine||diceRoll.roll?[]:legalActions,[choice.vine,diceRoll.roll,legalActions]);
  const roundRoll=actions.find(a=>a.type==="roll-round");
  const dieAction=(match:Parameters<typeof directBoardAction>[3])=>!computerTurn?directBoardAction(game,actions,die?.id,match):null;
  const computerTurn = computerPlayerIds.includes(actorId) && !computerPaused;
  const permitted = (action: GameAction | null) => !computerTurn && !diceRoll.roll && action !== null && validateCoreAction(game, action).valid;
  const titleFor = (id: string) => { const t = game.tiles[id]; return t.type === "inn" ? "여관" : t.type === "building" ? buildingNames[t.building] : t.type === "livestock" ? `${LIVESTOCK_NAMES[t.species]} ${t.count}마리` : t.type === "monastery" ? `수도원 ${t.number}` : tileInfo[t.type].name; };
  const ending = checkCoreGameEnd(game);
  const shields=shieldLayout(game);
  const shieldStatus=(number:number,playerId=shields?.mounted.find(m=>m.shieldNumber===number)?.playerId)=>
    playerId===undefined?undefined:diceShieldStatus(shields,game.turn,game.dice,playerId,number);
  const shieldOptions=useMemo(()=>new Map((shieldLayout(game)?.slots??[]).map(s=>[s.id,directShieldActions(game,actorId,s.id)])),[game,actorId]);
  const selectedShield=shields?.slots.find(s=>s.id===selectedShieldSlot&&s.shieldNumber!==null);
  const allShieldCandidates=selectedShield&&!computerTurn?shieldOptions.get(selectedShield.id)??[]:[];
  const pair=allShieldCandidates.some(a=>extensionPair(a)===shieldDicePair)?shieldDicePair:allShieldCandidates[0]?extensionPair(allShieldCandidates[0]):"";
  const shieldCandidates=allShieldCandidates.filter(a=>extensionPair(a)===pair);
  const pairIds=[...new Set(actions.flatMap(a=>boardTarget(game,a).shield?.dieId?[boardTarget(game,a).shield!.dieId!]:[]))];
  const freeShield=actions.some(a=>{const s=boardTarget(game,a).shield;return s&&!s.dieId;});
  const pairId=pairIds.includes(pairDie)?pairDie:freeShield?"":pairIds[0];
  const bonusShields=!computerTurn&&!die?actions.filter(a=>{const s=boardTarget(game,a).shield;return !!s&&(s.dieId?s.dieId===pairId:!pairId);}):[];
  function supplyAction(id:string){
    if(computerTurn||choice.vine)return null;
    if(custom?.mode==="reserve")return reserveFor(id);
    if(choice.shieldGuidance)return choice.phaseTiles.find(t=>t.tileId===id)?.action??null;
    if(specialMode)return actions.find(a=>a.type==="use-monastery-six"&&a.tileId===id)??null;
    const free=actions.find(a=>boardTarget(game,a).blackTile?.tileId===id);if(free&&!purchaseMode)return free;
    if(game.market.blackDepot.includes(id)||game.market.inns?.stack.includes(id))return (!game.turn.pendingChoice||purchaseMode)?actions.find(a=>a.type==="buy-black-tile"&&a.tileId===id)??null:null;
    return dieAction(i=>i.kind==="take-tile"&&i.tileId===id)??actions.find(a=>a.type==="use-monastery-six"&&a.tileId===id)??null;
  }
  function activate(action:GameAction|null){
    if(!action||choice.vine||diceRoll.active())return;
    if(hotseat&&action.type==="place-starting-castle"){
      if(permitted(action))setStartingPreview({playerId:action.playerId,cellId:action.cellId});
      return;
    }
    const target=boardTarget(game,action),discard=startVineDiscard(action,target,game.revision);
    if(discard){setChoiceDraft(discard);return;}
    const needsConfirmation=target.intent?.kind==="take-tile"&&target.intent.discardTileId
      ||target.blackTile?.discardTileId
      ||(action.type==="buy-black-tile"||action.type==="use-monastery-six")&&action.discardTileId;
    if(needsConfirmation)setConfirmation(action);else run(action);
  }
  function selectSupplyImmediate(id:string){const a=supplyAction(id);if(!a)return;setSelectedShieldSlot(null);if(active.storage.every((_,i)=>!!keyOccupant(active,i))){setSelectedTileId(id);setNotice("교체할 보관 타일을 누르세요. 폐기는 확인 후 실행됩니다.");}else activate(a);}
  const quickPurchase=useSupplyPurchase(game,a=>{
    const target=boardTarget(game,a).intent,id=a.type==='use-monastery-six'||a.type==='buy-black-tile'?a.tileId:target?.kind==='take-tile'?target.tileId:'';
    if(active.storage.every((_,i)=>!!keyOccupant(active,i))){setSelectedTileId(id);setSpecialMode(a.type==='use-monastery-six');setPurchaseMode(a.type==='buy-black-tile');if(a.type==='use-die')setDieIndex(dice.findIndex(d=>d.id===a.dieId));setNotice('교체할 보관 타일을 선택하세요.');}else activate(a);
  },()=>setNotice('현재 차례, 구매 기회, 자원과 저장고 조건을 확인하세요.'));
  function selectSupply(id:string){
    if(computerTurn||choice.vine)return;
    if(custom?.mode==="reserve"){activate(reserveFor(id));return;}
    if(choice.shieldGuidance){
      if(choice.phaseTiles.some(t=>t.tileId===id))setChoiceDraft({kind:"phase-tile",revision:game.revision,tileId:id});
      return;
    }
    if(specialMode||purchaseMode){selectSupplyImmediate(id);return;}
    const normal=supplyAction(id),worker=actions.find(a=>a.type==='use-monastery-six'&&a.tileId===id);
    if(normal&&normal.type!=='buy-black-tile'&&!worker){selectSupplyImmediate(id);return;}
    const ordinary=(normal?.type!=='use-monastery-six'?normal:null)??directBoardAction(game,actions,dice.find(d=>!d.used)?.id,i=>i.kind==='take-tile'&&i.tileId===id);
    quickPurchase.tap(id,[...(ordinary?[ordinary]:[]),...(worker&&worker!==ordinary?[worker]:[])]);
  }
  function selectStorage(id:string|null,index:number){
    if(diceRoll.active())return;
    if(choice.vine){if(id){const next=choice.discard(id);if(next)setChoiceDraft(next);}return;}
    if(choice.shieldGuidance)return;
    if(selectedTileId&&!active.storage.includes(selectedTileId)&&active.storage.every((_,i)=>!!keyOccupant(active,i))){
      const free=actions.find(a=>{const t=boardTarget(game,a).blackTile;return !specialMode&&!purchaseMode&&t?.tileId===selectedTileId&&t.storageSlot===index;});if(free){activate(free);return;}
      const bonus=!specialMode&&!purchaseMode?directBoardAction(game,actions,die?.id,i=>i.kind==="take-tile"&&i.tileId===selectedTileId&&i.storageSlot===index):null;if(bonus?.type==="resolve-choice"){activate(bonus);return;}const a=supplyAction(selectedTileId);if(a?.type==="use-die"&&a.intent.kind==="take-tile")activate({...a,intent:{...a.intent,storageSlot:index,discardTileId:id!}});
      else if(a&&(a.type==="buy-black-tile"||a.type==="use-monastery-six"))activate({...a,storageSlot:index,discardTileId:id!});return;
    }
    if(id&&active.vineyardReserve?.some(r=>r.tileId===id)){setSelectedVineTileId(id);return;}
    setSelectedShieldSlot(null);setSelectedTileId(selectedTileId===id?null:id);
  }
  function selectDie(i:number){if(choice.vine||diceRoll.active())return;setSpecialMode(false);setPurchaseMode(false);setDieIndex(dieIndex===i?-1:i);setSelectedShieldSlot(null);setConfirmation(null);}
  function selectShieldDie(id:string){selectDie(-1);setPairDie(id);setSelectedTileId(null);setSelectedVineTileId(null);}
  const costLabel=(action:GameAction|null)=>action?`일꾼 ${directCost(game,action)}`:"불가";
  const workersAction=dieAction(i=>i.kind==="take-workers");
  const canMonasteryPurchase=actions.some(a=>a.type==="use-monastery-six"),hasMonasterySix=monasteryNumbers(game,active).includes(6);
  function run(action: GameAction) {
    if(creating.current||diceRoll.active()||choice.vine&&action!==choice.vineAction)return;
    if(dispatched.current===game)return;
    const result = applyCoreAction(game, action);
    if (!result.ok) { setNotice(result.issues.some(i => i.code === "unresolved-rule") ? "이 효과는 아직 지원하지 않습니다." : "차례, 주사위 눈, 일꾼과 보관 공간을 확인해 주세요."); return; }
    const roll=rollForAction(action);
    if(roll)diceRoll.start(roll);
    dispatched.current=game;setCustomPick(null);setChoiceDraft(null);setStartingPreview(null);setPairDie("");setSelectingGoods(null);setSelectedVineTileId(null);
    const before = game.players.find(p=>p.id===action.playerId)!;
    const routeSale=result.value.state.tradeRoutes?.routes[before.id]?.sales;const tradeLog=routeSale&&routeSale.length>(game.tradeRoutes?.routes[before.id]?.sales.length??0)?`무역로 ${routeSale.length}칸 · ${routeSale.at(-1)!.status==="mismatch"?"색상 불일치":routeSale.at(-1)!.status==="pending"?"보상 선택":"보상 획득"} · `:"";
    const fortressLog=result.value.state.scoreLedger[before.id].filter(e=>e.id.startsWith("fortress:")&&!game.scoreLedger[before.id].some(old=>old.id===e.id)).map(e=>`${e.source.section} +${e.points}점`).join(" · ");
    const automatic=isAutomaticEffect(game,action),navigation=isVineNavigation(game,result.value.state,action);
    const record=createActionLog(game,result.value.state,action,[tradeLog.replace(/ · $/,""),fortressLog].filter(Boolean).join(" · "),automatic);
    const nextLogs=navigation?logs:[record,...logs].slice(0,60);
    setHistory(h=>recordTurnAction(h,game,result.value.state,action,logs,nextLogs,automatic));
    setLogs(nextLogs);
    setSelectedShieldSlot(null);setVineRotation(0);setGame(result.value.state); setNotice(navigation?"":readActionLog(record).text);setConfirmation(null);setSpecialMode(false);setPurchaseMode(false);
    setDieIndex(-1);
    setSelectedTileId(null);

  }

  const runAutomatic=useEffectEvent((action:GameAction)=>run(action));
  useEffect(()=>{
    if(!saveReady||saveBlocked||settings||computerPlayerIds.includes(actorId)||confirmation||diceRoll.roll)return;
    const action=automaticAction(game,actions);if(!action)return;
    const timer=setTimeout(()=>runAutomatic(action),350);return()=>clearTimeout(timer);
  },[game,actions,saveReady,saveBlocked,settings,actorId,computerPlayerIds,confirmation,diceRoll.roll]);

  const runComputer = useEffectEvent((action: GameAction) => run(action));
  useEffect(()=>()=>{computerWorker.current?.terminate();computerWorker.current=null;},[]);
  useEffect(() => {
    if (!computerPlayerIds.includes(actorId) || computerPaused || game.status === "finished" || !saveReady || saveBlocked || settings || diceRoll.roll) return;
    let detach:(()=>void)|undefined;
    let awaiting=false;
    const receive=(decision:ReturnType<typeof chooseComputerAction>)=>{
      if (decision.ok) runComputer(decision.value);
      else { setNotice("AI가 합법 행동을 찾지 못했습니다. 진행을 보존하고 일시정지했습니다."); setComputerPaused(true); }
    };
    const timer = setTimeout(() => {
      if(!native){receive(chooseComputerAction(game,actorId));return;}
      try{
        const worker=computerWorker.current??=new Worker(new URL("./computer-turn.worker.ts",import.meta.url),{type:"module"});
        const result=(event:MessageEvent<ReturnType<typeof chooseComputerAction>>)=>{awaiting=false;detach?.();receive(event.data);};
        const failed=()=>{
          awaiting=false;detach?.();worker.terminate();computerWorker.current=null;
          setNotice("Android에서 AI를 실행하지 못했습니다. 진행을 보존하고 일시정지했습니다.");setComputerPaused(true);
        };
        worker.addEventListener('message',result,{once:true});
        worker.addEventListener('error',failed,{once:true});
        detach=()=>{worker.removeEventListener('message',result);worker.removeEventListener('error',failed);};
        awaiting=true;
        worker.postMessage({game,playerId:actorId});
      }catch{
        awaiting=false;detach?.();computerWorker.current?.terminate();computerWorker.current=null;
        setNotice("Android에서 AI를 실행하지 못했습니다. 진행을 보존하고 일시정지했습니다.");setComputerPaused(true);
      }
    }, 450);
    return ()=>{
      clearTimeout(timer);detach?.();
      if(awaiting){computerWorker.current?.terminate();computerWorker.current=null;}
    };
  }, [game, actorId, computerPlayerIds, computerPaused, saveReady, saveBlocked, settings,diceRoll.roll,native]);

  const isComputerSeat=(seat:number)=>!shieldPreview&&(playMode==="demo"
    ||playMode==="computer"&&seat>0||playMode==="hotseat"&&hotseatComputerSeats.includes(seat));
  function newSession() {
    if(creating.current)return;
    if(draftEnabled&&!boardDraftReady){setNotice("각 좌석의 영지 후보 하나를 선택하세요.");return;}
    const inProgress=game.status==='playing'||game.status==='setup'&&hotseat&&(!!startingPreview||game.players.some(p=>p.duchy.cells.some(c=>c.tileId)));
    if((hotseat||playMode==='hotseat')&&inProgress&&!window.confirm('현재 게임을 종료하고 새 게임을 시작하시겠습니까? 저장 파일로 내보낸 게임은 유지됩니다.'))return;
    setNotice("");
    if(starterMethod==="roll")setStarterRolls(prepareStarterRolls(count));
    else void startSession(firstSeat);
  }

  function rollForStart(seat:number){
    const byte=new Uint8Array(1);
    do{crypto.getRandomValues(byte);}while(byte[0]>=252);
    const face=(byte[0]%6+1) as DieValue;
    setStarterRolls(rolls=>rolls&&applyStarterRoll(rolls,seat,face));
  }

  async function startSession(startingSeat:number){
    if(creating.current)return;
    creating.current=true;setCreatingGame(true);
    try {
      const next = createPracticeSession({ customRules:true,chooseStartingCastles:true,names: names.slice(0, count), seed:playMode==='hotseat'?crypto.randomUUID():seed, boardIds: boardIds.slice(0, count), firstSeat:startingSeat, colors: colors.slice(0,count), officialSlots: true, fullEffects: true, additionalHexes, whiteCastles, inns, tradeRoutes, vineyards, excludedGrapes:vineyards?excludedGrapes.slice(0,count===2?2:count===3?1:0):[], geese, borderPosts, shieldPreview, shieldRules });
      const nextLogs=[`새 게임을 시작했습니다. 첫 차례는 ${next.players[startingSeat].name}입니다.`],nextHistory=beginHistory(next,nextLogs);
      const undo=serializeTurnHistory(next,nextLogs,nextHistory);
      const nextComputers=next.players.filter(p=>isComputerSeat(p.seat)).map(p=>p.id);
      await writeLocalSave(serializeSavedGame({...(playMode==='hotseat'?{undo}:{}),format:'burgundy-local-v1',randomAlgorithm:'counter-v1',game:next,logs:nextLogs,view:{zoom:globalZoom,commonZoom,focus,boardZooms:{},table:shieldPreview||shieldRules||tableView,hotseat:playMode==='hotseat',computerPlayerIds:nextComputers,computerPaused:false}}),undo);
      if(shieldPreview||shieldRules)setTableView(true);
      setSoundSession(session=>session+1);
      setSpecialMode(false);setPurchaseMode(false);setSelectingGoods(null);setShieldTarget('');setPairDie('');setDetailShield(null);setVineRotation(0);setBoardZooms({});
      setSelectedShieldSlot(null);setHotseat(playMode==='hotseat');setStartingPreview(null);
      dispatched.current=null;setChoiceDraft(null);setCustomDraft(null);setSelectedVineTileId(null);setHistory(nextHistory);setConfirmation(null);setSaveBlocked(false);setSaveIssue('');setGame(next);setComputerPlayerIds(nextComputers);setComputerPaused(false);
      setLogs(nextLogs);setNotice("");setStarterRolls(null);setSettings(false);setDieIndex(-1);setSelectedTileId(null);
    } catch (error) { setNotice(error instanceof Error ? error.message : "연습 준비에 실패했습니다."); }
    finally{creating.current=false;setCreatingGame(false);}
  }

  function renderBoard(player: PlayerState) {
    const zoom = (boardZooms[player.id] ?? 1) * globalZoom * (tableView ? .58 : 1);
    const cellActions=new Map(player.duchy.cells.map(cell=>[cell.id,{
      placement:player.id===actorId?(!computerTurn?choice.placements.find(t=>t.cellId===cell.id)?.action:undefined)??(actions.find(a=>saveReady&&!saveBlocked&&a.type==="place-starting-castle"&&a.cellId===cell.id)??(selectedTileId&&active.storage.includes(selectedTileId)?dieAction(i=>i.kind==="place-tile"&&i.tileId===selectedTileId&&i.cellId===cell.id):null)):null,
      shield:player.id===actorId?shieldCandidates.find(a=>a.payload.castleCellId===cell.id)??bonusShields.find(a=>{const t=boardTarget(game,a).shield;return t?.slotId===selectedShieldSlot&&t.castleCellId===cell.id;}):null,
    }]));
    const legal=player.duchy.cells.filter(c=>player.id===actorId&&canRecolor(c.id)||cellActions.get(c.id)!.placement||cellActions.get(c.id)!.shield).map(c=>c.id);
    const official = VERIFIED_BOARD_DEFINITIONS.find(b => b.id === player.duchy.boardId && b.verification.status === "verified");
    return <section key={player.id} data-player-id={player.id} data-readonly={hotseat&&player.id!==actorId||undefined} className={`panel estate-panel${hotseat&&player.id===actorId?" current-hotseat-board":""}`}><div className="estate-heading"><div><span className="eyebrow">YOUR DOMAIN</span><h2 style={tableView||hotseat?{color:playerPaint(player).ink}:undefined}>{player.name}의 영지 <span className="board-number">{official ? `영지 보드 ${official.officialNumber}번` : "비공식 연습 보드"}</span></h2></div><span className="live-status">{player.id === actorId ? "● 현재 차례" : hotseat?"조회 전용":"영지 보기"}</span></div>
      {startingCastlePending(game,player.id)&&<p className="starting-castle-guidance">{player.id===actorId?"시작 성 타일을 배치할 위치를 선택하세요.":`${player.name}의 시작 성 선택 대기`}</p>}{<div className="estate-inventory"><GoodsInventory costFor={type=>{const a=dieAction(i=>i.kind==="sell-goods"&&i.goodsType===type);return a?directCost(game,a):0;}} player={player} capacity={goodsCapacity(game,player.id)} canSell={type=>player.id===actorId&&!!dieAction(i=>i.kind==="sell-goods"&&i.goodsType===type)} onSell={type=>activate(dieAction(i=>i.kind==="sell-goods"&&i.goodsType===type))}/><SoldGoods player={player}/><div className="estate-dice">{game.dice.players[player.id].map((d,i) => <button key={d.id} style={{background:playerColor(player)}} className={`mini-die seat-die-${player.seat}${d.used ? " used" : ""}${player.id === actorId && dieIndex === i ? " chosen" : ""}`} aria-label={`${player.name} 개인 주사위 ${i+1} 눈 ${d.value}`} disabled={!!diceRoll.roll || computerTurn || player.id !== actorId || game.turn.stage !== "player-turn" || d.used || (!!game.turn.pendingChoice&&!isCastleAction(game))} aria-pressed={player.id===actorId&&dieIndex===i} onClick={() => selectDie(i)}>{["", "⚀", "⚁", "⚂", "⚃", "⚄", "⚅"][d.value]}</button>)}</div><EarnedBonusTiles player={player}/><div className="estate-resources"><button aria-label={`${player.name} 일꾼 자원`} disabled={player.id!==actorId||!workersAction} onClick={()=>activate(workersAction)}><span data-motion-piece={`resource:${player.id}:worker`}><ResourceIcon type="worker"/></span> 일꾼 <b>{player.workers}</b>{player.id===actorId&&workersAction&&<small> +{monasteryNumbers(game,active).includes(14)?4:2}</small>}</button><span><span data-motion-piece={`resource:${player.id}:silver`}><ResourceIcon type="silver"/></span> 은화 <b>{player.silver}</b></span></div></div>}
      <div className={game.vineyards?"estate-vineyard-row":""}><div className="estate-original-board"><BoardViewport onZoom={delta=>setBoardZooms(old=>({...old,[player.id]:Math.max(.5,Math.min(2,+(Number(old[player.id]??1)+delta).toFixed(2)))}))}><svg className="live-estate-svg" style={game.vineyards?{width:`${zoom/(tableView?.58:1)*100}%`,height:"auto"}:undefined} width={620 * zoom} height={(fortressLinesFor(player.duchy.boardId).length?640:565) * zoom} viewBox={fortressLinesFor(player.duchy.boardId).length?"0 0 620 640":"0 0 620 565"} role="group" aria-label={`${player.name} 영지`}><circle cx="310" cy="282" r="260" fill="#eee9db" stroke="#cfbea0"/><EstateDecoration/>{player.duchy.cells.map(cell => {
        const {x,y}=estateCenter(cell.coord);
        const preview=hotseat&&startingPreview?.playerId===player.id&&startingPreview.cellId===cell.id;
        const shownTileId=cell.tileId??(preview?player.storage[0]:null);
        const occupied = shownTileId ? game.tiles[shownTileId] : null;
        const {placement,shield}=cellActions.get(cell.id)!;
        const mounted=occupied?.type==="castle"?shields?.mounted.find(m=>m.playerId===player.id&&m.cellId===cell.id):null;
        const recolor=player.id===actorId&&canRecolor(cell.id);
        const canPlace=!!placement||!!shield||recolor;
        const select=()=>{if(recolor)setCustomDraft({revision:game.revision,mode:"recolor",cellId:cell.id});else if(canPlace)activate(shield??placement);else if(mounted)setDetailShield(mounted.shieldNumber);};
        return <g key={cell.id} data-estate-cell={cell.id} data-region-complete={player.duchy.completedRegionIds.includes(cell.regionId)} data-recolor-selected={player.id===actorId&&custom?.cellId===cell.id||undefined} data-starting-preview={preview||undefined} data-can-start={placement?.type==="place-starting-castle"||undefined} data-tile-help-terrain={occupied?.type==="inn"?cell.terrain:undefined} data-tile-help={mounted?`shield:${mounted.shieldNumber}`:occupied?tileHelpId(occupied):undefined} data-q={cell.coord.q} data-r={cell.coord.r} role="button" tabIndex={canPlace||mounted?0:-1} aria-disabled={!canPlace&&!mounted} aria-label={`${player.name} ${cell.id} ${tileInfo[cell.terrain].name} ${cell.number}${occupied ? ` 배치됨 ${titleFor(shownTileId!)}` : " 빈칸"}${canPlace ? ` 배치 가능 ${costLabel(shield??placement)}` : ""}${mounted?` · 장착 방패 ${mounted.shieldNumber}`:""}`} onClick={select} onKeyDown={e => { if (["Enter", " "].includes(e.key)) { e.preventDefault(); select(); } }} className={`hex-cell${canPlace?" direct-legal":""}`}>
          <polygon data-estate-fill="true" points={estatePoints(cell.coord)} fill={tableView ? tableColors[occupied?.type === "inn" ? cell.terrain : occupied?.type ?? cell.terrain] : tileInfo[occupied?.type === "inn" ? cell.terrain : occupied?.type ?? cell.terrain].color} fillOpacity={1} stroke="none"/>
          {occupied ? <EstateTile tile={occupied} coord={cell.coord}/> : <EmptyEstateCell coord={cell.coord} terrain={cell.terrain} value={cell.number}/>}{mounted&&<MountedShield status={shieldStatus(mounted.shieldNumber,player.id)} number={mounted.shieldNumber} tileId={cell.tileId!} x={x} y={y}/>}{!occupied && !placement && <text x={x} y={y + 27} className="hex-label">{tileInfo[cell.terrain].name}</text>}{!occupied&&placement&&placement.type!=="place-starting-castle"&&<PlacementCost x={x} y={y} count={directCost(game,placement)}/>}
        </g>;
      })}<EstateGrid cells={player.duchy.cells} legal={legal} framed={player.duchy.cells.filter(c=>c.tileId&&hasTileFrame(game.tiles[c.tileId])).map(c=>c.id)}/>{legal.map(id=>{const cell=player.duchy.cells.find(c=>c.id===id)!,{x,y}=estateCenter(cell.coord),a=cellActions.get(id)!;return !a.shield?null:<g key={id} pointerEvents="none" className="direct-cost"><rect x={x-29} y={y-45} width="58" height="16" rx="6"/><text x={x} y={y-33} textAnchor="middle">{costLabel(a.shield??a.placement)}</text></g>;})}<FortressMarkers player={player} entries={game.scoreLedger[player.id]}/></svg></BoardViewport><PersonalScorePages player={player} vineyards={game.vineyards}/></div>{game.vineyards&&<VineyardBoard costFor={a=>directCost(game,a)} revision={game.revision} rotation={vineRotation} onRotation={setVineRotation} v={game.vineyards} player={player} intentFor={a=>boardTarget(game,a).intent} actions={player.id===actorId&&!computerTurn?actions.filter(a=>!die||!isCastleAction(game)||a.type!=="resolve-choice"):[]} dieId={die?.id} onAction={player.id===actorId&&!computerTurn?activate:undefined} onSelection={player.id===actorId?setSelectedVineTileId:undefined} selection={player.id===actorId?selectedVineTileId:null}/>}</div><PlayerTileStorage vineRotation={vineRotation} player={player} tiles={game.tiles} disabled={game.status==="setup"||player.id!==actorId||computerTurn||!!choice.shieldGuidance} selected={selectedVineTileId??selectedTileId} discardable={player.id===actorId?choice.discardable:undefined} discards={player.id===actorId?choice.vine?.discardIds:undefined} onSelect={selectStorage} titleFor={titleFor}/><TradeRoutePanel playerId={player.id} route={game.tradeRoutes?.routes[player.id]} name={player.name}/><div className="board-bottom"><span>{player.duchy.cells.filter(c => c.tileId).length} / {player.duchy.cells.length} · {player.victoryPoints}점{fortressLinesFor(player.duchy.boardId).length ? ` · 요새 줄 ${game.scoreLedger[player.id].filter(e=>e.id.startsWith("fortress:")).length}/3` : ""}</span><div className="live-zoom"><button aria-label={`${player.name} 영지 축소`} onClick={() => setBoardZooms(z => ({ ...z, [player.id]: Math.max(.5, +(Number(z[player.id] ?? 1) - .1).toFixed(2)) }))}>−</button><span>{Math.round((boardZooms[player.id] ?? 1) * 100)}%</span><button aria-label={`${player.name} 영지 확대`} onClick={() => setBoardZooms(z => ({ ...z, [player.id]: Math.min(2, +(Number(z[player.id] ?? 1) + .1).toFixed(2)) }))}>+</button></div></div></section>;
  }

  const replacingSupply=!!selectedTileId&&!active.storage.includes(selectedTileId)&&active.storage.every((_,i)=>!!keyOccupant(active,i));
  const hasDraft=!!(confirmation||choice.vine||choice.selected||selectedTileId||selectedShieldSlot||selectedVineTileId||dieIndex>=0||specialMode||purchaseMode||selectingGoods||custom||customPick?.revision===game.revision||quickPurchase.selected);
  const undoBlocked=diceRoll.roll?diceRollingText:computerPlayerIds.includes(actorId)?"AI 차례는 되돌릴 수 없습니다.":"";
  const stepReason=undoBlocked||(!hasDraft&&!canUndoTurn(history,game,'action')?"이 차례에서 취소할 행동이 없습니다.":"");
  const undoReason=undoBlocked||(hasDraft?"현재 선택을 먼저 취소하세요.":stepReason||(!history.start?"불러온 차례의 시작 기록이 없습니다. 다음 차례부터 지원합니다.":""));
  function cancelDraft(){
    quickPurchase.cancel();setChoiceDraft(null);setCustomDraft(null);setCustomPick(null);setPairDie("");setShieldDicePair("");setVineRotation(0);setSelectingGoods(null);
    setDieIndex(-1);setSelectedTileId(null);setSelectedVineTileId(null);setSelectedShieldSlot(null);setConfirmation(null);setSpecialMode(false);setPurchaseMode(false);
  }
  function restoreTurn(kind:'turn'|'action'){
    if(diceRoll.active())return;
    if(kind==='turn'?undoReason:stepReason)return;
    if(kind==='action'&&hasDraft){cancelDraft();setNotice("현재 선택을 취소했습니다.");return;}
    if(dispatched.current===game)return;
    const restored=undoTurn(history,game,kind);if(!restored)return;
    dispatched.current=game;cancelDraft();
    setGame(restored.snapshot.game);setLogs([...restored.snapshot.logs]);setHistory(restored.history);
    setNotice(kind==='turn'?'이번 차례 시작 상태로 복원했습니다.':'이전 행동으로 복원했습니다.');
  }
  const fallbackChoices=game.turn.pendingChoice?.options.filter(o=>{const t=boardTarget(game,{type:"resolve-choice",playerId:actorId,choiceId:game.turn.pendingChoice!.id,optionId:o.id});return !choice.vine&&!t.intent&&!t.goods&&!t.shield&&!t.blackTile&&!t.phaseTile&&!t.goodsDiscardType&&!t.storageDiscardId;})??[];
  const guidance=diceRoll.roll?diceRollingText:!computerTurn&&(choice.vine?vineyardDiscardGuidance:replacingSupply?"교체할 저장고 타일을 선택하세요.":choice.shieldGuidance)||actionGuidance(game,actions,{purchase:purchaseMode,dieId:die?.id,tileId:selectedTileId,vineTileId:selectedVineTileId,shieldNumber:selectedShield?.shieldNumber,special:specialMode,replacement:!!confirmation,goodsTypes:selectingGoods!==null,computer:computerPlayerIds.includes(actorId)?(computerPaused?"paused":"playing"):undefined});
  const endReason=diceRoll.roll?diceRollingText:!saveReady||saveBlocked?"게임 상태를 먼저 불러오세요.":computerPlayerIds.includes(actorId)?"AI 차례는 자동 진행됩니다.":confirmation||selectedTileId||selectedShieldSlot||selectedVineTileId||specialMode?"현재 선택을 완료하거나 취소하세요.":!canEndTurn(actions)?"두 주사위와 필수 후속 선택을 먼저 해결하세요.":"";
  const boards = hotseat||focus ? [active, ...game.players.filter(p => p.id !== actorId)] : game.players;
  const previousActor=useRef(actorId);
  useEffect(()=>{const area=estateArea.current;if(hotseat&&previousActor.current!==actorId&&area){const rect=area.getBoundingClientRect();if(rect.top<0&&rect.bottom>0)area.scrollIntoView({block:'start',behavior:'smooth'});}previousActor.current=actorId;},[actorId,hotseat]);
  const touchBrowse=!custom&&game.status!=="setup"&&!die&&!confirmation&&!choice.vine&&!selectedTileId&&!selectedShieldSlot&&!selectedVineTileId&&!specialMode&&!selectingGoods&&!purchaseMode&&!game.turn.pendingChoice&&!game.turn.pendingEffects.length;
  const canPurchase=!computerTurn&&actions.some(a=>a.type==="buy-black-tile"||a.type==="extension"&&a.extensionId==="vineyards"&&(a.payload as {source?:string}).source==="store");
  return <main key={game.config.seed} data-hotseat={hotseat} data-active-player={actorId} data-guidance-pinned={pinnedGuidance} style={{"--guidance-opacity":guidanceOpacity.value/100} as CSSProperties} data-tile-help-touch-browse={touchBrowse} data-game-revision={game.revision} data-shields-active={shields?.effectsActive||undefined} className={`app-shell direct-input ${tableView ? "table-view" : ""}`}>
    <GameMotion frame={localMotionFrame(game,String(soundSession),logs,saveReady&&!saveBlocked,shields)}/>
    {starterRolls&&<StarterDialog players={names.slice(0,count).map((name,i)=>({name:name.trim()||"플레이어 "+(i+1),color:colors[i],computer:isComputerSeat(i)}))} rolls={starterRolls} error={notice} disabled={creatingGame} onRoll={rollForStart} onStart={()=>{if(starterRolls.winner!==null)void startSession(starterRolls.winner);}} onClose={()=>{if(!creating.current)setStarterRolls(null);}}/>}{quickPurchase.dialog}<header className="topbar"><Link href="/" className="brand"><span className="brand-mark">♜</span><span>BURGUNDY <b>EXPANDED</b><small>THE ART OF BUILDING AN ESTATE</small></span></Link><div className="header-right">{!settings&&<GameSettings opacity={guidanceOpacity} pinned={pinnedGuidance} onPinned={setPinnedGuidance} vineyards={!!game.vineyards} turnSound={turnSound}/>}<Link className="outline-button" href="/online">2인 온라인 방</Link>{native&&<button className="outline-button" disabled={!saveReady} onClick={()=>{setPlayMode('hotseat');setShieldPreview(false);if(!hotseat){setNames(Array.from({length:4},(_,i)=>`플레이어 ${i+1}`));setColors(normalizeSeatColors(colors));}setSettings(true);}}>핫시트 — 한 기기에서 2~4인</button>}<span className="demo-tag">{hotseat?'핫시트 · 한 기기에서 번갈아 플레이':'부분 기본판 · 연습 공급'}</span><button className="outline-button" disabled={!!shieldLayout(game)} title={shieldLayout(game)?"방패 검증 모드는 공용 보드의 테이블 보기를 사용합니다.":undefined} onClick={() => setTableView(v => !v)}>{tableView ? "기존 디자인 보기" : "테이블 보기"}</button><button className="settings-button" disabled={!saveReady} aria-expanded={settings} onClick={() => setSettings(!settings)}>⚙ 게임 준비</button></div></header>
    <section className="intro"><div><div className="eyebrow">THE LOIRE VALLEY · 15TH CENTURY</div><h1>위대한 영지는, 작은 선택에서.</h1>{hotseat&&<div className="hotseat-turn" style={{borderColor:playerPaint(active).fill,color:playerPaint(active).ink}} role="status" aria-label="현재 핫시트 플레이어"><span style={{background:playerPaint(active).fill}}/>{game.status==='finished'?'게임 종료':game.status==='setup'?'시작 성 배치':'현재 차례'} · <strong>{active.name}</strong></div>}<p>{game.status==="setup"?"시작 성 타일을 배치할 위치를 선택하세요.":game.turn.stage === "round-setup" ? "라운드를 준비하고 있습니다." : game.status === "finished" ? "E단계까지 마쳤습니다. 최종 점수와 승자를 확인하세요." : game.turn.stage === "phase-end" ? "단계 수입과 필수 효과를 처리합니다." : `${active.name}의 차례 · 남은 주사위 ${dice.filter(d => !d.used).length}개`}</p></div><div className="round-display"><span>단계 · 라운드</span><strong>{game.turn.phase} · {game.turn.round}<em> / 5</em></strong></div></section>
    <details className="live-scope"><summary>기본판 연습 · 규칙 지원 범위와 공급 안내</summary>{hasShield(game,actorId,9)&&monasteryNumbers(game,active).includes(3)&&<p>사용자 확정 프로젝트 규칙: 방패9 판매 은화에 수도원3의 은화 1개를 추가합니다.</p>}<p>공식 전체 게임 준비는 아직 지원하지 않습니다. 공식 영지 {officialOptions.length}개 검증 완료 · {game.config.catalogId === "project:base-160-v1" ? "사용자 지정 가축 구성" : "공급 타일은 연습 구성"} · {game.config.marketRecipeId === "se:main:2" ? "사진 기준 2인 슬롯 · 프로젝트 타일 160개" : game.config.marketRecipeId ? "3·4인 공식 슬롯" : "자체 연습 슬롯"} · 시작 플레이어 선택 가능 · 진행·보기 설정 자동 저장.</p><p>{game.config.extensions.some(e=>e.id==="additional-hexes") ? "선택 추가 타일: 수도원27/28·기중기·하프물범 활성. " : ""}지원: 네 가지 행동·전체 기본 타일 효과·성/시청 연쇄·수도원1~26. A~E 진행과 최종 정산을 지원하며 2인은 사용자 지정 타일 구성으로 보충합니다.</p></details>
    {settings && <section className="settings-panel live-setup"><h2>게임 준비 · 설정</h2><AndroidVineyardSetting enabled={!!game.vineyards}/><DesignSetting/><FeedbackSettings/><TurnSoundSetting {...turnSound}/><GuidanceSetting pinned={pinnedGuidance} onChange={setPinnedGuidance}/><GuidanceOpacitySetting {...guidanceOpacity}/><details className="developer-settings"><summary>개발자 설정</summary>{vineyards&&<fieldset className="vineyard-options"><legend>품종 축소 (선택) · 최대 {count===2?2:count===3?1:0}종</legend>{GRAPES.map(g=><label key={g}><input type="checkbox" aria-label={`제외 포도 ${g}`} checked={excludedGrapes.slice(0,count===2?2:count===3?1:0).includes(g)} disabled={!excludedGrapes.includes(g)&&excludedGrapes.length>=(count===2?2:count===3?1:0)} onChange={e=>setExcludedGrapes(old=>e.target.checked?[...old,g]:old.filter(x=>x!==g))}/>{FRUIT_NAMES[g]}</label>)}</fieldset>}<label><input type="checkbox" checked={shieldPreview} onChange={e=>{setShieldPreview(e.target.checked);if(e.target.checked){setPlayMode("local");setShieldRules(false);}}}/> 방패 UI 검증 모드 (능력·유지비 미구현, 로컬 전용)</label></details>    <section className="live-scope" aria-label="저장과 게임 진행"><button className="outline-button" onClick={exportSave} disabled={!saveReady}>저장 파일 내보내기</button><label> 저장 파일 불러오기 <input aria-label="저장 파일 불러오기" type="file" accept=".json,application/json" disabled={!saveReady} onChange={async e => { const file = e.target.files?.[0]; e.target.value = ""; if (!file) return; try { if (file.size > 6_000_000) throw new Error("저장 파일은 6MB 이하여야 합니다."); const saved = parseSavedGame(await file.text()); await writeLocalSave(serializeSavedGame(saved),serializeTurnHistory(saved.game,saved.logs,restoreTurnHistory(saved.undo??null,saved.game,saved.logs))); restore(saved); setNotice("저장한 진행을 불러왔습니다."); } catch { setNotice("저장 파일을 불러오지 못했습니다. 현재 진행은 유지됩니다."); } }}/></label></section><label><input type="checkbox" aria-label="포도밭 확장" checked={vineyards} onChange={e=>setVineyards(e.target.checked)}/>포도밭 · 프로젝트 복원판 v0.1</label><label><input type="checkbox" aria-label="무역로 확장" checked={tradeRoutes} onChange={e=>setTradeRoutes(e.target.checked)}/>커스텀 무역로 · 직접 판매당1칸</label><label><input type="checkbox" aria-label="여관 확장" checked={inns} onChange={e=>setInns(e.target.checked)}/>여관 · 은화2 / 구역 크기+1</label><label><input type="checkbox" checked={draftEnabled} onChange={e=>{setDraftEnabled(e.target.checked);setBoardDraftReady(false);}}/>랜덤 후보2개 중 영지 선택</label>{draftEnabled&&<LocalBoardDraft count={count} ai={playMode} onBoards={boardsChosen}/>}<label><input type="checkbox" checked={shieldRules} onChange={e=>{setShieldRules(e.target.checked);if(e.target.checked){setShieldPreview(false);}}}/> 방패 확장 · 24종 능력·유지비·종료 점수 (로컬)</label><label><input type="checkbox" checked={additionalHexes} onChange={e=>setAdditionalHexes(e.target.checked)}/> 추가 타일 · 수도원27/28·기중기</label><label><input type="checkbox" checked={whiteCastles} onChange={e=>setWhiteCastles(e.target.checked)}/> 흰 성 8개 · 수도원29 (흰 주사위 추가 행동)</label><label>플레이 방식 <select aria-label="플레이 방식" disabled={shieldPreview} value={shieldPreview?"local":playMode} onChange={e=>{setPlayMode(e.target.value);if(e.target.value==="hotseat"&&!hotseat)setNames(Array.from({length:4},(_,i)=>`플레이어 ${i+1}`));}}>{(native||hotseat)&&<option value="hotseat">핫시트 · 한 기기에서 2~4인</option>}<option value="local">로컬 · 번갈아 플레이</option><option value="computer">일반 AI 상대</option><option value="demo">AI 시연 · 모두 자동</option></select></label><p>일반 AI는 프로젝트 자체 상대이며 공식 샤토마·솔로 규칙과 다릅니다.</p><label><input type="checkbox" aria-label="하프물범 확장" checked={geese} onChange={e=>setGeese(e.target.checked)}/> 하프물범 타일 (검은 뒷면 1개)</label><label><input type="checkbox" checked={borderPosts} onChange={e=>setBorderPosts(e.target.checked)}/> 기존 국경 초소 설정 보존 (23~30번 요새 줄은 자동 적용)</label><label>플레이어 수 <select aria-label="플레이어 수" value={count} onChange={e => { const next=Number(e.target.value); setCount(next); setHotseatComputerSeats(old=>{const seats=old.filter(i=>i<next);return seats.length===next?seats.slice(1):seats;}); setColors(normalizeSeatColors(colors)); setExcludedGrapes([]); setFirstSeat(s=>Math.min(s,Number(e.target.value)-1)); }}>{[2,3,4].map(n => <option key={n} value={n}>{n}명</option>)}</select></label>{playMode==='hotseat'?<p>핫시트 새 게임마다 독립된 무작위 시드로 전체 공급처를 준비합니다.</p>:<label>주사위 시드 <input maxLength={128} value={seed} onChange={e => setSeed(e.target.value)}/></label>}{names.slice(0, count).map((name, i) => <div className="setup-seat" key={i}><label>좌석 {i + 1} 이름 <input value={name} maxLength={30} onChange={e => setNames(old => old.map((n, j) => j === i ? e.target.value : n))}/></label><label>색상 <span className="seat-color-preview" aria-hidden="true" style={{background:PLAYER_PALETTE[colors[i]].fill}}/><select aria-label={`좌석 ${i+1} 색상`} value={colors[i]} onChange={e=>setColors(old=>normalizeSeatColors(old.map((c,j)=>j===i?e.target.value as PlayerColor:c)))}>{PLAYER_COLORS.map(c=><option disabled={colors.slice(0,count).some((other,j)=>j!==i&&other===c)} value={c} key={c}>{PLAYER_PALETTE[c].name}</option>)}</select></label>{playMode==="hotseat"&&<label>조작 <select aria-label={`좌석 ${i+1} 조작`} value={isComputerSeat(i)?"computer":"human"} onChange={e=>{const ai=e.target.value==="computer";setHotseatComputerSeats(old=>ai?[...old,i]:old.filter(seat=>seat!==i));}}><option value="human">사람</option><option value="computer" disabled={!isComputerSeat(i)&&hotseatComputerSeats.length>=count-1}>AI</option></select></label>}<label>영지 <select disabled={draftEnabled} aria-label={`좌석 ${i + 1} 영지 선택`} value={boardIds[i]} onChange={e => { setBoardIds(old => old.map((id, j) => j === i ? e.target.value : id)); }}><option value="">자체 제작 연습 영지 (비공식)</option>{officialOptions.length === 0 && <option disabled value="unavailable">공식 영지 · 검증된 데이터 없음</option>}{officialOptions.map(b => <option key={b.id} value={b.id}>영지 {b.officialNumber}{b.family === "base" ? " · 기본" : " · 추가 지형"}</option>)}</select></label></div>)}<StarterMethodSetting method={starterMethod} onChange={setStarterMethod}/>{starterMethod==="manual"&&<label>시작 플레이어 <select aria-label="시작 플레이어" value={firstSeat} onChange={e=>setFirstSeat(Number(e.target.value))}>{names.slice(0,count).map((name,i)=><option key={i} value={i}>{name}</option>)}</select></label>}<p>새 연습 시작은 현재 화면의 진행을 초기화합니다. 영지 1~30을 선택할 수 있습니다. 23~30번 영지의 요새 줄 보너스는 자동 적용됩니다. 11~18번의 선택적 같은 지형·성 연결 조건은 아직 미적용입니다.</p><button disabled={!saveReady||creatingGame||(draftEnabled&&!boardDraftReady)} onClick={newSession}>{playMode==="hotseat"?"핫시트 게임 시작":"새 연습 시작"}</button></section>}
    {computerPlayerIds.length>0 && <section className="live-scope computer-status" aria-label="일반 AI 상태"><strong>일반 AI · {computerPlayerIds.map(id=>game.players.find(p=>p.id===id)?.name).join(", ")}</strong><span>{game.status === "finished" ? "게임 종료 · 자동 진행 완료" : computerPaused ? "일시정지 · 수동 조작 가능" : computerTurn ? "생각하는 중…" : "사람의 차례"}</span><button className="outline-button" disabled={game.status === "finished"} onClick={()=>setComputerPaused(p=>!p)}>{computerPaused ? "AI 계속 진행" : "AI 일시정지"}</button></section>}
    <div className="live-view-controls"><button className="outline-button" onClick={()=>{const width=estateArea.current?.clientWidth??620;const columns=width>760?Math.min(2,game.players.length):1;setGlobalZoom(Math.max(.5,Math.min(2,(width/columns-30)/(620*(tableView?.58:1)))));setBoardZooms({});}}>화면 맞춤</button><small>Alt+드래그 이동 · Ctrl+휠 영지 확대</small><button className="outline-button" onClick={() => setFocus(!focus)}>{focus ? "전체 영지 모드로" : "현재 차례 중심 모드로"}</button><label>전체 배율 <input aria-label="전체 배율" type="range" min={50} max={200} value={Math.round(globalZoom * 100)} onChange={e => setGlobalZoom(Number(e.target.value) / 100)}/>{Math.round(globalZoom * 100)}%</label><button className="outline-button" onClick={() => { setGlobalZoom(1); setBoardZooms({}); }}>기본 배율 복원</button></div>

    {ending.ok&&ending.value.ended&&<><FinalScores scores={ending.value.scores} players={game.players} winners={ending.value.winnerIds}/>{hotseat&&<button className="outline-button" onClick={()=>{setPlayMode('hotseat');setSettings(true);document.querySelector('.settings-button')?.scrollIntoView({block:'start'});}}>새 핫시트 게임</button>}</>}
    {saveIssue&&<p role="alert" className="live-scope">자동 저장 실패: {saveIssue} · 저장 파일 내보내기로 진행을 보관하세요.</p>}
    {detailShield!==null&&<ShieldDetails status={shieldStatus(detailShield)} number={detailShield} active={!!shields?.effectsActive} onClose={()=>setDetailShield(null)}/>}
    {notice && <p role="status" className="direct-toast">{notice}</p>}
    {game.status!=="finished"&&<section className="direct-toolbar" aria-label="직접 게임 조작"><CurrentScores players={game.players} current={actorId} ledger={game.scoreLedger} shieldForecast={shieldSevenForecast(game)}/>
      <p className="action-guidance" role="status" aria-live="polite" aria-label="현재 행동 안내">{guidance}</p>{(choice.selected||choice.vine)&&!computerTurn&&<button className="outline-button" onClick={()=>setChoiceDraft(null)}>{choice.vine?"포도 타일 선택 취소":"다른 타일 선택"}</button>}
      <div className="turn-action-row" data-ship-goods={!!goodsGuide||undefined}><div className="direct-resources"><strong className="current-turn-name" style={{color:playerPaint(active).ink}}><span style={{background:playerPaint(active).fill}}/>{active.name}</strong><div className="direct-dice" aria-busy={!!diceRoll.roll}>{shownDice(dice,diceRoll.roll).map((d,i)=><button key={d.id} data-motion-piece={`die:${active.id}:${i}`} data-motion-owner={active.id} aria-label={`행동 주사위 ${i+1} 눈 ${d.value}${d.used?" 사용됨":""}`} aria-pressed={dieIndex===i} disabled={!!diceRoll.roll||computerTurn||!!choice.vine||d.used||game.turn.stage!=="player-turn"||!!game.turn.pendingChoice&&!isCastleAction(game)} onClick={()=>selectDie(i)}><DieFace value={d.value} index={i} rolling={!!diceRoll.roll&&(diceRoll.roll.kind==="round"||i===2)}/></button>)}</div>{!computerTurn&&(roundRoll||diceRoll.roll?.kind==="round")&&<button className="outline-button" disabled={!roundRoll||!!diceRoll.roll||settings||!saveReady||saveBlocked} onClick={()=>{if(roundRoll)run(roundRoll);}}>주사위 굴리기</button>}<button className="direct-worker" aria-label="일꾼 자원" disabled={!workersAction} onClick={()=>activate(workersAction)}><span data-motion-piece={`resource:${active.id}:worker`} data-motion-owner={active.id}><ResourceIcon type="worker"/></span> <strong aria-label="현재 일꾼">{active.workers}</strong>{workersAction&&<small>+{monasteryNumbers(game,active).includes(14)?4:2}</small>}</button><span><span data-motion-piece={`resource:${active.id}:silver`} data-motion-owner={active.id}><ResourceIcon type="silver"/></span> <b aria-label="현재 은화">{active.silver}</b></span>{(selectedTileId||selectedShield||selectedVineTileId)&&<button aria-label="선택 취소" onClick={()=>{setSelectedTileId(null);setSelectedVineTileId(null);setSelectedShieldSlot(null);setConfirmation(null);}}>×</button>}<details className="direct-special" open><summary aria-label="추가 행동" title="추가 행동">⋯</summary><label className="tile-help-touch-purchase"><input type="checkbox" aria-label="보드에서 은화 구매 선택" checked={purchaseMode} disabled={!!choice.vine||!purchaseMode&&!canPurchase} onChange={e=>{setPurchaseMode(e.target.checked);setSpecialMode(false);setDieIndex(-1);}}/>은화 구매</label><label><input type="checkbox" aria-label="수도원6 일꾼 구매" checked={specialMode} disabled={computerTurn||!canMonasteryPurchase} onChange={e=>{setSpecialMode(e.target.checked);setPurchaseMode(false);setDieIndex(-1);}}/>수도원6 · 일꾼2 구매</label>{purchaseBlocked(game,actorId)&&<small role="status">이번 턴의 타일 구매 기회를 이미 사용했습니다.</small>}{hasMonasterySix&&!purchaseBlocked(game,actorId)&&!canMonasteryPurchase&&<small>일꾼 2개, 번호 공급처의 남은 타일과 저장고 조건을 확인하세요.</small>}</details></div>
      {goodsGuide&&<ShipGoodsGuide guide={goodsGuide}/>}
      <div className="turn-effect-tools" aria-label="사용 가능한 효과">{monasteryNumbers(game,active).includes(28)&&<button disabled={!permitted({type:"buy-workers",playerId:actorId})} onClick={()=>run({type:"buy-workers",playerId:actorId})}>수도원28 · 은화1 → 일꾼2</button>}{!computerTurn&&!choice.vine&&<CustomBoardActions pick={customPick} onPick={setCustomPick} options={customOptions} players={game.players} tiles={game.tiles} actor={active} revision={game.revision} onAction={activate} reserveMode={custom?.mode==="reserve"} onReserve={open=>setCustomDraft(open?{revision:game.revision,mode:"reserve",cellId:""}:null)} recolorMode={custom?.mode==="recolor"} onRecolor={open=>setCustomDraft(open?{revision:game.revision,mode:"recolor",cellId:""}:null)} cellId={custom?.cellId??""} onCell={cellId=>setCustomDraft(cellId?{revision:game.revision,mode:"recolor",cellId}:null)} tileName={titleFor}/>}{shields?.effectsActive && <div className="shield-rule-tools">

          {shields.mounted.filter(m=>m.shieldNumber===6).map(m=><div key={m.shieldNumber}><strong>{game.players.find(p=>p.id===m.playerId)?.name} · 방패6</strong>{shields.rules!.monasteryTarget?<p>수도원 공유 대상: {game.players.find(p=>p.id===shields.rules!.monasteryTarget)?.name} · 상대 수도원27 제외</p>:<><label>수도원 공유 대상 <select aria-label="방패6 수도원 공유 대상" value={shieldTarget} onChange={e=>setShieldTarget(e.target.value)}><option value="">플레이어 선택</option>{game.players.filter(p=>p.id!==m.playerId).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label><button className="outline-button" disabled={!shieldTarget||!permitted({type:"extension",extensionId:"shields",command:"choose-monastery-target",playerId:m.playerId,payload:{targetPlayerId:shieldTarget}})} onClick={()=>run({type:"extension",extensionId:"shields",command:"choose-monastery-target",playerId:m.playerId,payload:{targetPlayerId:shieldTarget}})}>방패6 대상 확정 (변경 불가)</button></>}</div>)}
          {hasShield(game,actorId,16)&&<ShieldDieChange status={shieldStatus(16,actorId)} dice={dice} player={active} actions={computerTurn?[]:actions} onAction={run}/>}
          <ShieldExtraDie status={shieldStatus(22,actorId)} actions={actions} disabled={computerTurn||!!choice.selected||!!choice.vine} onAction={run}/>
          {freeShield&&<button aria-pressed={!pairId} disabled={computerTurn} onClick={()=>selectShieldDie("")}>방패11 · 보상만 사용</button>}
          {!computerTurn&&pairIds.length>0&&<ShieldPairDice dice={dice} player={active} ids={pairIds} selected={pairId} onSelect={selectShieldDie}/>}
        </div>}<div className="turn-effect-choices" role="region" aria-label="타일 효과 선택">{isShieldUpkeep(fallbackChoices)?<ShieldUpkeep key={game.turn.pendingChoice!.id} options={fallbackChoices} disabled={computerTurn} onChoose={optionId=>activate({type:"resolve-choice",playerId:actorId,choiceId:game.turn.pendingChoice!.id,optionId})}/>:fallbackChoices.map(o=><button key={o.id} className="outline-button" disabled={computerTurn} onClick={()=>activate({type:"resolve-choice",playerId:actorId,choiceId:game.turn.pendingChoice!.id,optionId:o.id})}><RewardChoiceLabel depots={game.market.numberedDepots} id={o.id} label={o.label}/></button>)}</div></div>
      {hotseat&&game.status==="setup"?<div className="starting-castle-confirm" role="region" aria-label="시작 성 배치 확인">{startingPreview?<><p>{active.name}의 시작 성 위치를 확인한 뒤 확정하세요.</p><button onClick={()=>setStartingPreview(null)}>위치 다시 선택</button><button onClick={()=>run({type:"place-starting-castle",playerId:actorId,cellId:startingPreview.cellId})}>확정 및 턴 종료</button></>:<p>시작 성을 배치할 칸을 선택하세요.</p>}</div>:<TurnControls state={game} undoReason={undoReason} stepReason={stepReason} endReason={endReason} onUndo={()=>restoreTurn("turn")} onStep={()=>restoreTurn("action")} onEnd={()=>run({type:"end-turn",playerId:actorId})}/>}</div></section>}

    <ShieldDicePair actions={allShieldCandidates} dice={dice} selected={shieldDicePair} onSelect={setShieldDicePair}/>
    {confirmation&&<section role="alertdialog" aria-label={choice.vine?"포도 폐기 확인":"교체 확인"} className="direct-confirm"><p>{choice.vine?"선택한 보관 타일을 폐기하고 포도 타일을 가져옵니다.":"기존 타일이 영구 제거됩니다. 교체하시겠습니까?"}</p><button onClick={()=>run(confirmation)}>교체 확정</button><button onClick={()=>choice.vine?setChoiceDraft({...choice.vine,discardIds:[]}):setConfirmation(null)}>취소</button></section>}
    <div className="game-layout">
      {shields && <section className="shield-action-tools" aria-label="방패 배치 검증">
        {die&&!selectedShield&&![...shieldOptions.values()].some(a=>a.length>0)&&<p role="status">{!active.duchy.cells.some(c=>c.tileId&&game.tiles[c.tileId]?.type==="castle")?"방패를 장착할 자신의 성 타일이 없습니다.":dice.filter(d=>!d.used).length<2?"방패 획득에는 사용하지 않은 주사위 두 개가 필요합니다.":"현재 획득 가능한 방패가 없습니다. 일꾼 비용과 필수 선택을 확인하세요."}</p>}
        {selectedShield && <p role="status">{selectedShield.shieldNumber!>=19&&<ShieldThumbnail number={selectedShield.shieldNumber!}/>} {shieldLabel(selectedShield.shieldNumber!)} · 장착할 성을 누르세요 · {costLabel(shieldCandidates[0]??bonusShields.find(a=>boardTarget(game,a).shield?.slotId===selectedShield.id)??null)}</p>}

      </section>}
      <BoardSupplyLayout zoom={commonZoom} onZoom={setCommonZoom} supply={game.vineyards&&<VineyardSupply costFor={a=>directCost(game,a)} purchaseAllowed={!game.turn.pendingChoice||purchaseMode} v={game.vineyards} actions={!computerTurn?actions.filter(a=>!die||!isCastleAction(game)||a.type!=="resolve-choice"):[]} intentFor={a=>boardTarget(game,a).intent} dieId={die?.id} onAction={activate}/>}>{(displayZoom,onDisplayZoom,tools)=><CommonBoard shields={shields} costFor={a=>directCost(game,a)} shieldSelection={{slotId:selectedShieldSlot,onSelect:id=>{if(!computerTurn&&(die&&shieldOptions.get(id)?.length||bonusShields.some(a=>boardTarget(game,a).shield?.slotId===id))){setSelectedShieldSlot(selectedShieldSlot===id?null:id);setSelectedTileId(null);}},cost:id=>die&&!computerTurn?shieldOptions.get(id)?.[0]??null:bonusShields.find(a=>boardTarget(game,a).shield?.slotId===id)??null}} game={{...game,market:{...game.market,revealedGoods:publicPhaseGoods(game)}}} quickPurchase selectedTileId={choice.selected??quickPurchase.selected??selectedTileId} onSelect={selectSupply} titleFor={titleFor} zoom={displayZoom} onZoom={onDisplayZoom} tools={tools} showCosts={!!die||specialMode||pairIds.length>0||freeShield} actionFor={supplyAction} goodsGuide={goodsGuide} goodsDepot={selectingGoods} goodsOptions={depot=>!computerTurn&&!choice.vine?boardOptions.flatMap(({action,target:{goods}})=>goods?.depot===depot?[{action,goodsIds:goods.goodsIds}]:[]):[]} onGoods={activate} onGoodsSelecting={setSelectingGoods}/>}</BoardSupplyLayout>
      <div className="live-estates" ref={estateArea}>{boards.map(renderBoard)}</div>


    </div>
    <details className="panel compact-log action-log-panel"><summary>행동과 점수 기록 · {logs.length}개</summary><div className="logs live-logs">{logs.map((message,i)=><p key={i}><ActionLog record={message} tiles={game.tiles} players={game.players} showPlayerMarker={hotseat}/></p>)}</div></details>
    <DiscardedTiles history={game.discardedTiles} tiles={game.tiles}/>
    <TileEncyclopedia/>
    <footer><span>♜ BURGUNDY EXPANDED</span><p>자체 SVG · 연습 공급 · 공식 기본판 전체 게임 미완성</p><span>모든 행동은 규칙 검사 후 실행됩니다.</span></footer>
  </main>;
}
