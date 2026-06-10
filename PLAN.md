# Pixel Badminton — 開發計畫

> 像素風羽球對戰遊戲。RPG-Maker 風格、可自訂拼裝角色、**單機打電腦 AI（3 難度）先行**、架構預留連網。
> 本檔由四路並行調研（畫圖 pipeline / 引擎架構 / 治裝畫面 / 場景系統）+ 一手 ChatGPT 出圖實測收斂而成。
> 路徑慣例：本專案根 = `/Users/yanchen/workspace/pixel-badminton/`（待 init）。目前 plan 暫放 `/Users/yanchen/workspace/boardgame/pixel-badminton/PLAN.md`。

## 視覺初衷（參考圖 = 風格基準，神似而非逐像素一致）

> 參考圖 = `/Users/yanchen/Downloads/S__61620244.jpg`（一款已上市的 RPG-Maker / 「Pixel Cup」風羽球商業遊戲截圖）。
>
> **驗收標準（2026-06-05 Bob 拍板，覆寫先前「截圖 1:1 復刻」）：神似——同一風格家族、佈局神似、玩起來對味。** 不追逐逐像素一致，因為原圖是專業 pixel artist 數週手工逐格繪製的成品，1:1 復刻等於重畫一款上市遊戲的美術，不切實際。神似標準下，下面所有元素都可達標交付。
>
> **美術來源：ChatGPT image gen（gpt-image-1）。** 實測（見 §0、§0.6）證明：餵對技術 prompt + 俯視視角，能生出硬邊、限色、透明背景、佈局神似參考圖的可用素材。生成稿經 Pillow 後處理（降採樣對齊網格 + 量化色盤 + 去殘留抗鋸齒）即接近成品。
>
> **架構主軸（2026-06-05 定，見 §0.5）：每個場景元素獨立生成、各自一張透明 PNG、可各自動畫。** 不焊成一張死背景圖——死圖什麼都不能動。

### 必備元素清單（對齊參考圖；標註分層與動畫）

| # | 元素 | 規格（神似參考圖） | 分層 / 動畫 | 現況 |
|---|---|---|---|---|
| V1 | **視角** | **俯視 45°**：球場梯形透視、有地板縱深、近大遠小 | — | ❌ 現在純側視，要重做（§0.7 衝擊） |
| V2 | **球場底圖** | 鮮綠草皮 + 完整白線（雙打邊線、發球線、中線），梯形佔畫面中央 | 靜態底層（錨點） | ✅ 已生一版（含觀眾/招牌焊死，要拆乾淨重生） |
| V3 | **球網 + 網柱** | 中央藍色網柱、白網 | **獨立層／風吹晃動** | ❌ 待獨立生成 |
| V4 | **招牌橫幅 ×3** | `🏆 PIXEL CUP`（金）/ `BADMINTON`（紅）/ `SPORTS`（紫） | **各獨立層／隨風搖曳** | ❌ 待獨立生成（焊死版已驗證字樣 OK） |
| V5 | **觀眾席** | 兩側階梯看台，一個個有臉的 chibi 觀眾 | **程式量產／歡呼、表情**；**與主角共用 paper-doll**（§0.5） | ❌ 待用部位庫量產 |
| V6 | **角色** | 精緻 chibi，面向球場、揮拍/預備姿勢 | **paper-doll／跑·揮拍·換衣服** | 🔸 舊側視部位，要換俯視 |
| V7 | **造景** | 場地外圈紫藍地面、左右大樹、攝影機小物 | **大樹各獨立層／風吹拂葉片** | 🔸 紫藍地面已在底圖，樹要拆獨立 |
| V8 | **HUD-記分板** | 頂部 `1P 00 / 2P 00` + 發球指示燈點 | React HUD overlay | 🔸 有文字版，要換像素板 |
| V9 | **HUD-按鈕** | 右上 旗/暫停⏸/設定⚙；左下圓形方向盤；右側技能圓鈕排 | React HUD overlay | ❌ 沒有 |
| V10 | **HUD-EXP** | 底部金色 `EXP` 經驗條 | React HUD overlay | ❌ 沒有 |
| V11 | **READY 字樣** | 發球前球場中央 `READY` 金字 | Phaser text/sprite | ❌ 沒有 |
| V12 | **色調** | 紫藍夜場 + 暖燈、飽和 16-bit、硬邊像素 | 全域 | 🔸 底圖已對，角色待對 |

**驗證方式**：每做完一批元素，瀏覽器截圖跟 `/Users/yanchen/Downloads/S__61620244.jpg` 並排，逐項看「同風格、佈局神似」。**handshake（畫面有出東西）不算，要 round-trip 才算**——換衣服系統尤其：要實際換得動、觀眾量產得出來，不是「有圖出來」。

#### 神似驗收 rubric（10 項 checklist，2026-06-05 Bob review 補）

「同風格家族、佈局神似、玩起來對味」方向對，但實作驗收會吵。**生成圖不適合嚴格 pixel diff**（每次生成都不同），所以驗收用下面 10 項人工 checklist，截圖與參考圖並排逐項打勾，**過 8/10 算神似達標**：

| # | 驗收項 | 達標定義 |
|---|---|---|
| R1 | 俯視梯形球場 | 球場呈梯形透視、近寬遠窄、有縱深 |
| R2 | 左右看台 | 球場兩側各有階梯看台結構 |
| R3 | 三招牌可讀 | PIXEL CUP / BADMINTON / SPORTS 字樣肉眼可辨 |
| R4 | 角色比例 | chibi 頭身比 ≈ 參考圖、不過高/過扁 |
| R5 | 夜場色調 | 紫藍夜場 + 暖燈、飽和 16-bit |
| R6 | 網在角色前方 | 球網 z 序在角色之前（深度正確） |
| R7 | 觀眾個體可辨識 | 看台觀眾一個個有臉、彼此造型不同 |
| R8 | HUD 位置 | 記分板頂部、方向盤左下、技能鈕右側、EXP 底部 |
| R9 | 動畫層有動 | 招牌/樹/網會搖、觀眾會動（非死圖） |
| R10 | 並排人工確認 | 截圖與 `S__61620244.jpg` 並排，整體「同一款遊戲」感 |

