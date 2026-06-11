# Pixel Badminton — 可重建規格書

> **這份文件的目標：拿到它的人，不看現有原始碼也能把這個專案重寫出來。** 每個數字都對齊 `src/` 實際實作（非設計願望值）；改了 code 就要回來改這份。
>
> **現況（2026-06-11）**：可玩的 **Canvas 2D greybox**（純幾何、零美術素材）。羽球物理、打擊手感、3 難度 AI、完整對打計分、人類對戰 AI 全部跑通。`vitest` 21/21 綠燈、`tsc -b` 乾淨。
>
> **產品目標**：上 Steam 的羽球對戰遊戲。當前路線 = **先把「手感 / 機制」用無皮方塊調對，貼皮延後**（美術 pipeline 收進 §11 附錄）。
>
> 專案根：`/Users/yanchen/workspace/boardgame/pixel-badminton/`

---

## 0. 設計支柱（為什麼這樣做，不只是做了什麼）

舊版（Phaser 側視 + 固定速度拋物線）被否決的根因：**球軌跡假、對打不成立、手感平**。重做圍繞四根支柱：

1. **邏輯 3 軸、渲染 2 軸分離**。Sim 在乾淨的 3D 矩形球場算（`x` 橫向、`y` 縱深、`z` 離地高度），渲染層才把 (x,y,z) 投影成螢幕梯形。z 軸是命門——沒有它，殺球 / 高遠 / 切球無法區分（全是同一條平面線）。
2. **真實羽球減速弧線**。羽球離拍快、空氣阻力讓水平速度每 tick 衰減（`SHUTTLE_DRAG`），重力不衰減 → 球「衝出去再陡降」，這是羽球的招牌手感，固定速度拋物線完全沒有。
3. **打擊手感三件套**：timing 視窗（perfect/good/early/late/miss）+ hit-stop（命中瞬間全 sim 凍結幾幀，給「重量」）+ 蓄力（hold 揮拍鍵累積額外力量）。這三個都活在純 sim 裡，所以能在沒有渲染器時就用單元測試斷言。
4. **決定性純函數 sim**：`step(state, inA, inB)` 固定 60Hz、無 `Math.random` / `Date`、不可變 state。這是 Phase 2 netcode 的地基——同 seed + 同 input 序列 → 逐幀完全一致。

**驗收標準**：不是「畫面有東西」（handshake），是 round-trip——AI 對 AI 自打一局能維持多拍來回（平均約 10 拍、有競爭比分），人類進去能跟 AI 打完一局有分數。

---

## 1. 技術棧

| 項目 | 選擇 | 備註 |
|---|---|---|
| 語言 | TypeScript 5.6 | strict |
| 框架 | React 18 | 只負責選單 / HUD overlay，**不碰遊戲迴圈** |
| 建置 | Vite 5 | dev server + build |
| 渲染 | **Canvas 2D**（原生 `getContext('2d')`） | 無遊戲引擎、無 Phaser |
| 單元測試 | Vitest 2 | sim 純函數可完整覆蓋 |
| E2E | Playwright 1.48 | 選單→難度→對戰→計分 round-trip |
| 部署 | Firebase Hosting（GitHub Actions auto-deploy on push master） | `firebase.json` |

**runtime 相依只有 `react` + `react-dom`**。Phaser 與 zod 已移除（greybox 不需引擎、邊界驗證在 sim 內以閾值測試取代）。

`package.json` scripts：`dev` / `build`（`tsc -b && vite build`）/ `typecheck`（`tsc -b --noEmit`）/ `test`（`vitest run`）/ `e2e`（`playwright test`）。

---

## 2. 座標系（**最容易搞混，先寫死**）

### 2.1 Sim 邏輯空間（`src/data/gameState.ts`）

矩形球場，三軸：

```
x ∈ [0, COURT.width]   左 → 右（橫越網）
y ∈ [0, COURT.depth]   遠 → 近（遠端底線 0 → 近端底線 depth）
z（僅羽球）             離地高度，+ 為上
```

