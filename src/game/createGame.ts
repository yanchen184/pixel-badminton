import Phaser from 'phaser';
import { MatchScene, type MatchConfig } from './scenes/MatchScene';

export const GAME_WIDTH = 1280;
export const GAME_HEIGHT = 720;

/** Boot a Phaser game mounted into `parent`, starting the match scene. */
export function createGame(parent: HTMLElement, cfg: MatchConfig): Phaser.Game {
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    width: GAME_WIDTH,
    height: GAME_HEIGHT,
    backgroundColor: '#1a1830', // deep night-blue base, matching the Kairo target arena
    pixelArt: true,
    scale: {
      mode: Phaser.Scale.FIT,
      autoCenter: Phaser.Scale.CENTER_BOTH,
    },
    scene: [MatchScene],
  });
  game.scene.start('match', cfg);
  if (import.meta.env.DEV) {
    (window as unknown as { __game: Phaser.Game }).__game = game;
  }
  return game;
}