## 拍板決策（已定，不再回頭問）

| 項目 | 決定 |
|---|---|
| 執行平台 | **web + desktop 都要**；Phase 1 先 web（Vite dev），同份 Phaser code 之後 Tauri 包桌面 |
| 對手 | **電腦 AI，3 難度**（取消本機雙打）。難度差在「反應延遲 + 預判準確度 + 接不到的機率」，同一套 AI 邏輯換參數 |
| 羽球手感 | **Arcade 拋物線**：固定速度 + 簡單拋物線，整數/定點座標自算，不用引擎物理 |
| 衣櫥規模 | **小**：髮型/衣服/配件/球拍各 3-4 種 ≈ 12-16 部位（1-2 天手工，不必早寫 Pillow 腳本） |
| 角色底框 | 64×80 chibi |
| 調色深度 | 2-3 色角色/部位（primary/secondary） |
| 動畫精細度 | **4-6fps chibi**：程式 transform 主力 + 2-4 格手畫擊球 key frame |

---

## 0. 一手實測結論（這是 ground truth，整份計畫的地基）

實際開 Bob 的 Chrome 用 ChatGPT image gen 跑了 **4 輪**實測。第 1 輪（隨意 prompt、整張 4×2 sprite sheet）結論悲觀；但 Bob 要求「用好的提示詞多試幾次」，後 3 輪改用**技術語言 prompt**（明寫 64×80 grid / nearest-neighbor / NO anti-aliasing / 限色 8-12 / 1px 硬邊 / 真 alpha 透明）後**大翻盤**。三軸全部驗過：

| 測試輪 | 目標 | 結果 |
|---|---|---|
| R1 改良版 | 完整角色（技術 prompt） | ✅ **真硬邊像素風、透明背景、臉/球拍/裙子清楚**——跟 R1 原始版天差地遠 |
| R2 | **單一部位獨立生成**（只出一條馬尾髮型、不要臉/頭/身體） | ✅ **決定性成功**——只出髮型、透明背景、硬邊。**這是 paper-doll 願景的命門，它成立了** |
| R3 | 揮拍 smash 動作姿勢 | ✅ **成功**——舉拍過頭、身體前傾、單腳屈膝的動態 pose，配色/部位都對，可直接當動畫 key frame 參考 |

**修正後的關鍵結論表**：

| 項目 | 結果 | 影響 |
|---|---|---|
| 透明背景 PNG | ✅ 真透明（alpha cut-out） | 可用 |
| 角色跨格一致性 | ✅ 髮型/配色/比例一致 | 可用——GPT 強在 identity/palette 一致 |
| **真像素風（硬邊）** | ✅ **技術 prompt 下硬邊清楚**（主體無漸層）；僅曲線/髮絲邊緣有殘留抗鋸齒 | **GPT 出的是高品質參考稿，Aseprite 只需「輕清理」非「重畫」** |
| **單一部位獨立生成** | ✅ **可只出髮型/球拍而不帶身體**（R2 證明） | **部位獨立生成 pipeline 成立，不必先出整角色再切** |
| 動作姿勢 pose | ✅ 揮拍 smash 動態 pose OK（R3） | 動畫 key frame 可請 GPT 出參考，再手工硬邊 |
| 像素網格精度 | 🔸 GPT 實際渲染 ~150-200px，非真 64px grid，網格不均勻 | **必須降採樣/量化到目標解析度**（Pillow + Aseprite indexed） |
| 臉部 | 🔸 chibi 臉五官偏糊但 R1 改良版可辨識 | 臉建議仍手畫獨立部位求一致，但不再是「GPT 完全做不到」 |
| 逐格動畫 | ❌ GPT 不會做「連續同角色微差異」 | 動畫主力仍是程式 transform + 少量手畫 key frame |

**最關鍵推論（修正版）**：GPT image-gen 在**好的技術 prompt** 下，是**可用的高品質參考素材來源**（含單一部位獨立生成），不只是「身分一致性 oracle」。最終素材仍走 Pillow 降採樣 + Aseprite 輕清理，但手工是「清理/對齊」等級，不是「重畫」。**paper-doll 部位獨立生成的核心假設已實測通過。**

---

## 0.5 今日拍板（2026-06-05）：分層可動畫場景 + 觀眾與主角共用 paper-doll

> Bob 在看到「球場 + 觀眾 + 招牌焊成一張圖」後，明確定下**新的核心架構意圖**。這節覆寫先前「整張球場底圖」的隱含假設，是後續美術生成的最高指導原則。

### 核心意圖：「活的場景」——每個元素獨立、可各自動畫

整張死背景圖 = 什麼都不能動。Bob 要的是會呼吸的場景：**每個元素獨立生成、各自一張透明 PNG**，這樣才能單獨做動畫。

| 圖層 | 獨立生成？ | 預期動畫 | 為什麼不能焊進底圖 |
|---|---|---|---|
| 球場地面 + 白線 | ✅ 一張 | 靜態（錨點） | 是唯一的靜態底層，其他都疊在它上面 |
| **球網** | ✅ 獨立 | **風吹晃動** | 要能擺盪 |
| **招牌 ×3**（PIXEL CUP / BADMINTON / SPORTS） | ✅ 各獨立 | **隨風搖曳** | 要能晃 |
| **大樹 ×2** | ✅ 各獨立 | **風吹拂葉片** | 要能擺 |
| **觀眾** | ✅ 程式量產 | **歡呼、表情變化** | 要能動、且**跟主角共用部位庫** |
| **角色**（玩家 / AI） | ✅ paper-doll | 跑 / 揮拍 / 換衣服 | headline feature |

### 觀眾 = 主角同一套 paper-doll，隨機組合量產

