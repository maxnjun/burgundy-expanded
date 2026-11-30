import {playerPaint} from '../game/player-colors';
import {SHIELD_SEVEN_BONUS_LABEL,shieldSevenBonusPoints} from '../game/shields';
import type {PlayerState,ScoreEntry} from '../game/types';
import {finalResourceRule} from '../game/score-summary';
export function CurrentScores({players,current,online=false,ledger,shieldForecast,forecast}:{players:readonly PlayerState[];current:string;online?:boolean;ledger?:Readonly<Record<string,readonly ScoreEntry[]>>;shieldForecast?:{playerId:string;total:number};forecast?:Readonly<Record<string,number>>}){
 const refunds=players.flatMap(p=>(ledger?.[p.id]??[]).filter(e=>e.category==='region-refund').map(e=>({p,e})));
 return <div className="current-scores" role="region" aria-label="현재 누적 점수">{players.map(p=><span key={p.id} data-score-player={p.id} data-motion-piece={`score:${p.id}`} data-motion-owner={p.id} style={{borderColor:playerPaint(p).fill}}>{online?(p.id===current?'내 점수':'상대 점수'):p.id===current?'현재':''} {p.name} <strong>{p.victoryPoints}점</strong>{shieldForecast?.playerId===p.id?<small title={SHIELD_SEVEN_BONUS_LABEL}> · 예상 최종 {shieldForecast.total}점 (7번 방패 +{shieldSevenBonusPoints(p)}점)</small>:
 forecast?.[p.id]!==undefined&&<small title={finalResourceRule}> · 예상 최종 {forecast[p.id]}점</small>}</span>)}
  {!!refunds.length&&<details><summary>수도원 31번 지역 점수 반납 내역</summary><ul>{refunds.map(({p,e})=><li key={`${p.id}:${e.id}`}>{p.name} · {e.regionId} · {e.points}점</li>)}</ul></details>}
 </div>;
}
