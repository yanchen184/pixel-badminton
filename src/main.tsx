import { createRoot } from 'react-dom/client';
import { App } from './ui/App';

// No StrictMode: it double-mounts effects, which boots Phaser twice and leaves
// the surviving game's RAF loop wedged (delta stays 0, sim never ticks). Phaser
// owns an imperative WebGL context, so a single deterministic mount is correct.
createRoot(document.getElementById('root')!).render(<App />);