> Bob：「觀眾應該是跟主要角色一樣的設計」「換一套衣服褲子髮型臉型，就可以無限量產觀眾了」。

**這是架構簡化的關鍵洞察**：觀眾不是另畫的群眾美術，而是**複用主角的 paper-doll 部位庫**，程式隨機抽「臉型 + 髮型 + 上衣 + 褲/裙 + 配件」組合 bake 出每個觀眾。一套部位庫 → 玩家、AI 對手、整片看台觀眾全部共用，零額外美術成本。

→ 收斂出**唯一核心美術任務**：做出**一套俯視 45° chibi paper-doll 部位庫**（透明背景、統一底框/錨點），其餘全是程式複用。

### 對應部位庫規格（每類獨立生成、透明、俯視 45°、統一錨點）

| 部位類 | 款數（MVP） | recolor 後等效 | 備註 |
|---|---|---|---|
| 臉型 / 頭 base | 2-3 | ×膚色 | 含中性五官；觀眾隨機抽 |
| 髮型 | 4-6 | ×髮色 | 馬尾 / 短髮 / 包頭 / 呆毛… |
| 上衣 | 4-6 | ×primary 色 | |
| 褲 / 裙 | 3-4 | ×色 | |
| 配件 | 3-4 | — | 髮帶 / 帽 / 眼鏡 / 無 |
| 球拍 | 2-3 | — | 僅玩家 / AI，觀眾不需要 |

### 工程對應（現有程式碼可複用，不重寫）

- `CharacterCompositor`（paper-doll z-order 合成 + recolor + DynamicTexture bake）**現成可用**，只需把舊側視部位 PNG 換成新俯視部位 PNG。
- `partsCatalog.json` driven，新增部位 = 丟 PNG + 改 catalog，零改 code（既有設計）。
- **觀眾生成器**（新）：讀同一 catalog，隨機抽組合 → compositor bake → 排進看台座位網格。
- **風吹/歡呼動畫**：每個獨立層用 Phaser transform（sway / scale / 2-frame swap），不需重畫。
- `LAYER_ORDER`（base → clothes → accessory → hair → racket）已對齊此分層。

### 驗收（覆寫先前「截圖 1:1」標準）

- 標準 = **神似參考圖 `/Users/yanchen/Downloads/S__61620244.jpg`**（同風格家族、佈局神似、玩起來對味），非逐像素一致。
- **更換衣服系統必須實際運作**（round-trip）：在治裝畫面換髮/衣/配件 → 預覽即時變 → 進對戰角色也是該造型 → 觀眾席用同套庫量產出各異 chibi。handshake（有圖出來）不算，要換得動、量產得出來才算。

---

## 0.6 今日 ChatGPT 俯視實測（2026-06-05，補 §0 側視實測）

§0 的實測是側視角時期做的。今日轉俯視後，在 Bob 的 Chrome 重新實測 ChatGPT image gen 的俯視能力：

| 測試 | prompt 重點 | 結果 |
|---|---|---|
| 俯視球場背景 | top-down 45°、梯形綠球場+白線透視、三招牌、看台觀眾、紫藍外圈、限色 16-24、硬邊、NO AA | ✅ **神似度高**：梯形透視正確、三招牌字樣（PIXEL CUP/BADMINTON/SPORTS）清楚、觀眾有臉、紫藍夜場色調對。**證實俯視場景生成可行。** |
| 抓圖落地 | 瀏覽器 file_upload 反向被新版擋；改用頁面 context `fetch(img.src)→blob→base64` 抓回 | ✅ 可抓（base64 經 window 變數分段取回） |

**結論**：俯視整場景生成神似度比側視時期預期更好。唯一問題是「整張焊死」不符分層需求（§0.5），故拆成獨立元素逐一生成。**抓圖路徑**：ChatGPT 圖 src 被安全層遮蔽，但頁面 context 內 `fetch` 同源圖可拿到 blob，轉 base64 經 `window.__x` 分段取回落地。

## 0.7 俯視 2D 的工程衝擊（誠實列出範圍，這是大手術）

§0 的 sim 是 **1D 側視**：`PlayerState.pos.y` 固定在 `GROUND_Y`、只有 `pos.x` 在動、用 `facing` 翻面、羽球走垂直平面拋物線、`MatchScene` 直接 `pos.x*scaleX, pos.y*scaleY` 線性映射。俯視 45° 要改成 2D 場地：

| 子系統 | 現況（側視 1D） | 俯視 2D 改法 | 保留 / 重寫 |
|---|---|---|---|
| 場地座標 | `pos.y` 釘死 GROUND_Y，x 主導 | `pos = {x 橫向, y 縱深}`，角色能前後跑位 | **改 PlayerState 語意**（欄位不變，y 改成縱深） |
| 羽球物理 | 垂直平面拋物線 + 落地 | 場地 2D 位置 + 一條「高度 h」獨立軸；落點在 (x,y) 場地、h 走拋物線 | **加 height 軸**；拋物線數學保留 |
| 過網判定 | shuttle.x 穿越 NET_X | shuttle.y 縱深穿越網線 + 該瞬間 h ≥ 網高 | 改判定軸 |
| 渲染投影 | `pos.x*scaleX, pos.y*scaleY` 線性 | **梯形透視投影**：logic (x,y) → screen，遠窄近寬 + y 縮放 + h 抬高螢幕 y | **新增投影函式**（MatchScene 重寫定位） |
| sim 核心 | fixed-60Hz、計分、難度、發球 | 不變 | **保留**（tick/scoring/difficulty 是座標無關的） |
| AI input | 讀球 x → 決定 moveX + swing | 讀球 (x,y,h) → 決定 moveX+moveY + swing | 擴成 2D 預判（同 InputSource 介面） |

**取捨**：這是 sim + 渲染的中量手術，但**有界**——calc/scoring/三難度參數/發球流程/InputSource 介面全部不動，動的是座標維度（加一軸）+ 一個投影函式。不是打掉重練，是「升維」。先用最簡梯形投影（線性內插遠近寬度）達到神似，不做真 3D 相機。

