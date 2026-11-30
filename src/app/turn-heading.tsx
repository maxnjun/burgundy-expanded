import {playerPaint} from "../game/player-colors";
import type {Phase,PlayerState} from "../game/types";

export function TurnHeading({phase,round,player}:{phase:Phase;round:number;player?:PlayerState}){
 return <h2 className="turn-heading">{phase}페이즈 {round}라운드 {player&&<span style={{color:playerPaint(player).ink}}>{player.name}</span>}</h2>;
}
