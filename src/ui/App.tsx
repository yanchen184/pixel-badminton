import { useState } from 'react';
import type { Difficulty } from '@/game/input/AIInput';
import type { MatchConfig } from './GameView';
import { GameView } from './GameView';

type Screen = 'menu' | 'howto' | 'difficulty' | 'match';

export function App() {
  const [screen, setScreen] = useState<Screen>('menu');
  const [difficulty, setDifficulty] = useState<Difficulty>('medium');

  const startMatch = (d: Difficulty) => {
    setDifficulty(d);
    setScreen('match');
  };

  if (screen === 'menu') {
    return (
      <Center>
        <h1 style={{ fontSize: 48, margin: 0 }}>🏸 Pixel Badminton</h1>
        <p style={{ color: '#aaa' }}>像素羽球 · 挑戰電腦對手</p>
        <button style={bigBtn} onClick={() => setScreen('howto')}>開始遊戲</button>
        <button style={ghostBtn} onClick={() => setScreen('howto')}>怎麼玩？</button>
      </Center>
    );
  }

  if (screen === 'howto') {
    return <HowTo onContinue={() => setScreen('difficulty')} onBack={() => setScreen('menu')} />;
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
        <div style={{ display: 'flex', gap: 12 }}>
          <button style={ghostBtn} onClick={() => setScreen('howto')}>怎麼玩？</button>
          <button style={ghostBtn} onClick={() => setScreen('menu')}>← 返回</button>
        </div>
      </Center>
    );
  }

  // match
  const config: MatchConfig = { difficulty };
  return <GameView config={config} onExit={() => setScreen('menu')} />;
}

function Center({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 20 }}>
      {children}
    </div>
  );
}

/**
 * How-to-play screen. Every line here mirrors the real key map in
 * game/input/LocalInput.ts — if controls change there, update this too. The single
 * thing players miss without a tutorial: the DIRECTION you hold when you swing picks
 * the shot, and you HOLD the swing key to charge then RELEASE to hit.
 */
interface HowToProps {
  onContinue: () => void;
  onBack: () => void;
}

function HowTo({ onContinue, onBack }: HowToProps) {
  return (
    <div style={howtoWrap}>
      <h1 style={{ fontSize: 30, margin: '0 0 4px' }}>怎麼玩 🏸</h1>
      <p style={{ color: '#aaa', margin: 0, fontSize: 14 }}>
        你在下方場區，把球打到對手場內落地就得分。先得 11 分獲勝。
      </p>

      <Section title="移動">
        <Row k="W A S D ／ 方向鍵" v="跑位。先跑到球的落點圈附近，球才打得到。" />
        <Row k="手機" v="左下角搖桿移動，右下角按鈕揮拍／魚躍。" />
      </Section>

      <Section title="揮拍（最重要）">
        <Row k="長按 空白鍵 ／ J" v="蓄力 — 按住把力量條充滿，放開才擊球。" />
        <Row k="放開的「時機」" v="球落到擊球高度的瞬間放開 = Perfect，最快最準。早放/晚放會變弱球。" />
      </Section>

      <Section title="球路 = 揮拍時按的方向">
        <Row k="按↑ 揮拍" v="殺球 — 高球往下扣殺，最快。" />
        <Row k="按↓ 揮拍" v="吊球 — 輕放過網，貼網落地。" />
        <Row k="按←或→ 揮拍" v="平抽 — 貼身快速平球。" />
        <Row k="不按方向 揮拍" v="高遠球 — 安全的深球（預設）。" />
      </Section>

      <Section title="魚躍救球">
        <Row k="K ／ Shift" v="撲救 — 飛撲擴大接球範圍，救遠球。但撲完會倒地、爬起來前不能動，耗體力。" />
      </Section>

      <div style={{ display: 'flex', gap: 12, marginTop: 8 }}>
        <button style={bigBtn} onClick={onContinue}>知道了，選難度 →</button>
        <button style={ghostBtn} onClick={onBack}>← 返回</button>
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div style={{ width: '100%', maxWidth: 560 }}>
      <div style={{ fontSize: 15, fontWeight: 700, color: '#7da0ff', margin: '10px 0 6px' }}>{title}</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>{children}</div>
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div style={{ display: 'flex', gap: 12, fontSize: 14, lineHeight: 1.4 }}>
      <span style={{ flex: '0 0 150px', color: '#ffd479', fontWeight: 600 }}>{k}</span>
      <span style={{ color: '#ddd' }}>{v}</span>
    </div>
  );
}

const howtoWrap: React.CSSProperties = {
  height: '100%',
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 6,
  padding: 24,
  boxSizing: 'border-box',
  overflowY: 'auto',
};

const DIFF_LABEL: Record<Difficulty, string> = { easy: '簡單', medium: '中等', hard: '困難' };
const bigBtn: React.CSSProperties = { padding: '16px 40px', fontSize: 22, fontWeight: 700, background: '#4a6ad0', color: '#fff', border: 'none', borderRadius: 12, cursor: 'pointer' };
const ghostBtn: React.CSSProperties = { padding: '10px 20px', background: 'transparent', color: '#aaa', border: '1px solid #555', borderRadius: 8, cursor: 'pointer' };
const diffStyle: Record<Difficulty, React.CSSProperties> = {
  easy: { background: '#36a06a' },
  medium: { background: '#c0922b' },
  hard: { background: '#c0392b' },
};
