# HANDOFF.md — 手势音乐花园 / 手势音乐交互系统交接文档

> 最后核对时间：2026-12-19  
> 核对基线提交：`bdc5b3517780f49f86d12003fd6f4cc9656649a8`  
> 本文档供后续 Agent / 开发者接手使用。修改代码前先读本文档，再用 `git status` 和 `git log` 核对当前工作区。

---

## 1. 项目概述

### 1.1 定位

本项目是一个基于摄像头手势识别的 Web 音乐交互与可视化系统，毕业设计方向为“基于手势识别的 Web 音乐交互与可视化”。系统使用浏览器摄像头和 MediaPipe 手部关键点识别，将七组手势映射为 Do–Si 音符，并结合 Tone.js 合成音色、Three.js 粒子视觉、学习模式、创作录制、本地作品库和轻量社区后端。

项目当前以**本地演示和毕业设计开发**为主，前端无需打包，后端为可选的 Node.js + SQLite 社区服务。

### 1.2 用户使用路径

1. 启动本地服务后访问 `http://127.0.0.1:3000/project/index.html`。
2. 点击启动页按钮，授权摄像头并恢复浏览器 AudioContext。
3. 在“探索 / 学习 / 创作 / 社区”等模式间切换。
4. 手心正对摄像头，按当前手势规则演奏；每奏一音后通常需要握拳复位，再奏下一音。
5. 学习模式可选择曲目、跟随提示练习；创作模式可录制音符事件、回放并保存到本地作品库；社区功能需要后端服务和账号登录。

### 1.3 当前核心能力

- MediaPipe Hands 单手部关键点识别、手势防抖、握拳复位和长音保持状态机。
- Explore、Learn、Create、Community 等前端模块。
- 多引擎音色系统：`synth`、`mono`、`fm`、`pluck`、`wave`；旧预设可迁移到 v3。
- `wave` 波表合成引擎：代码生成波表、双振荡器、低音层、滤波/音量包络、单 LFO 和常用效果器。
- 学习模式：基础音阶、《茉莉花》节选、《弥渡山歌·山对山段》；正确率、用时、曲目八度圆点和空格全局高音切换。
- 创作模式：音符事件录制、暂停/停止、回放、IndexedDB 本地作品库、JSON 导入导出相关数据校验。
- 全局空格键默认音 / 高音切换；录制事件可保存可选 `octave` 字段。
- Three.js 粒子视觉、主题变量、冰蓝默认主题、视觉工作室和几何主题扩展。
- Express + SQLite 社区后端：注册登录、JWT、作品/评论/点赞、音色分享、管理员权限、种子与重置脚本。
- 第三方前端依赖和拉丁字体子集已本地化，核心页面可在无 CDN 情况下加载。

---

## 2. 技术栈

### 2.1 前端

- 原生 HTML、CSS、JavaScript（ES 全局脚本，无 TypeScript、无前端框架、无打包器）。
- 浏览器原生 API：MediaDevices、Web Audio 相关能力、IndexedDB、Canvas/DOM、Fetch。
- MediaPipe Hands `0.4.1675469240` 与 Camera Utils `0.3.1675466862`，本地位于 `project/vendor/hands`、`project/vendor/camera_utils`。
- Tone.js `14.8.49`，本地位于 `project/vendor/tone`。
- Three.js `0.160.0`，本地位于 `project/vendor/three`。
- 拉丁字体子集位于 `project/vendor/fonts`，许可证同目录；中文使用系统字体回退。

### 2.2 后端

- Node.js + Express `4.x`。
- SQLite + `better-sqlite3`。
- JWT（`jsonwebtoken`）、密码哈希（`bcryptjs`）。
- CORS、`express-rate-limit`。
- `nodemon` 仅作为开发依赖。

### 2.3 数据与存储

- 浏览器 IndexedDB：本地作品 / 自定义音色存储。
- SQLite：`server/data/app.db`，运行时数据库，已被 `server/.gitignore` 忽略。
- 作品事件 JSON 格式见 `docs/works-data-format.md`。
- 音色预设当前格式版本为 v3，前端清洗在 `project/src/19-timbre.js`，服务端镜像校验在 `server/lib/sanitize-preset.js`。

### 2.4 明确未使用 / 未完成的技术