- `COURT = { width: 1000, depth: 600 }`
- `NET_Y = COURT.depth / 2 = 300`：網橫跨整個 y=300 那條線。
- **side 0（近端、玩家）擁有 `y > NET_Y`；side 1（遠端、AI）擁有 `y < NET_Y`。**
- 落地 = `shuttle.z <= 0`（不是某條地板 y 線）。
- 過網 = `shuttle.pos.y` 在某一 tick 跨越 `NET_Y` 時，檢查 `z >= NET_HEIGHT(70)`，否則掛網。

> **任何把 `pos.y` 當成「高度」的程式碼 = bug。** 高度只在 `shuttle.z`。玩家 `pos` 永遠是場地平面 (x,y)，沒有高度。

### 2.2 渲染投影（`src/game/court/projection.ts`）

Sim 軸 → 螢幕的對應**刻意跟直覺相反**，要看清楚（投影層為了畫面佈局把軸轉了向）：

| sim 軸 | 螢幕軸 | 說明 |
|---|---|---|
| 邏輯 `x`（0→width，橫越網方向） | 螢幕 **上→下**（depth），上窄下寬 | 梯形透視的縱深 |
| 邏輯 `y`（0→depth，遠近方向） | 螢幕 **左↔右**：`NET_Y`=畫面中央，`y<NET` 在左、`y>NET` 在右 | 網在畫面中央垂直站立 |
| 邏輯 `z`（高度） | 螢幕 y 抬高 `z * HEIGHT_LIFT(0.9)` | 越高離地畫得越上面 |

梯形錨點 `DEFAULT_PROJECTION`：`farY:250`（頂、遠底線）、`nearY:660`（底、近底線）、`farHalf:230`（頂半寬，窄）、`nearHalf:430`（底半寬，寬）、`centerX:640`（畫面中央，網所在）。

`makeProjector()` 回傳 `toScreen(p, height)` 與 `depthScale(x)`（近大遠小的 sprite 縮放，頂部 = `farHalf/nearHalf` 比例，往底部線性放大到 1）。

渲染 canvas 邏輯尺寸 `GAME_WIDTH=1280 × GAME_HEIGHT=720`。

---

## 3. 核心資料模型（`src/data/gameState.ts`）

全部不可變；`step` 產生新 state，不改舊的。

```ts
type Vec2 = { x: number; y: number };
type Side = 0 | 1;                          // 0=近(玩家)  1=遠(AI)
type Facing4 = 'down' | 'up' | 'left' | 'right';
type SwingQuality = 'perfect' | 'good' | 'early' | 'late' | 'miss';
type RallyPhase = 'serve' | 'rally' | 'point';

type PlayerState = {
  pos: Vec2; vel: Vec2;
  swingCooldown: number;     // 揮拍後冷卻幀；0=可揮
  stamina: number;           // 0..STAMINA_MAX
  facing: Facing4;
  lastStroke: StrokeId | null;
  justHit: boolean;          // 僅命中那一 tick 為 true（驅動 FX）
  diveFrames: number;        // 魚躍進行中剩餘幀
  diveDir: Vec2;
  diveRecovery: number;      // 魚躍後趴地鎖定幀
  lastQuality: SwingQuality | null;
  chargeFrames: number;      // 蓄力已累積幀 0..CHARGE_FULL
};

type ShuttleState = {
  pos: Vec2; z: number;      // 場地平面 + 高度
  vel: Vec2; vz: number;     // 平面速度 + 垂直速度
  lastHitBy: Side | null;
  inPlay: boolean;
  landing: Vec2 | null;      // 預測落點（渲染畫縮圈用）
  landingEta: number;        // 距落點幀數
};

type GameState = {
  frame: number;
  p1: PlayerState; p2: PlayerState;
  shuttle: ShuttleState;
  scores: [number, number];
  phase: RallyPhase;
  server: Side;
  phaseTimer: number;
  winner: Side | null;
  hitstop: number;           // >0 時全 sim 凍結
  momentum: number;          // AI 橡皮筋計數，clamp [-MOMENTUM_MAX, MOMENTUM_MAX]
};
```