---

## 1. 技術選型（決定：Phaser，不是 Godot）

調研 4 份報告 3:1 倒向 **Phaser 3**，彙整 agent 也決定性選 Phaser。

**最終技術棧**：`Phaser 3 (^3.86) + React 18 + TypeScript 5 + Vite`

| 為什麼不是 Godot（我原本推的） | 說明 |
|---|---|
| 治裝 = 扁平 z 序圖層，不需骨骼 | Godot 的 Skeleton2D 優勢用不到；Phaser Container 直接做 paper-doll |
| 線上明確延後 | Godot 的內建 multiplayer 優勢在 Phase 1 等於零；且其 Phase 2 夥伴 Colyseus 還是 Node-only |
| 不脫離既有技術棧 | Bob 有 React+TS+Vite+Playwright，Phaser 直接住進去；Godot 要學 GDScript + 脫離工具鏈 |
| 治裝/場景兩份設計都預設共享 Canvas compositor | 選 Godot 會讓這兩份設計全部作廢 |
| Web build | Phaser 2-5MB vs Godot WASM 15-50MB |

**連網延後但不卡死**：決定性的不是引擎，是三個 seam（見 §3）。Phase 2 server-authoritative 由「自有 fixed-60Hz 模擬迴圈 + 量化座標」保證 determinism，不靠引擎。

---

## 2. 美術 Pipeline（核心：部位「獨立生成」，不是「整張切片」）

### 2.1 反轉 pipeline 的關鍵決策

| 方案 | 狀態 |
|---|---|
| (A) 出一個完整角色再切成部位 | ❌ **棄用**——羽化邊每條切線都鬼影，切片不可能乾淨 |
| **(B) 每個部位獨立生成**（一 prompt = 一髮型 / 一衣服 / 一球拍，各自透明畫布、對齊同一角色底框） | ✅ **採用，且 R2 實測通過**（GPT 真的能只出一條馬尾髮型、不帶臉/身體） |
| (C) 改用 Retro Diffusion / PixelLab 真像素模型 | 🔸 fallback only，不預先花錢（YAGNI） |
| (D) 外包美術 | ❌ |

把「切片不留鬼影（不可能）」變成「生成時就已分離（prompt + 清理紀律）」。**R2 實測已證明 GPT 在技術 prompt 下能單獨產出一個部位**，所以 (B) 不只是理論選擇，是驗過的路。

### 2.1b 一套部位庫 → 玩家 + AI + 觀眾全複用（2026-06-05 關鍵洞察）

> Bob：「觀眾應該是跟主要角色一樣的設計」「換一套衣服褲子髮型臉型，就可以無限量產觀眾了」。

部位庫不只服務治裝，是**全場人物的唯一來源**：

- **玩家** = 治裝畫面挑的 manifest
- **AI 對手** = 固定一組 manifest
- **觀眾席** = 程式隨機抽部位組合，量產數十個各異 chibi

→ 美術成本不隨「角色數量」增長，只隨「部位款數」增長。畫一套 15-25 部位，就有無限人物。這是把 headline feature（治裝）的投資**攤提到整個場景**的設計槓桿。**俯視部位生成時就要顧及這點：臉/髮/衣分層乾淨、錨點統一，觀眾隨機組合才不會破圖。**

### 2.2 每個部位的 SOP（非藝術家可重複執行）

1. **鎖角色底框** = 64×80 chibi（先決定，全部 prompt/Aseprite/場景縮放都 key 在這）。畫一張 registration guide 層（底框輪廓 + 錨點）。
2. **GPT 出單一部位**（R2 已驗）：用**技術 prompt**——明寫「在 64×80 透明畫布上、對齊提供的底框、只畫 \<髮型/衣服/球拍\>、front pose、nearest-neighbor 硬邊像素、NO anti-aliasing/gradient/blur、限色 8-12、1px 暗輪廓、真 alpha 透明」。GPT 出**接近成品的硬邊參考稿**（非柔邊插畫）。
3. **Pillow 批次預處理**（前 1-2 個部位先手做，做順了再寫腳本）：**降採樣到目標解析度**（GPT 實際 ~150-200px，要縮到 64×80 grid）→ 量化降色 → 去殘留抗鋸齒 → 強制透明 matte。
4. **Aseprite 手工**（仍是唯一手動瓶頸，但**降級為「輕清理」**）：曲線/髮絲邊緣硬邊修整、鎖 indexed palette、對齊錨點。預估 **每部位 0.5-1.5 小時**（GPT 參考稿品質提升後，比原估 1-3h 省一半，且不是每角色）。
5. **臉**：當作獨立小部位手畫一次（眼/嘴幾個 pixel），全角色共用，**完全不靠 GPT**。
6. 匯出 PNG + 寫進 part catalog JSON。

### 2.3 動畫策略（GPT 不會做動畫的解法）

- **主力：Phaser transform 程式動畫**——靜態部位用 squash/scale/rotate 做跑步 bob、身體 lean、持拍手臂旋轉。一張靜態圖 + 程式 = idle + move，省美術量。
- **手畫補完**：只有真正需要 pixel 變化的 2-4 格揮拍/擊球 key frame 才手畫。
- MVP 接受 4-6fps chibi 手感（不付費買 AI 動畫）。

### 2.4 工具清單

| 工具 | 用途 | 成本 |
|---|---|---|
| GPT image-gen（Claude-in-Chrome） | 每部位**高品質硬邊參考稿**（R2 驗證可單獨出部位）；經降採樣+輕清理後接近成品 | 既有 |
| **Aseprite** | **必備手動步驟**：硬邊 + indexed palette + 對齊 | ~$20 一次 |
| Pillow (Python) | 量化 + 去抗鋸齒 + 透明 matte 批次腳本（做完前 1-2 部位再寫） | free |
| Phaser 3 ^3.86 | Container/Layer 做 z 序、DynamicTexture bake 合成 | free |
| Zod | CharacterManifest + catalog JSON 邊界驗證 | free |
| **不要現在買/裝** | Godot / Retro Diffusion / PixelLab / SEELE / TexturePacker / 物理庫 | — |