- 无 React、Vue、Vite、Webpack、Rollup 等前端框架或构建工具。
- 无 TypeScript。
- 无自动化测试框架、无前端 lint/build/test 脚本。
- `sampler` 真乐器采样引擎只保留枚举/拒绝逻辑，未接入真实采样音频。
- 未发现独立左手和弦引擎。
- “快速捏音色”、风格条、惊喜随机、撤销重做、A/B 对比、双预设混合滑块等需求未形成完整实现；`A/B` 字样主要指 wave 引擎的 A/B 振荡器。

---

## 3. 目录结构

```text
demo-new/
├── .gitignore                 # 2026-12-19 新增的根级通用忽略规则
├── HANDOFF.md                 # 本交接文档
├── README.md                  # 简短说明
├── DEVLOG.md                  # 开发日志，细节较多但部分早期规则已被后续提交覆盖
├── CREDITS.md                 # 第三方依赖、字体与许可证说明
├── 启动社区.bat               # Windows 一键安装依赖（首次）、启动服务并打开浏览器
├── assets/                    # 图片、启动封面等静态资源
├── archive/                   # 2026-12-19 归档的旧单文件 demo 与 README1
├── docs/
│   ├── works-data-format.md   # 作品 JSON / octave 字段格式说明
│   └── test-notes/            # 历史 txt 测试记录
├── project/                   # 前端静态站点
│   ├── index.html
│   ├── 项目结构说明.md         # 早期模块说明，未覆盖 17 之后的社区/音色/后端内容
│   ├── styles/
│   │   ├── tokens.css         # 颜色、字体、主题 CSS 变量
│   │   ├── main.css           # 主样式
│   │   └── visual.css         # 视觉工作室/扩展主题样式
│   ├── vendor/                # 本地化第三方库和字体
│   │   ├── hands/
│   │   ├── camera_utils/
│   │   ├── tone/
│   │   ├── three/
│   │   └── fonts/
│   └── src/
│       ├── 00-event-bus.js        # AppBus 事件总线
│       ├── 01-config.js           # 手势/视觉等配置阈值
│       ├── 02-scene.js            # Three.js 场景
│       ├── 03-particles.js        # 粒子系统
│       ├── 04-visual-state.js     # 视觉状态
│       ├── 05-animate.js          # 渲染循环
│       ├── 06-gesture.js          # 纯手势分类函数
│       ├── 07-note-styles.js      # 音符颜色/简谱/PitchState
│       ├── 08-audio.js            # 早期音频订阅入口
│       ├── 09-gesture-state.js    # 防抖、握拳复位、长音保持状态机
│       ├── 10-carousel.js         # 手势教程轮播
│       ├── 11-learn.js            # 学习模式、曲目、计时与正确率
│       ├── 12-create.js           # 创作录制/回放/作品交互
│       ├── 13-mode-switch.js     # 模式切换
│       ├── 14-boot.js             # 启动摄像头、Tone、MediaPipe
│       ├── 15-resize.js
│       ├── 16-status-ui.js
│       ├── 17-keyboard.js         # 数字键测试事件 + 空格音高切换
│       ├── 18-works-store.js      # IndexedDB 作品库与本地 normalize
│       ├── 19-timbre.js           # 音色预设、迁移、校验、音频链和八度偏移
│       ├── 20-preset-store.js     # IndexedDB 音色库
│       ├── 21-timbre-panel.js     # 音色面板
│       ├── 22-theme.js            # 主题切换
│       ├── 23-api-client.js       # 后端 API 客户端
│       ├── 24-community.js        # 社区页面与试听链
│       └── 25-wavetable.js        # wave 波表合成引擎
└── server/                    # Express + SQLite 后端
    ├── index.js               # API 路由、限流、静态托管
    ├── config.js              # 端口、CORS、限制、JWT 环境变量配置
    ├── db.js                  # SQLite 连接/建表迁移
    ├── schema.sql
    ├── seed.js                # 幂等种子数据
    ├── reset.js               # 重置数据库
    ├── package.json
    ├── package-lock.json
    ├── data/                  # 运行时 SQLite，已忽略
    ├── routes/
    │   ├── auth.js
    │   ├── works.js
    │   └── timbres.js
    ├── lib/
    │   ├── limits.js
    │   ├── sanitize-work.js
    │   └── sanitize-preset.js
    └── middleware/
        ├── auth.js
        └── error.js
```

---

## 4. 核心功能与实现逻辑

### 4.1 摄像头与手势输入