### 3.1 常數表（全部來自 `gameState.ts`，重建時照抄）

| 常數 | 值 | 意義 |
|---|---|---|
| `COURT` | `{width:1000, depth:600}` | 邏輯球場 |
| `NET_Y` | 300 | 網線（y 中央） |
| `NET_HEIGHT` | 70 | 過網最低高度 |
| `STAMINA_MAX` | 100 | |
| `POINTS_TO_WIN` | 11 | 先到 11 分勝 |
| `PLAYER_SPEED` | 9.5 | 每 tick 邏輯 px（雙軸） |
| `SWING_COOLDOWN_FRAMES` | 14 | 揮拍冷卻 |
| `SWING_REACH` | 95 | 可擊球的地面距離 |
| `SWING_REACH_Z` | 150 | 可擊球的最高球高 |
| `SWING_MAGNET_RANGE` | 150 | 磁吸對位生效範圍 |
| `SWING_MAGNET_PULL` | 0.18 | 每 tick 拉近缺口比例 |
| `TIMING_PERFECT` | 3 | \|Δtick\| ≤3 → perfect |
| `TIMING_GOOD` | 7 | ≤7 → good |
| `TIMING_WINDOW` | 12 | ≤12 → early/late |
| `STRIKE_Z` | 55 | timing 對準的理想接觸高度 |
| `SHUTTLE_DRAG` | 0.988 | 水平空氣阻力（每 tick 乘） |
| `HITSTOP_PERFECT/GOOD/WEAK` | 6 / 3 / 1 | 各品質凍結幀 |
| `CHARGE_FULL` | 30 | 蓄滿所需 hold 幀（0.5s） |
| `CHARGE_BONUS` | 0.35 | 滿蓄力額外力量比例 |
| `MOMENTUM_MAX` | 4 | 橡皮筋計數上限 |
| `DIVE_FRAMES` | 10 | 魚躍滑行長度 |
| `DIVE_SPEED` | 17 | 魚躍滑速（≈1.8× 跑速） |
| `DIVE_REACH_BONUS` | 90 | 魚躍時額外擊球距離 |
| `DIVE_RECOVERY_FRAMES` | 30 | 魚躍後趴地鎖定 |
| `DIVE_STAMINA_COST` | 25 | 魚躍體力消耗 |
| `DIVE_MIN_STAMINA` | 10 | 低於此無法魚躍 |
| `PLAYER_MARGIN` | 40 | 玩家可移動範圍離界邊距 |
| `GRAVITY`（在 `simulate.ts`） | 0.45 | 高度 px/tick²，AIInput 須同步 |
| `SWING_COST`（`simulate.ts`） | 8 | 揮拍體力消耗 |
| `STAMINA_REGEN`（`simulate.ts`） | 0.5 | 每 tick 體力回復 |

`createInitialState()`：兩名玩家在各半場（近 `y=depth*0.78`、遠 `y=depth*0.22`，x 置中），phase=`serve`、server=0、scores=[0,0]。`resetForServe(state, server)` 把球停在發球員上方 `z=90`、`phaseTimer=45`。

---

## 4. Sim 主迴圈（`src/game/sim/simulate.ts` 的 `step`）

純函數 `step(state, inA, inB) → nextState`，固定 60Hz。流程：

