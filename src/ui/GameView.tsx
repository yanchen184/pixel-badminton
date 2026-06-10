import { useEffect, useRef } from 'react';
import type Phaser from 'phaser';
import { createGame } from '@/game/createGame';
import type { MatchConfig } from '@/game/scenes/MatchScene';
import type { MatchScene } from '@/game/scenes/MatchScene';
import { Hud } from './Hud';
import { Controls, disposeControls } from './Controls';

export function GameView({ config, onExit }: { config: MatchConfig; onExit: () => void }) {
  const mountRef = useRef<HTMLDivElement>(null);
  const gameRef = useRef<Phaser.Game | null>(null);

  useEffect(() => {
    if (!mountRef.current) return;
    const game = createGame(mountRef.current, config);
    gameRef.current = game;
    return () => {
      game.destroy(true);
      gameRef.current = null;
      disposeControls();
    };
    // config is set once per match entry; restart is handled via the scene.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const restart = () => {
    const scene = gameRef.current?.scene.getScene('match') as MatchScene | undefined;
    scene?.restart();
  };

  return (
    <div style={{ position: 'relative', width: '100%', height: '100%' }}>
      <div ref={mountRef} style={{ width: '100%', height: '100%' }} />
      <Controls />
      <Hud onExit={onExit} onRestart={restart} />
    </div>
  );
}