- `14-boot.js` 在用户点击后请求摄像头，优先选择非虚拟视频设备，并设置打开超时。
- MediaPipe 结果进入 `06-gesture.js` 做关键点几何分类，再由 `09-gesture-state.js` 做稳定帧、握拳复位、门控和长音保持。
- 当前手势规则以用户当轮确认和当前代码为准：
  - Do：五指张开。
  - Re：单拇指。
  - Mi：单食指。
  - Fa：食指 + 中指。
  - Sol：食指 + 中指 + 无名指。
  - La：食指 + 中指 + 无名指 + 小指。
  - Si：食指 + 拇指。
  - 握拳 / 无有效手指组合：复位或保持逻辑由状态机决定。
- `01-config.js` 中有 Si 拇指分离迟滞等阈值；`06-gesture.js` 处理分类迟滞和临界拇指态；`09-gesture-state.js` 避免未握拳复位期间的抖动切断 Mi 长音。
- 手势模块通过 `AppBus` 发送 `gesture:note`、`gesture:release` 等事件，不直接操作音频、学习或创作 UI。

### 4.2 音符、音高与音频

- `07-note-styles.js` 保存 Do–Si 的音名、颜色和简谱数字，并提供全局 `PitchState`（`0` 默认 / `1` 高音）。
- `19-timbre.js` 的 `shiftNoteName(note, overrideOctave)` 在起音瞬间叠加：
  - 预设自身 `octaveShift`；
  - 事件 / 学习模块显式八度；
  - 未显式传入时的全局 `PitchState.octave`。
- 已响的音不会因切换全局八度而中途变调；切换只影响后续 trigger。
- 音频输出经过共享 `voiceGain`、效果器和限幅器；拨弦淡出后会在下次起音恢复增益，避免共享增益停在 0 导致后续无声。
- `wave` 引擎位于 `25-wavetable.js`，包含波表变形、多层叠加、散开、立体声宽度、低音层、滤波包络、音量包络和 LFO。
- 社区试听在 `24-community.js` 内有独立试听链，不替换当前弹奏音色。

### 4.3 学习模式

- 入口为 `index.html` 的学习 Tab 和 `11-learn.js`；`13-mode-switch.js` 调用 `enterLearn()`。
- 状态仍为 `idle | demo | practice | done`。
- 曲目由 `SONGS` 数组维护；字符串默认八度 0，也可用 `[音名, 八度]` 表示低音 / 高音。
- 当前曲目：基础音阶、《茉莉花（节选）》、《弥渡山歌·山对山段》。
- 学习判定只比较音名，不要求特定八度手势；曲目八度影响示范和弹对后的发声、卡片圆点。
- 空格切换在学习页可用；学习页显示全局音高提示。输入框、下拉框等可编辑目标聚焦时，空格仍交给控件。
- 完成后显示正确率和练习用时；当前没有节奏评分或等待/节奏双模式。

### 4.4 创作、录制与作品数据

- `12-create.js` 录制的核心事件包含 `note`、可选 `octave`、`startMs`、`endMs`。
- `note` 保持 `do/re/...` 原值，旧作品没有 `octave` 时按 0 处理。
- 回放按事件自身八度发声和显示，不跟随当前空格状态。
- `18-works-store.js` 负责 IndexedDB 与本地 normalize；`server/lib/sanitize-work.js` 负责服务端校验。
- 数据格式文档：`docs/works-data-format.md`。
- 导入 JSON、服务端和本地校验均只接受 `octave` 为 `0` 或 `1`；学习曲目内部可使用 `-1` 等曲谱八度，但这不是社区作品事件字段格式。

### 4.5 视觉与主题

- `02-scene.js`、`03-particles.js`、`05-animate.js` 构成 Three.js 粒子舞台。
- `22-theme.js` 和 `tokens.css` 管理主题色；当前默认冰蓝。
- `project/src/visual/` 为后续新增的视觉工作室、视觉桥接、默认配置、管理器、面板和几何主题。
- 学习模式视觉由 `11-learn.js` 中的 `pulse` / `VisualMusic` 桥接触发，不直接依赖 Three.js 内部对象。

### 4.6 社区后端

- `server/index.js` 同源托管 `/project` 与 `/assets`，API 前缀为 `/api`。
- 路由：
  - `/api/auth`：注册、登录、当前用户。
  - `/api/works`：作品列表、详情、发布、删除、点赞、评论等。
  - `/api/timbres`：音色分享与列表。
- JWT 通过 `Authorization: Bearer ...` 传递；管理员和作者权限在中间件 / 路由中判断。
- `seed.js` 创建演示数据，`reset.js` 重建数据；账号密码应直接查看本地脚本或向作者确认，不应写入公开文档。
- `server/data/`、`node_modules/`、`*.log` 已由 `server/.gitignore` 忽略。