1. `winner !== null` → 原樣回傳（凍結已結束的比賽）。
2. `frame++`。
3. **hit-stop**：`hitstop > 0` → 只回傳 `{...state, frame, hitstop: hitstop-1}`，**不動任何移動 / 物理**（frame 仍進，讓渲染與 FX 繼續）。
4. **serve / point phase**：`phaseTimer--`；歸零時 point→`resetForServe`、serve→`launchServe`。
5. **rally tick**：
   - `movePlayer(p1, inA, 0, shuttle)`、`movePlayer(p2, inB, 1, shuttle)`
   - `stepShuttle(shuttle)`：重力 + 水平阻力推進
   - `resolveSwing` 各方一次（命中改球速度向量、設 `justHit`、算 hitstop）
   - `applyNet`：跨網時若 `z < NET_HEIGHT` 掛網落己方
   - `predictLanding`：前向積分一份複本到 `z<=0`，填 `landing`/`landingEta`
   - `shuttle.z <= 0` → `scorePoint`

### 4.1 移動（`movePlayer`）

- 冷卻 `swingCooldown--`。
- **蓄力表**：`canCharge`（冷卻 0 且不在魚躍 / 趴地）時，`input.charge` → `min(CHARGE_FULL, +1)`；`input.swing`（放開觸發那幀）→ 保留現值給 `resolveSwing` 消耗；否則歸 0。
- 趴地（`diveRecovery>0`）：不能動 / 不能揮，體力慢回，`diveRecovery--`。
- 魚躍中（`diveFrames>0`）：沿 `diveDir` 以 `DIVE_SPEED` 滑，無視移動 input；結束那幀進 `DIVE_RECOVERY_FRAMES` 趴地。
- 觸發魚躍（`input.dive && stamina >= DIVE_MIN_STAMINA`）：朝移動方向（或靜止時朝球）lunge，扣 `DIVE_STAMINA_COST`。
- 一般移動：`speed = PLAYER_SPEED * (stamina>0 ? 1 : 0.5)`，`pos += move * speed`。**磁吸**：球在我方半場、incoming、`z<=SWING_REACH_Z`、且我離球地面點 `<=SWING_MAGNET_RANGE` 時，`pos += gap * SWING_MAGNET_PULL`（「跑到區域就夠，不必像素級對位」，但小幅拉力不瞬移，好對位仍勝）。最後 `clampX`（界內 margin）+ `clampY`（自己半場內，可觸網不可越網）。

### 4.2 揮拍判定（`resolveSwing`）

- 趴地不能揮。魚躍每幀自動揮（lunge 即救球嘗試）；非魚躍要 swing edge + 冷卻 0。
- `reach = diving ? SWING_REACH+DIVE_REACH_BONUS : SWING_REACH`；`reachZ` 同理加 bonus。`reachable = dist<=reach && z<=reachZ`。
- 魚躍回球一律當 `drive`（潦草平抽救球，無視原 stroke）。
- 不可及：魚躍中→繼續 lunge 不算 whiff；一般揮空→仍扣冷卻 + 體力、`lastQuality='miss'`、蓄力歸 0（commitment 懲罰）。
- **timing**：`swingQuality(shuttle)` 算球距理想接觸時刻（z 落到 `STRIKE_Z`）的 \|Δtick\|，分桶 perfect/good/early/late。魚躍自動算 `good`。
- `power = POWER[quality] * (1 + charge01 * CHARGE_BONUS)`，`charge01 = chargeFrames/CHARGE_FULL`。
- **fault 誤擊**（非魚躍）：stroke 的 fault 條件不滿足 → 球軟掉落己方，輸這球。
- 命中：`aimTargetForStroke` 算落點 → `solveArc` 解發射速度向量 → `hitstop = HITSTOP[quality]`。

`ACCURACY`：perfect 1.0 / good 0.8 / early·late 0.45 / miss 0.2。
`POWER`：perfect 1.15 / good 1.0 / early·late 0.78 / miss 0.6。
`HITSTOP`：perfect 6 / good 3 / early·late 1 / miss 0。

### 4.3 球飛行（`stepShuttle` / `solveArc` / `applyNet`）

