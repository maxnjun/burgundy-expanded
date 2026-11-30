import {playerPaint} from "../game/player-colors";
import type {ScoreBreakdown,PlayerState} from "../game/types";
import {scoreRows} from "../game/score-summary";
import {ShieldThumbnail} from "./shield-art";
import {TileArt} from "./tile-art";

function ScoreArtwork({id}:{id:string}){
 if(id==="region-refund")return <TileArt className="inline-tile-art" tile={{id:"score:monastery-31",type:"monastery",number:31,back:"black"}} width={24} height={28}/>;
 const shield=Number(id.match(/:shield-(19|2[0-4])$/)?.[1]);
 return shield>0?<ShieldThumbnail number={shield}/>:null;
}
export function FinalScores({scores,players,winners=[]}:{scores:readonly ScoreBreakdown[];players:readonly (Pick<PlayerState,"id"|"name"> & Partial<Pick<PlayerState,"color"|"seat">>)[];winners?:readonly string[]}){
 return <section className="panel score-settlement" aria-label="게임 결과"><h2>게임 종료 · 최종 정산{winners.length?` · ${winners.map(id=>players.find(p=>p.id===id)?.name).join(", ")} 승리`:""}</h2><p>게임 중 누적 점수와 종료 추가 점수를 구분한 엔진의 최종 결과입니다.</p><div className="score-tables">{scores.map(score=>{const rows=scoreRows(score);return <article key={score.playerId} data-score-player={score.playerId}><h3 style={{color:playerPaint(players.find(p=>p.id===score.playerId)??{}).ink}}>{players.find(p=>p.id===score.playerId)?.name}</h3><table><tbody><tr className="score-section"><th colSpan={2}>게임 중 누적</th></tr>{rows.earned.map(row=><tr key={row.id}><th scope="row"><ScoreArtwork id={row.id}/>{row.label}</th><td data-row-score={row.points}>{row.points}</td></tr>)}<tr className="score-subtotal"><th>누적 소계</th><td>{score.earnedTotal}</td></tr><tr className="score-section"><th colSpan={2}>게임 종료 추가</th></tr>{rows.final.map(row=><tr key={row.id}><th scope="row"><ScoreArtwork id={row.id}/>{row.label}</th><td data-row-score={row.points}>{row.points}</td></tr>)}<tr className="score-subtotal"><th>종료 추가 소계</th><td>{score.finalAdditionsTotal}</td></tr></tbody><tfoot><tr><th>최종 합계</th><td data-score-total={score.total} data-motion-piece={`score:${score.playerId}`} data-motion-owner={score.playerId}>{score.total}점</td></tr></tfoot></table></article>;})}</div></section>;
}
