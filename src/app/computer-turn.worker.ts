import {chooseComputerAction} from '../game/computer';
import type {GameState} from '../game/types';

self.addEventListener('message', (event: MessageEvent<{game:GameState;playerId:string}>) => {
  const {game,playerId}=event.data;
  self.postMessage(chooseComputerAction(game,playerId));
});