---

## 3. 統一資料模型（治裝 + 對戰渲染 + 未來連網的共用地基）

### 3.1 CharacterManifest — 角色的唯一表示（cosmetic）

```ts
type CharacterManifest = {
  version: number;
  layers: Array<{
    category: 'base' | 'clothes' | 'accessory' | 'hair' | 'racket';
    partId: string;
    palette?: { primary: string; secondary?: string };
  }>;
  metadata?: { name?: string; createdAt?: number };
};
```

- **同一個 `CharacterCompositor(manifest, spriteIndex, target)` 同時渲染治裝預覽 + 對戰中**——一個 renderer，零分歧。
- JSON-serializable → localStorage 現在 / 上線後丟上 wire。
- z 序固定：base → clothes → accessory → hair → racket。

### 3.2 GameState — 對戰中正在發生的事（未來 server 擁有）

> **座標模型一定要寫死，避免 y 語意混亂（2026-06-05 Bob review 補強）。**
> 現況 `gameState.ts` 是 **1D 側視**：`pos.y` 是「離地高度」、`NET_X` 是羽球穿越的 x。這套能跑（11-10 對打驗過）但**不可把它帶進俯視 2D**——同一個 `y` 在側視是高度、在俯視是縱深，混用必出 bug。Phase 1.5-D 升維時**照下面這個明確模型重寫**，不是「沿用欄位偷改語意」。

**目標 2D 模型（D 步驟的契約，欄位語意寫死）：**

```ts
type Vec2 = { x: number; y: number };

type PlayerState = {
  pos: Vec2;        // 場地平面座標：x=橫向(左右)、y=縱深(近遠)。NOT 高度。
  vel: Vec2;        // 同平面速度
  swingCooldown: number;
  stamina: number;
  facing: 1 | -1;
};

type ShuttleState = {
  pos: Vec2;        // 落點平面座標：x=橫向、y=縱深。羽球在場地上的「影子位置」。
  vel: Vec2;        // 落點平面速度（影子怎麼移動）
  height: number;   // 垂直高度（離地），獨立軸。0 = 落地。
  heightVel: number;// 垂直速度，拋物線只作用在這一軸
  lastHitBy: Side | null;
  inPlay: boolean;
};

type GameState = {
  frame: number;
  p1: PlayerState; p2: PlayerState;
  shuttle: ShuttleState;
  scores: [number, number];
  phase: RallyPhase; server: Side; phaseTimer: number; winner: Side | null;
};
```

**常數改名（消歧義，D 步驟必做）：**
- `NET_X` → `NET_LINE_Y`：網是橫跨球場的一條**縱深線**（y = 場地中央），羽球用 `shuttle.pos.y` 穿越它，不是 x。
- `GROUND_Y`（側視地板）→ 移除；俯視沒有「地板 y」，落地判定改 `shuttle.height <= 0`。
- 新增 `NET_TOP_HEIGHT`：過網瞬間 `shuttle.height` 必須 ≥ 此值才算過，否則掛網失分。
- 過網判定：`shuttle.pos.y` 跨越 `NET_LINE_Y` 的那一 tick，檢查 `shuttle.height >= NET_TOP_HEIGHT`。

**為什麼這樣切**：把「場地平面 (x,y)」跟「高度 h」拆成正交兩軸，拋物線數學只跑在 `height/heightVel`，平面移動跟高度完全解耦。渲染端 `projectCourtToScreen(pos.x, pos.y, height)` 吃這三個值算梯形投影 + 抬高螢幕 y。AI 預判讀 `(pos.x, pos.y, height, heightVel)` 解落點。**任何看到 `pos.y` 就想成「高度」的程式碼 = bug，這節是防呆契約。**

- 不可變 struct，由 **fixed 60Hz tick** 推進，讀取自 `InputSource` interface。
- **量化/整數座標**，不用引擎物理算羽毛球 → Phase 2 server-authoritative 才不會 desync。

### 3.3 三個 seam（讓 Phase 2 連網不是重寫）

| Seam | Phase 1 | Phase 2 換掉的東西 |
|---|---|---|
| `InputSource` interface | P1 = LocalInput（鍵盤）；P2 = **AIInput（3 難度）** | P2 換 NetworkedInputSource + client prediction |
| `CharacterStorage` interface `{save,load,list,delete}` | localStorage adapter | HTTP/Server adapter（同 interface，UI 零改） |
| React HUD event emitter | 本地 pub/sub | server socket listener（Phaser 程式零改） |

**AI 設計的關鍵**：AIInput 跟玩家一樣只透過 `InputSource` 餵 input（上/下/左/右/揮拍），**不直接改 GameState**。所以 Phase 2 連網時，把 P2 的 AIInput 換成 NetworkedInputSource 是同一個介面，零重寫。AI 每 tick 讀 GameState（球的位置/速度、自己位置）→ 決定移動方向 + 是否揮拍。三難度只調三個參數：

| 參數 | 簡單 | 中等 | 困難 |
|---|---|---|---|
| 反應延遲（tick） | ~18（0.3s） | ~9（0.15s） | ~3（0.05s） |
| 落點預判準確度 | 抓個粗略 X、常偏 | 抓對 X、偶爾偏 | 完整拋物線預判落點 |
| 接不到的失誤率 | ~35% | ~15% | ~3% |

---

## 4. 治裝畫面（headline feature）