- `stepShuttle`：`vz -= GRAVITY`；`pos += vel`；`vel *= SHUTTLE_DRAG`（水平衰減）；`z += vz`。重力不衰減 → 垂直陡降、水平軟化 = 羽球弧線。
- `solveArc(pos, z0, target, stroke, power)`：固定每 stroke 的 apex 高度推出上升速度 vz 與飛行時間 tof（clamp 到 stroke 的 `tof` 帶），水平位移除以 `tof/power`（power 越高水平越快越平）。垂直解不受 power 影響（保證過網）。
- `applyNet`：本 tick 跨網（`(prev.y-NET_Y)*(s.y-NET_Y)<0`）且 `z<NET_HEIGHT` → 掛網，落在打者那側、殺掉水平動量、`vz=-|vz|*0.3`。

### 4.4 發球與計分

- `serveTarget(server)`：**發到接球方半場中段**（server 0 → `y=depth*0.4`；server 1 → `y=depth*0.6`），x 置中。**這是 rally-collapse 修復的一半**——舊版發深球（0.28/0.72）會飛過接球員頭頂，每球必失。
- `launchServe`：從發球員位置 `z=90` 用 `STROKES.serve` 解弧線發出，phase→`rally`。
- `scorePoint`：球落在哪半場，那方**輸**球；對方得分。先到 `POINTS_TO_WIN(11)` 設 `winner`。`server` 設為得分方。`phaseTimer=60` 進 point phase。
- **momentum**（AI 橡皮筋）：人類（side 0）得分 momentum +1、AI 得分 -1，clamp `[-4,4]`。AI 在 AIInput 讀它調整反應，sim 只維護計數。

---

## 5. 五種球路（`src/data/strokes.ts`）

`StrokeId = 'clear' | 'smash' | 'drop' | 'drive' | 'serve'`。每路一個「手感」：

| stroke | label | apex | tof | aim | fault 閘 | 手感 |
|---|---|---|---|---|---|---|
| clear | 高遠球 | `NET_HEIGHT+50`=120 | [20,60] | deep | 無 | 安全飄高深球（預設） |
| smash | 殺球 | `NET_HEIGHT+20`=90 | [28,40] | bodyline | `min-contact-z: z>=70` | 快平殺，瞄對手身體；球太低只能改 clear |
| drop | 切球 | `NET_HEIGHT+40`=110 | [40,70] | net | `max-net-dist: dist<=200` | 過網即墜；離網太遠會掛網 |
| drive | 平抽 | `NET_HEIGHT+30`=100 | [22,34] | bodyline | 無 | 快速身體線推球 |
| serve | 發球 | `NET_HEIGHT+25`=95 | [24,40] | deep | 無 | 剛過網落進接球區，公平可回 |

- `DEFAULT_STROKE = 'clear'`。
- `aimTargetForStroke(aim, side, opponent, aimX, aimY, accuracy)`：落點玩家可控（`aimX` -1左/+1右、`aimY` -1近網/+1深），`accuracy`（來自 timing）把玩家選點往安全中心 blend——mistimed 揮拍無法精準落點。無 aim 時 fallback 到 stroke 自然區、打向遠離對手處。
- `distToNet(pos) = |pos.y - NET_Y|`（drop fault 用）。

> tof 與 apex 是針對 `GRAVITY=0.45` 調的，改重力要重調。smash 的 tof 從 [16,24] 放寬到 [28,40]：仍比 clear 快很多，但接球方有約 0.5s 而非 0.27s 可讀 + 反應（太快的球讀起來像隨機）。

---

## 6. 輸入系統（`src/game/input/`）

### 6.1 `InputSource` 介面（`InputSource.ts`）— Phase 2 接縫

```ts
type InputFrame = {
  moveX: -1|0|1; moveY: -1|0|1;
  swing: boolean;        // EDGE（放開觸發），非 held
  stroke: StrokeId;
  aimX: -1|0|1;          // -1左 +1右（橫越球場）
  aimY: -1|0|1;          // -1近網 +1深
  dive: boolean;
  charge: boolean;       // HELD（蓄力），與 swing 的放開 edge 區分
};

interface InputSource {
  readonly side: Side;
  sample(state: GameState): InputFrame;  // AI 會讀 state
  reset?(): void;
}
```