---

## 5. 当前开发进度

### 5.1 Git 基线

当前 HEAD：

```text
bdc5b35 更新启动封面黑胶唱片设计
```

`e840cf7..HEAD` 的主要提交（新到旧）：

```text
bdc5b35 更新启动封面黑胶唱片设计
f9696b8 修正本地启动脚本提示
8ac15c2 新增视觉工作室与几何主题，默认主题改为冰蓝
33c39e8 新增空格键高低八度切换与录制字段
d337979 新增波表合成音色并修复手势与发声问题
```

### 5.2 已完成的大块内容

- 七手势 + 握拳复位 + 手势状态机和 Mi/Si 迟滞修复。
- Explore / Learn / Create 三模式基础闭环。
- 事件录制、本地作品库、作品 JSON 导入和 `octave` 兼容。
- Tone.js 多引擎、v3 音色格式、wave 波表合成、音色面板和服务端校验。
- 空格全局音高切换、简谱 CSS 高音点、学习 / 创作 / 回放 / 文档接线。
- 社区后端、JWT、作品评论点赞、音色广场、管理员能力、种子脚本。
- 前端依赖本地化、Windows 启动脚本、启动封面和视觉主题扩展。

### 5.3 本次 HANDOFF 生成时的未提交改动

工作区并非干净状态。除本次工程规范改动外，还包含紧邻的学习模块迭代和文件归档：

- 学习曲目选择、用时、《弥渡山歌》八度数据、学习页空格切换。
- `project/index.html`、`project/src/11-learn.js`、`project/src/17-keyboard.js`、`project/styles/main.css` 的未提交修改。
- `DEVLOG.md` 追加记录。
- `11.21更新.txt`、`11.26.txt` 移至 `docs/test-notes/`；`README1.txt`、`demo1.html` 移至 `archive/`（Git 重命名已暂存）。
- 本次新增根 `.gitignore`、`HANDOFF.md`、本地字体文件和 `project/styles/fonts.css`，并更新 `CREDITS.md`。

接手时先 `git status`，不要用重置、清理或批量提交覆盖这些改动。

### 5.4 尚未完成 / 需人工验收

- 手势阈值、Mi/Si 真机识别、长音保持仍需摄像头真人复测。
- wave 音色、长时间弹奏、社区试听和爆音 / 咔嗒声需真实浏览器与耳机验收。
- 学习模式目前以音名序列和错误次数为主，没有节奏准确度评分。
- 可选实时波形小窗未实现。
- “快速捏音色”系列交互未完整实现。
- 左手和弦、真实乐器采样、WAV 导出 / 分享码等早期规划不能视为已完成，除非接手时重新在代码中核实。
- 最新若干视觉工作室 / 启动封面提交的浏览器回归范围有限，需人工查看页面排版。

---

## 6. 项目运行方式

### 6.1 环境

- 当前机器核对版本：Node `v22.23.2`、npm `10.9.8`。
- `server/package.json` 未声明 `engines`，因此不能从仓库确认最低 Node 版本；`better-sqlite3` 为原生模块，Node 大版本变化时可能需要预编译包或本地构建工具。
- 包管理器为 npm，锁文件是 `server/package-lock.json`（lockfileVersion 3）。根目录没有 `package.json`。

### 6.2 Windows 一键启动

双击根目录：

```text
启动社区.bat
```

脚本会进入 `server/`；若 `node_modules` 不存在则执行 `npm install`，随后运行 `node index.js`，延迟打开：

```text
http://127.0.0.1:3000/project/index.html
```

### 6.3 手动启动

```powershell
cd server
npm install        # 仅首次或依赖变化时
npm start
```

开发模式：

```powershell
cd server
npm run dev
```

数据库脚本：

```powershell
npm run seed       # 写入 / 补齐种子数据
npm run reset      # 重置数据库（按脚本提示操作，注意会清数据）
```

### 6.4 构建与测试

- 没有根级构建命令，没有前端打包步骤。
- `server/package.json` 只有 `start`、`dev`、`seed`、`reset`，没有 `build` 或 `test`。
- 因此不要声称执行过 `npm run build` / `npm test`。
- 可做的轻量验证：

```powershell
node --check project/src/<改动文件>.js
node --check server/<改动文件>.js
git diff --check
```

完整功能仍需浏览器、摄像头、音频和后端联调。

---

## 7. 已知问题与注意事项

