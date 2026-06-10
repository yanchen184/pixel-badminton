import { useEffect, useState } from 'react';
import type { CourtManifest } from '@/data/court';
import { loadCourt } from '@/data/court';
import type { Difficulty } from '@/game/input/AIInput';
import type { MatchConfig } from '@/game/scenes/MatchScene';
import { GameView } from './GameView';

type Screen = 'loading' | 'menu' | 'difficulty' | 'match';

export function App() {
  const [screen, setScreen] = useState<Screen>('loading');
  const [court, setCourt] = useState<CourtManifest | null>(null);
  const [difficulty, setDifficulty] = useState<Difficulty>('medium');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const crt = await loadCourt('main');
        setCourt(crt);
        setScreen('menu');
      } catch (e) {
        setError(String(e));
      }
    })();
  }, []);

  const startMatch = (d: Difficulty) => {
    setDifficulty(d);
    setScreen('match');
  };

  if (error) return <Center><p style={{ color: '#f88' }}>載入失敗：{error}</p></Center>;
  if (screen === 'loading' || !court) return <Center><p>載入中…</p></Center>;

  if (screen === 'menu') {
    return (
      <Center>
        <h1 style={{ fontSize: 48, margin: 0 }}>🏸 Pixel Badminton</h1>
        <p style={{ color: '#aaa' }}>像素羽球 · 挑戰電腦對手</p>
        <button style={bigBtn} onClick={() => setScreen('difficulty')}>開始遊戲</button>
      </Center>
    );
  }

  if (screen === 'difficulty') {
    return (
      <Center>
        <h1 style={{ fontSize: 32 }}>選擇難度</h1>
        <div style={{ display: 'flex', gap: 16 }}>
          {(['easy', 'medium', 'hard'] as Difficulty[]).map((d) => (
            <button key={d} style={{ ...bigBtn, ...diffStyle[d] }} onClick={() => startMatch(d)}>
              {DIFF_LABEL[d]}
            </button>
          ))}
        </div>
        <button style={ghostBtn} onClick={() => setScreen('menu')}>← 返回</button>
      </Center>
    );
  }

  // match
  const config: MatchConfig = { court, difficulty };
  return <GameView config={config} onExit={() => setScreen('menu')} />;
}

function Center({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 20 }}>
      {children}
    </div>
  );
}

const DIFF_LABEL: Record<Difficulty, string> = { easy: '簡單', medium: '中等', hard: '困難' };
const bigBtn: React.CSSProperties = { padding: '16px 40px', fontSize: 22, fontWeight: 700, background: '#4a6ad0', color: '#fff', border: 'none', borderRadius: 12, cursor: 'pointer' };
const ghostBtn: React.CSSProperties = { padding: '10px 20px', background: 'transparent', color: '#aaa', border: '1px solid #555', borderRadius: 8, cursor: 'pointer' };
const diffStyle: Record<Difficulty, React.CSSProperties> = {
  easy: { background: '#36a06a' },
  medium: { background: '#c0922b' },
  hard: { background: '#c0392b' },
};