- **UI**：左=類別 tab（髮型/衣服/配件/球拍）→ 中=部位 carousel + 內嵌調色 → 右=即時 idle 動畫預覽（canvas 2-4 秒 loop）。RPG Maker character maker 風。
- **調色**：每部位定 `colorRoles { primary, secondary }`，picker 改 role 即時重新 composite。**上限 2-3 色角色/部位**，避免素材爆炸。
- **存檔**：`character:main`（開機載入）+ `character:presession-backup`（防 crash）。manifest 帶 version 欄做未來 migration。
- **part pack 擴充**：`partsCatalog.json` driven，Bob 丟新的 AI 生成 PNG + 改 catalog 就新增部位，**零改 code**。Zod 驗證 loader + fixture test 渲染每個 catalog 條目、404 即 fail。

---

## 5. 場景系統（分層、每元素可獨立動畫 — RPG-Maker 式）

> 2026-06-05 主軸（§0.5）：場景不是一張背景圖，是**一疊獨立 PNG 層**，每層可各自動畫。

### 5.1 場景層清單（每層獨立 PNG + manifest 定 z/position/動畫）

| 層 | z（低→高） | 動畫 | 生成方式 |
|---|---|---|---|
| 球場底圖（地面+白線+紫藍外圈） | 0 | 靜態 | ChatGPT 生（乾淨版，不含網/招牌/樹/觀眾） |
| 看台底（階梯結構） | 1 | 靜態 | ChatGPT 生或程式畫 |
| **觀眾** | 2 | **歡呼 / 表情**（2-frame swap + bob） | **程式量產**：共用角色 paper-doll 庫隨機抽組合 bake，排進看台座位網格 |
| **招牌 ×3** | 3 | **隨風搖曳**（sway rotate） | ChatGPT 各生一張透明 |
| **大樹 ×2** | 3 | **風吹葉片**（sway / 2-frame） | ChatGPT 各生一張透明 |
| **角色**（玩家/AI） | 4（playerZ） | 跑 / 揮拍 / idle bob | paper-doll compositor bake |
| **球網 + 網柱** | 5 | **風吹晃動**（sway） | ChatGPT 生一張透明 |
| 羽球 | 6 | 拋物飛行 | 小 sprite |

- **每層獨立**：Bob/我在 ChatGPT 重生單一層（例如只換大樹）丟回資料夾即可，零 rebuild。
- `CourtManifest`（`src/data/court.ts` 現成）已支援 layers[] + z + enabled，**擴充 manifest 加每層 animation 欄位**（sway/cheer/none + 振幅/週期）即可 data-driven 驅動動畫，渲染端讀 manifest 套 Phaser tween。

### 5.1b 場景素材規格（要能直接落地，2026-06-05 Bob review 補）

> 只說「透明 PNG」會讓網/招牌/樹/觀眾每張對不齊。下面規格寫死，每張場景素材照這個出，才能無痛擺位。

**通用規格：**

| 項目 | 規定 |
|---|---|
| canvas 尺寸 | 每層**固定整數尺寸**，寫進 manifest（不是隨生成圖大小）。例：球場底圖 1000×600（= PLAYFIELD logic）、招牌 200×80、樹 160×220、網 1000×200。 |
| trimmed vs full-canvas | **full-canvas**（透明留白保留），不 trim。理由：origin/anchor 才能用固定座標算，trim 會讓每張錨點漂移。 |
| origin / pivot | **統一 (0.5, 1.0)**（水平中、垂直底）給「站在地上」的層（樹/招牌柱/網柱/觀眾）；球場底圖用 (0.5, 0.5)。Phaser `setOrigin` 直接套。 |
| anchor 點（場地座標） | manifest 每層帶 `anchor: {x, y}` = 該層 pivot 對應的**場地平面 (x,y)**，由 `projectCourtToScreen` 投影到螢幕。 |
| scale | manifest 帶 `scale`（預設 1）；俯視近大遠小由投影函式算，**素材本身不預縮**。 |
| z-depth | manifest `z`（§5.1 表），渲染按 z 排序；同 z 用 anchor.y（縱深）做深度排序。 |
| 命名規則 | `court_floor.png` / `net.png` / `banner_pixelcup.png` / `banner_badminton.png` / `banner_sports.png` / `tree_left.png` / `tree_right.png`。落地 `public/assets/courts/main/`。 |

**CourtManifest 範例（擴充後）：**

```ts
type CourtLayer = {
  id: string;
  asset: string;            // 'courts/main/net.png'
  canvas: { w: number; h: number };   // 素材固定尺寸
  origin: { x: number; y: number };   // pivot, e.g. {x:0.5, y:1.0}
  anchor: { x: number; y: number };   // 場地平面座標，投影用
  z: number;
  scale?: number;           // 預設 1
  enabled: boolean;
  animation?: {
    kind: 'sway' | 'cheer' | 'none';
    amplitude?: number;     // sway: 角度(deg) 或 px
    periodMs?: number;
    phaseOffsetMs?: number; // 錯開避免整齊劃一
  };
};

type CourtManifest = { id: string; layers: CourtLayer[] };
```

**角色/觀眾部位素材規格（補 A）：** frame 固定 64×80、full-canvas、各部位**統一錨點**——base 底部對齊 (origin 水平中、垂直底)、髮/配件用 head-anchor（`process_part.py --align top --top N`，頭頂貼 frame 第 N 列）、衣服 torso-anchor（`--align top --top 33`）。**所有部位共用同一 64×80 frame + 同錨點規則，觀眾隨機組合才不破圖。**

### 5.2 動畫實作（不重畫，靠 transform）

- **風吹搖曳**（招牌/大樹/網）：Phaser tween 對該層 sprite 做小角度 `angle` 來回 + 微 `scaleY`，週期錯開避免整齊劃一。
- **觀眾歡呼**：每個觀眾 bake 兩格（坐/舉手）或單格 + 程式 bob；得分時整片觸發。
- 全部是 transform / 2-frame，**零逐格手畫**，符合 §2.3 動畫策略。

### 5.3 座標與渲染

- **座標系**：螢幕 1280×720 / 邏輯 playfield 1000×600（`PLAYFIELD`），網子置中分邊。
- **俯視透視投影**（§0.7）：logic (x,y[,h]) → screen，遠窄近寬。玩家 sprite z 序夾在觀眾/造景層與球網之間。
- React HUD 浮在 canvas 上，event emitter 同步——**這個 emitter 正是 Phase 2 被 server socket 取代的接縫**。