`LocalInput` 與 `AIInput` 都實作它，sim 不知道差別。Phase 2 換 `NetworkedInputSource` 即連網，零改 sim。

### 6.2 `LocalInput`（鍵盤 + 觸控，P1）

- 移動：WASD / 方向鍵；揮拍 / 蓄力：Space / J（**hold 蓄力、放開觸發**）；魚躍：K / Shift。觸控搖桿（`touchControls.ts`）併入。
- **球路由揮拍當下方向決定**：上=smash、下=drop、左右=drive、無方向=clear。
- **螢幕軸 vs 邏輯軸**：螢幕上下 → 邏輯 `moveX`；螢幕左右 → 邏輯 `moveY`（因為投影把軸轉了，見 §2.2）。
- 落點 aim 重用揮拍方向：`aimX=moveY`、`aimY=moveX`（近端玩家壓向網=淺、壓向己方底線=深）。

### 6.3 `AIInput`（3 難度，P2）— rally 修復的核心檔

決定性 seeded LCG（非 `Math.random`）。三難度只調三參數：

| 參數 | easy | medium | hard |
|---|---|---|---|
| `reactionDelay`（tick） | 10 | 5 | 2 |
| `predictionAccuracy` | 0.5 | 0.82 | 1.0 |
| `fumbleRate` | 0.22 | 0.09 | 0.02 |
| `deadzone`（px） | 28 | 18 | 10 |

決策迴圈：偵測新球 → 反應延遲倒數 → 預測落點移過去 → 進 reach 且冷卻 0 且不失誤 → 揮拍（`pickStroke` 依球高選 smash/drop/clear，鏡像 sim 的 fault 閘所以絕不選必失球）→ 不在 reach 但在魚躍範圍內則救球。

> **rally-collapse 核心 bug（已修，`AIInput.ts:82-98`）**：「新球偵測」原本只在球速 y 方向**翻號**時觸發。發球若方向跟上一回合最後一拍同向，sign 永遠不翻 → 上一球殘留的 `fumbleThisShuttle=true` 卡住 → 接發球方**每球必失誤**（決定性屠殺局 `[9,2,2,2,...]`）。修法：新增 `wasInPlay` 狀態，把「`inPlay` false→true 的發球瞬間」當第二個觸發條件 OR 進去。修後對打平均約 10 拍、變化 2-21、比分競爭。

### 6.4 `SimRunner`（`src/game/sim/SimRunner.ts`）

固定 60Hz accumulator，與渲染 framerate 解耦。`update(deltaMs)` 累積時間、每滿 `TICK_MS(1000/60)` 跑一次 `step`，單幀最多 `MAX_STEPS_PER_FRAME=5`（避免長卡頓後的死亡螺旋）。`current` getter 給渲染讀最新 state；`reset()` 重置並呼叫兩個 input 的 `reset?()`。

---

## 7. 渲染（`src/game/render/CanvasRenderer.ts`）

**Greybox：純 Canvas 2D 幾何圖元，零美術素材。** 擁有 runtime 迴圈（RAF），驅動 `SimRunner` 並畫最新 state；所有 gameplay 數學留在純 sim，這層只投影 (x,y,z) → 梯形螢幕 + 畫形狀。透過 `eventBus` 與 React 溝通（HUD 接縫），換渲染器不碰 UI。

- `start()` 啟 RAF 迴圈：`dt = min(100, now-lastTime)`（夾住切分頁尖峰）→ `runner.update(dt)` → `advanceFx` → `draw` → `syncHud`。
- 畫：球場梯形 + 線 → 網背面 → 落點縮圈 → 影子 → 球員（遠先近後）capsule + 頭 + 蓄力環 + reach 圈 → 網正面 tape → 羽球（含羽毛尾巴指示方向）→ 命中爆裂 burst → hit-stop 白閃。
- FX 純渲染端（不回饋 sim）：命中 edge spawn burst、品質分級閃色（perfect 加十字火花）、screen-shake（perfect 9 / good 5 / 其他 2，每幀 *0.82 衰減）。
- `syncHud` 只在變化時 emit：`score:changed` / `stamina:changed` / `match:over`。
- 測試接縫 `debugState()` 回傳 `runner.current`。