1. **摄像头权限**：必须在 `localhost`、`127.0.0.1` 或 HTTPS 等安全上下文中授权；虚拟摄像头、设备占用和系统隐私设置可能导致打开失败。
2. **音频自动播放限制**：浏览器要求用户手势后才能 `Tone.start()`；启动按钮同时承担恢复 AudioContext 的作用。
3. **手势状态机敏感**：修改 `06/09/01` 前先阅读 `experience/gesture-mapping-current.md` 或等价交接记录；不要按 DEVLOG 早期递增组合表把 Mi/Si 改回旧方案。
4. **原生依赖安装**：`better-sqlite3` 安装时存在 `prebuild-install || node-gyp rebuild --release`；离线、Node ABI 不匹配或缺少编译工具时可能失败。不要为了绕过问题擅自升级 / 替换依赖。
5. **性能**：MediaPipe、Three.js、多振荡器 / 多层音色和效果链同时运行会占用 CPU；调参应尽量只更新节点参数，避免每次拖动都重建合成器。
6. **外部资源**：核心 JS 库和拉丁字体已本地化；中文字体仍依赖系统字体。服务端锁文件包含 npm 镜像和依赖赞助页面 URL，属于锁文件元数据，不是运行时外部服务。
7. **后端安全**：`server/config.js` 提供仅用于本地开发的 JWT 回退密钥；公网部署必须设置 `JWT_SECRET`，并按部署环境调整 `HOST`、CORS、数据库备份和反向代理 / HTTPS。
8. **数据兼容**：旧作品、旧音色预设必须继续可用；新增字段要提供缺省值、范围清洗和服务端镜像校验，不能把未知字段直接当作非法数据整体拒绝。
9. **社区回放**：作品回放使用事件自身 `octave`，不要错误地改成跟随当前空格状态；学习模块的全局空格叠加是单独产品规则。
10. **文档时效**：`project/项目结构说明.md` 主要覆盖早期 00–16 模块；17 之后的音高、作品库、音色、API、社区和 wave 引擎以当前代码、`DEVLOG.md` 后半部分和本文档为准。

---

## 8. 后续开发建议（仅建议，不是已完成功能）

1. 优先做真机回归：七手势、Mi/Si 迟滞、握拳复位、Mi 长音、空格切换、学习曲目和作品回放。
2. 为作品 sanitize、octave 归一、预设迁移补充可重复运行的 Node 测试脚本；当前缺少自动化测试。
3. 若继续学习模块，可增加节奏判定、曲目速度配置和更多曲目，但应保持事件数据格式兼容。
4. “快速捏音色”、音色 A/B、随机变化、撤销重做等功能应先复用 `21-timbre-panel.js` 现有控件和 `19-timbre.js` 参数清洗，避免第二套状态源。
5. 若需要 WAV 导出，优先基于已录制事件 / OfflineAudioContext 渲染，不建议恢复旧的麦克风内录方案。
6. 部署前补充生产环境变量说明、数据库备份策略、进程守护和 HTTPS。
7. 若新增采样或左手和弦，先明确资源许可证、音频体积、事件协议和服务端校验，再改代码。

---

## 9. Agent 接手规则

1. 开始前完整阅读本文件，并运行：

   ```powershell
   git status --short
   git log --oneline -10
   ```

2. 不覆盖、不重置、不提交用户尚未确认的修改；尤其注意当前工作区可能同时存在学习功能、文件归档、DEVLOG 和工程规范改动。
3. 遵循用户当轮明确要求；没有要求重构时，不调整目录、不批量格式化、不升级依赖、不执行未经审查的 `npm install` / `npm audit fix --force`。
4. 手势映射、音频发声、作品数据格式和服务端校验属于高耦合区域；修改前先追踪调用方，修改后说明影响范围和人工验证步骤。
5. 不把计划功能写成已完成；无法从代码、命令输出或文件中确认的内容标记为“待验证 / 待作者补充”。
6. 修改 JS 后至少运行对应 `node --check`；涉及样式、HTML、摄像头或音频时，明确告知需要浏览器人工验证。
7. 不提交 Git，除非用户当轮明确要求；提交信息应准确列出功能、修复和文档 / 文件移动。
8. 每次完成实质任务后，向用户列出：
   - 修改 / 新增 / 移动的文件；
   - 修改原因；
   - 已执行的验证及结果；
   - 未验证项、遗留风险和下一步人工测试方法。
9. 若架构、启动命令、数据格式、依赖或目录发生长期变化，完成任务后同步更新本文件；临时调试信息不要写入 HANDOFF。