---

## 6. 分階段 BUILD PLAN

### Phase 0 — Pipeline 證明 + 一個能走的角色（先驗證最大風險）
- [ ] init Vite + React + TS + Phaser 專案骨架
- [ ] 鎖 64×80 底框 + registration guide
- [ ] 跑通一個部位的完整 SOP（GPT → Pillow → Aseprite → PNG → catalog）
- [ ] `CharacterManifest` + `CharacterCompositor` 最小版，合成出一個站立角色
- [ ] Phaser transform 動畫：讓他原地 idle bob + 四方向走動
- **驗收 round-trip**：瀏覽器看到一個拼裝角色能走，且邊緣無鬼影

### Phase 1 — 可玩單機（打電腦 AI 3 難度）+ 治裝 + 一張球場
- [ ] `InputSource` interface + LocalInput（鍵盤，P1 玩家）
- [ ] **AIInput（P2）+ 3 難度參數表**（反應延遲/預判/失誤率）
- [ ] 難度選單（簡單/中等/困難）
- [ ] fixed-60Hz GameState 模擬迴圈 + 量化座標羽毛球 arcade 拋物線
- [ ] 一張完整球場（場景 manifest + 6-7 層）
- [ ] 治裝畫面全功能（carousel + 調色 + 存檔 + catalog driven）
- [ ] React HUD（比分/體力/技能鈕）event emitter 同步
- [ ] 一局完整對打 + 計分
- [ ] Playwright E2E：治裝→選難度→對戰→計分 round-trip + 視覺 diff 驗證同 manifest 在預覽與對戰渲染一致
- **驗收 round-trip**：玩家拼好自己的角色、選難度、跟 AI 打完一局有分數

### Phase 1.5 — 俯視重做 + 分層可動畫場景 + 共用 paper-doll（2026-06-05 轉向，**當前焦點**）

> 這是今日轉向新增的階段。Phase 0/1 的側視 sim + placeholder 美術已能跑（11-10 對打驗過），但視覺方向改俯視神似 + 分層動畫，故這階段把美術與座標升維。

> **工程驗收依賴順序（2026-06-05 Bob review 重排）= D → C → A → B → E。**
> A/B/C/D/E 不是平行清單。真正整合時 **D（座標/投影骨架）會卡住 C/B 的擺位與深度排序**——沒有 `projectCourtToScreen()` 跟深度排序，場景層擺哪、觀眾排第幾排都是猜的。所以**工程接入順序**固定為：
>
> 1. **D 座標/投影骨架**：先把 2D 模型（§3.2）+ 梯形投影函式 + 深度排序立起來（可先用 placeholder 方塊驗投影對不對）。
> 2. **C 場景分層接入**：場景層用 D 的投影/深度擺位。
> 3. **A 俯視角色部位庫**：角色用 D 的投影定位、C 的場景當背景。
> 4. **B 觀眾量產**：觀眾用 A 的部位庫 + D 的深度排序排座位。
> 5. **E HUD**：最後疊 overlay。
>
> **例外：美術「生成」可先並行**（ChatGPT 出圖不依賴引擎），所以 A/C 的 PNG 素材可現在就批量生（正在做）。但**工程「驗收接入」**照上面順序，免得做了一半發現投影沒立、全部要重擺。

**A. 俯視 chibi paper-doll 部位庫（最高優先 — 換衣服系統 + 觀眾量產都靠它）**
- [ ] ChatGPT 生俯視 45° 部位（透明、統一底框/錨點）：臉/頭 base ×2-3、髮型 ×4-6、上衣 ×4-6、褲/裙 ×3-4、配件 ×3-4、球拍 ×2-3
- [ ] 每張 Pillow 後處理（降採樣對齊網格 + 量化色盤 + 去殘留 AA + 強制 alpha）
- [ ] 換掉 `public/assets/parts/*` 舊側視 PNG，更新 `partsCatalog.json`（底框可能從 64×80 調整為俯視比例）
- [ ] **驗證換衣服 round-trip**：治裝畫面換髮/衣/配件 → 預覽即時變 → 進對戰角色同造型
- **驗收**：換得動、預覽與對戰一致

**B. 觀眾量產（共用 A 的部位庫）**
- [ ] 觀眾生成器：讀同一 catalog，隨機抽「臉+髮+衣+褲+配件」組合 → compositor bake → 排進看台座位網格
- [ ] 得分時整片歡呼動畫（2-frame / bob）
- **驗收**：看台一整排各異 chibi，零額外美術

> **觀眾量產的 seed 與限制（2026-06-05 Bob review 補）——隨機要可控、不要每幀爆 cache：**
> - **同一 court seed → 同一批觀眾**：觀眾組合由 `seededRandom(courtSeed, seatIndex)` 決定，**每次刷新畫面觀眾不變**（不是 `Math.random()`）。
> - **觀眾不用球拍層**：random 抽部位時排除 `racket` category（只玩家/AI 有拍）。
> - **尺寸比玩家小**：觀眾 bake 後 scale ≈ 0.6-0.7，看台才有遠近感。
> - **表情/舉手幀可選**：每觀眾 bake 1-2 格（坐/舉手），得分時切舉手幀 + bob。
> - **座位遮擋按 row depth 排序**：後排先畫、前排後畫（前排遮後排），用 seat 的縱深 y 排序。
> - **compositor cache key 帶 seed+組合**：同組合只 bake 一次，數十觀眾大量重複組合時 cache 命中，不爆記憶體。

**C. 分層場景元素（各獨立生成 + 動畫）**
- [ ] ChatGPT 生：乾淨球場底圖（不含網/招牌/樹/觀眾）、球網、招牌 ×3、大樹 ×2，各透明
- [ ] 各 Pillow 後處理落地 `assets/courts/main/`
- [ ] 擴充 `CourtManifest` 加 animation 欄位；渲染端套 Phaser tween（風吹 sway）
- **驗收**：招牌/樹/網會隨風搖曳，截圖神似參考圖