> **RAF 注意**：Chrome 在分頁 `document.hidden=true` 時把 RAF throttle 到 ~0。瀏覽器自動化測試若分頁在背景，sim 看似凍結——這是測試 artifact 非 bug，可用 `runner.update(16.67)` 手動步進繞過。

`src/game/eventBus.ts` = 本地 pub/sub，正是 Phase 2 被 server socket 取代的接縫。

---

## 8. React 殼層（`src/ui/`、`src/main.tsx`）

React 只做選單與 HUD overlay，**不碰遊戲迴圈**：

- `App.tsx`：畫面狀態機（menu → 難度選擇 → match → 結算）。
- `GameView.tsx`：掛 `<canvas>`、`new CanvasRenderer(canvas, {difficulty})`、`start()` / `stop()` 生命週期。
- `Hud.tsx`：比分 / 體力，訂閱 `eventBus`。
- `Controls.tsx`：操作說明 / 觸控按鈕。

---

## 9. 測試（`tests/`）

`vitest run` → 21 tests，3 檔：

- **`simulate.test.ts`**：決定性（同 input 同 state）、frame 遞增、發球流程、計分、勝負凍結、playfield 不變量（球界內、玩家不越網），以及 **rally-feel 回歸測**：`playMatch(seedA,seedB)` 跑完整 AI-vs-AI 局、用 `swingCooldown` 0→nonzero edge 數每回合擊球數，斷言 `rallyHits.length>=5`、`avg>3`、兩拍局 `<50%`。**這是 rally-collapse 的回歸網**（修前 avg 2.64 失敗，修後通過）。
- **`feel.test.ts`**：timing 視窗（sweet-spot 揮拍=perfect、上升球=非 perfect）、hit-stop（perfect 凍結 `HITSTOP_PERFECT` 幀、凍結期間球不動只有 frame 進）、蓄力（hold 累積 capped、滿蓄力球更快、AI 永不蓄力）。純 sim 斷言，無需渲染器。
- **`strokes.test.ts`**：5 球路 profile + 落點解析。

> 寫新功能照 TDD：先寫測試（RED）→ 最小實作（GREEN）→ 重構。sim 是純函數，幾乎所有機制都能在這層斷言，不必靠 Playwright 才抓核心錯誤。

---

## 10. 重建步驟（從零）

1. `npm create vite@latest`（react-ts）；裝 vitest + @playwright/test。`tsconfig` 設 `@/*` → `src/*` path alias，`vite.config.ts` 對應 resolve.alias。
2. **`src/data/gameState.ts`**：照 §3 寫型別 + §3.1 常數 + `createInitialState`/`resetForServe`。
3. **`src/data/strokes.ts`**：照 §5 寫 5 profile + `aimTargetForStroke` + `distToNet`。
4. **`src/game/input/InputSource.ts`**：照 §6.1 介面 + `NO_INPUT`。
5. **`src/game/sim/simulate.ts`**：照 §4 寫純 `step`（move → shuttle → swing → net → landing → score）。**先把 `feel.test.ts` 與 `simulate.test.ts` 寫出來再實作**（TDD）。
6. **`src/game/input/AIInput.ts`**：照 §6.3，**務必含 `wasInPlay` 發球邊偵測**，否則 rally-feel 測必掛。
7. **`src/game/input/LocalInput.ts`** + `touchControls.ts`：照 §6.2。
8. **`src/game/sim/SimRunner.ts`**：照 §6.4 accumulator。
9. **`src/game/court/projection.ts`**：照 §2.2 梯形投影。
10. **`src/game/render/CanvasRenderer.ts`** + `eventBus.ts`：照 §7。
11. **`src/ui/*` + `main.tsx`**：照 §8 React 殼。
12. 跑 `npm test`（21 綠）+ `npm run typecheck`（乾淨）+ 瀏覽器 round-trip（AI-vs-AI 多拍、人類能打完一局）。

**驗收依賴順序**：座標/投影（§2）→ sim（§4）→ AI（§6.3）→ 渲染（§7）→ UI（§8）。座標契約沒立好，後面全是猜。

---

## 11. 路線圖

### 已完成
- [x] 邏輯 3 軸 sim + 真實減速弧線（drag + 不衰減重力）
- [x] timing / hit-stop / 蓄力三件套（純 sim、單元測試覆蓋）
- [x] 5 球路 + fault 閘 + 玩家控落點
- [x] 3 難度決定性 AI + 橡皮筋 momentum
- [x] 魚躍救球
- [x] Canvas 2D greybox 渲染 + RAF 迴圈
- [x] rally-collapse 修復 + 回歸測
- [x] React 選單 / HUD + Firebase auto-deploy

### 下一步（手感打磨，仍無皮）
- [ ] 人類實際試玩手感校準（目前數值由 AI-vs-AI + 單元測試驗，真人手感待調）
- [ ] 觸控操作行動裝置 round-trip
- [ ] 音效 / 簡單粒子（greybox 仍可加，不需美術）
- [ ] 局數 / 賽制（目前單局 11 分）

### Phase 2 — 連網 server-authoritative（延後，但接縫已備）
三個接縫讓連網不是重寫：`InputSource`（換 NetworkedInputSource + client prediction）、`CharacterStorage`（localStorage→server adapter）、`eventBus`（→server socket listener）。決定性靠自有 fixed-60Hz loop + 量化座標 + 無引擎物理保證，不靠引擎。

---

## 附錄 A — 未來貼皮 / 美術 pipeline（**目前不做，封存供日後上皮**）

> 當前刻意走 greybox：先把機制 / 手感用方塊調對。下面是舊路線研究過、日後要上像素美術時可復用的資產與結論。`scripts/gen_*.py`、`public/assets/{parts,anim,courts,sprites}/` 是這條路線的殘留素材庫，**目前的 greybox code 不引用它們**。

**視覺方向**：RPG-Maker / 「Pixel Cup」風俯視 45° 羽球場（參考圖 `/Users/yanchen/Downloads/S__61620244.jpg`）。驗收 = 神似（同風格家族、佈局神似），非逐像素復刻。

**核心架構意圖（日後上皮時）**：
- **分層可動畫場景**：球場底圖 / 球網 / 招牌 ×3 / 大樹 ×2 / 觀眾各自一張透明 PNG，可各自動畫（風吹 sway / 觀眾歡呼），非死背景圖。
- **一套 paper-doll 部位庫複用全場人物**：玩家 / AI / 觀眾共用同一部位庫（臉 / 髮 / 衣 / 褲 / 配件 / 球拍），觀眾 = 程式隨機抽組合 bake。美術成本只隨「部位款數」增長，不隨角色數。
- **素材來源**：ChatGPT image-gen（技術 prompt：硬邊、限色、透明背景、NO anti-aliasing）出高品質參考稿 → Pillow 降採樣 / 量化 → Aseprite 輕清理。已實測單一部位可獨立生成（不帶身體）。
- **接皮對齊**：greybox 的 `makeProjector` 梯形投影與舊美術 pipeline 用同一套錨點，未來貼皮能對齊像素。`CharacterManifest`（cosmetic JSON）+ `CharacterCompositor`（z-order 合成 + recolor + bake）是日後上皮的資料模型。

上皮時這份規格的 sim / 輸入 / 投影骨架**全部不動**——只是把 `CanvasRenderer` 畫方塊的地方換成畫 sprite，多疊場景層。