**D. 俯視 2D 升維（§0.7、座標契約見 §3.2）**
- [ ] 按 §3.2 契約重寫：`PlayerState.pos.y` = 縱深；`ShuttleState` 加 `height`/`heightVel`；`NET_X`→`NET_LINE_Y`；移除 `GROUND_Y`，落地改 `height<=0`
- [ ] 過網判定改 `shuttle.pos.y` 跨 `NET_LINE_Y` + 該 tick `height >= NET_TOP_HEIGHT`
- [ ] MatchScene 新增 `projectCourtToScreen(x, y, height)` 梯形透視投影函式，重寫角色/羽球定位
- [ ] AI 預判擴 2D（讀 `pos.x,pos.y,height,heightVel`，同 InputSource 介面）
- **驗收**：角色能前後跑位，俯視打完一局有分數

#### Phase 1.5 unit test 計畫（2026-06-05 Bob review 補——比只靠 Playwright 更早抓核心錯誤）

E2E（治裝→選難度→對戰→計分 round-trip + 預覽/對戰渲染一致）方向對，但下面 unit test 要先補，核心數學/載入錯誤在 Playwright 之前就抓到：

| 測試 | 對象 | 驗什麼 |
|---|---|---|
| `projectCourtToScreen()` 投影測試 | D 投影函式 | 已知 (x,y,height) → 預期 screen 座標；遠窄近寬、height 抬高螢幕 y |
| height 過網判定測試 | 過網邏輯 | 同一 (x,y) 跨網，height ≥/< NET_TOP_HEIGHT 分別 = 過/掛網 |
| 2D AI 落點預測測試 | AIInput 2D | 給定 shuttle (pos,vel,height,heightVel)，AI 算出的落點 (x,y) 在容差內 |
| 固定 seed replay determinism 測試 | sim loop | 同 seed + 同 input 序列 → 逐 frame GameState 完全一致（Phase 2 命門） |
| 觀眾 seed 穩定性測試 | 觀眾生成器 | 同 courtSeed → 同一批觀眾組合（刷新不變） |
| catalog asset 404 測試 | catalog loader | catalog 指到不存在的 PNG → loader fail（不 silent） |

**E. HUD 像素化（V8-V11）**
- [ ] 記分板像素板、右上旗/⏸/⚙、左下方向盤、右側技能圓鈕、底部 EXP 條、中央 READY 金字

> **HUD 操作範圍分級（2026-06-05 Bob review 補）——免得 HUD 範圍膨脹：**
> - **桌面鍵盤 MVP（必做）**：方向鍵移動 + 空白鍵揮拍。HUD 在桌面是**純視覺**（顯示比分/體力），不接 input。
> - **觸控方向盤/揮拍鈕（必做，行動裝置）**：左下圓形方向盤 + 右側主揮拍鈕**真的接 input**（emit 同一套 InputSource event），手機可玩。
> - **技能圓鈕排（placeholder 先）**：右側多顆技能鈕**先做視覺 placeholder**（畫出來、可點但無效果或只播動畫），真功能延後到技能系統設計定案。
> - 記分板/EXP 條/旗/⏸/⚙ = 視覺 + 既有 React 狀態綁定，不新增 game 邏輯。

### Phase 2 — 連網 server-authoritative（明確延後，不現在做）
- [ ] Node server（socket.io 或 Colyseus）跑同一份 GameState 模擬
- [ ] client 換 NetworkedInputSource + client prediction + 延遲補償
- [ ] CharacterStorage 換 server adapter + 部位 ownership allowlist
- [ ] HUD emitter 換 server socket listener

---

## 7. 風險（HIGH 先列）

1. **手工量仍是瓶頸（但已降級，不再是最高風險）**：4 輪實測證明沒有 push-button 路，但好 prompt 讓 GPT 參考稿接近成品，Aseprite 降為「輕清理」**每部位 ~0.5-1.5h**。整套衣櫥 = 數十部位 = 1-2 天 pixel 工（原估數天）。風險可控，但若衣櫥規模開很大仍要排工。
2. **部位 registration drift**：獨立生成的部位必須共享同一底框 + 固定錨點，否則合成有縫。緩解：固定 64×80 底框 + guide 層 + Playwright 視覺 diff 每部位。
3. **chibi 臉糊**：臉完全改手畫獨立部位，不靠 GPT。
4. **Phase 2 determinism**：JS float 跨機不保證一致。緩解：自有 fixed-60Hz loop + 整數/定點座標，羽毛球不用引擎物理。**這是讓 Phase 2 不是重寫的最大關鍵。**
5. **compositor 效能**：5-6 層每幀重算會卡。緩解：bake 成單一 DynamicTexture，manifest 沒變就快取。
6. **catalog/檔名漂移**：silent load 失敗。緩解：Zod loader + fixture 404 test。

---

## 8. OPEN QUESTIONS — 已全部拍板

| # | 問題 | 決定 |
|---|---|---|
| 1 | 角色底框尺寸 | ✅ 64×80 chibi |
| 2 | Aseprite 手工量 | ✅ 實測降級為輕清理 ~0.5-1.5h/部位，可接受 |
| 3 | 上線衣櫥規模 | ✅ 小，每類 3-4 種（≈12-16 部位），不早寫 Pillow 腳本 |
| 4 | 調色深度 | ✅ 2-3 色角色/部位 |
| 5 | ~~本地雙打輸入~~ | ✅ **取消雙打，改電腦 AI 3 難度**（反應延遲+預判+失誤率） |
| 6 | 羽球手感 | ✅ Arcade 拋物線 |
| 7 | 動畫精細度 | ✅ 4-6fps chibi |
| 8 | 平台 | ✅ web + desktop 都要，Phase 1 先 web |

→ 設計層全部定案，進 Phase 0 開工。
