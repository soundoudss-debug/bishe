# 作品数据格式说明（Works Data Format）

> 适用模块：Create（创作模式）。本文档面向后续社区 / 作品广场模块，约定本地作品的 JSON 结构，便于直接读取、展示与交换。
> 数据格式版本：`formatVersion = 1`。纯前端、无后端。

## 1. 一句话概括

一首作品就是一个 JSON 对象：**不再保存录音文件，而是保存一串带开始、结束时间的音符事件**，再附上音色、视觉主题、标题等元信息。回放时由合成器和视觉模块按这些事件重新演奏，效果与现场手势弹奏一致。

## 2. 本地存储位置

使用浏览器 IndexedDB 持久化，刷新页面后数据仍在：

| 项 | 值 |
|----|----|
| 数据库名 | `gesture-music-db` |
| 数据库版本 | `1` |
| 对象仓库 | `works` |
| 主键 | `id`（keyPath） |

代码封装见 `project/src/18-works-store.js`（单文件版 `demo1.html` 内联了相同实现）。

## 3. 顶层字段

| 字段 | 类型 | 说明 |
|------|------|------|
| `formatVersion` | number | 数据格式版本号，当前固定为 `1`。以后结构变更时递增，用于兼容判断 |
| `id` | string | 作品唯一标识，形如 `w_xxx_xxxxxx` |
| `title` | string | 作品名称，可由用户命名；留空时自动生成 |
| `createdAt` | number | 创建时间，Unix 毫秒时间戳 |
| `updatedAt` | number | 最近更新时间（重录、裁剪、导入都会刷新），Unix 毫秒时间戳 |
| `timbre` | string | 音色标识，当前默认 `triangle-synth`，预留给以后多音色切换 |
| `visualTheme` | string | 视觉主题标识，当前默认 `default`，预留给以后多主题切换 |
| `durationMs` | number | 作品总时长，单位毫秒 |
| `notes` | array | 音符事件列表，见下 |

## 4. notes 数组元素

每个元素是一个完整的音符（从起音到释音）：

| 字段 | 类型 | 说明 |
|------|------|------|
| `note` | string | 音名，取值 `do` `re` `mi` `fa` `sol` `la` `si`（小写） |
| `octave` | number | 可选的录制八度偏移，只允许 `0`（默认音）或 `1`（高音 +1 八度）；缺省按 `0`，旧作品无需迁移 |
| `startMs` | number | 该音开始时间，毫秒，**相对录制起点** |
| `endMs` | number | 该音结束时间，毫秒，**相对录制起点**，且 `endMs >= startMs` |

时间语义：

- 所有时间都相对"录制起点"，单位毫秒，与暂停无关（暂停区间不计入时间轴）。
- 音符之间允许重叠，也允许存在空隙；空隙即弹奏中的空白。
- 经过"裁剪空白"后，第一个音的 `startMs` 会被平移到 `0`，其余时间同步平移。

## 5. 示例

```json
{
  "formatVersion": 1,
  "id": "w_lrx8k2_a1b2c3",
  "title": "我的第一首",
  "createdAt": 1733640000000,
  "updatedAt": 1733640012000,
  "timbre": "triangle-synth",
  "visualTheme": "default",
  "durationMs": 3200,
  "notes": [
    { "note": "do",  "startMs": 0,    "endMs": 600 },
    { "note": "mi",  "startMs": 800,  "endMs": 1500 },
    { "note": "sol", "startMs": 1700, "endMs": 2600 },
    { "note": "si",  "startMs": 2800, "endMs": 3200 }
  ]
}
```

## 6. 导入与校验规则

- 支持"导出为 JSON 文件"和"从 JSON 文件导入"，文件即上述对象。
- 导入时会做规范化校验（`normalizeWork`）：
  - 丢弃音名非法、时间非数字、或 `endMs < startMs` 的音符；
  - 时间取整、不能为负；`octave` 仅保留为 `0`/`1`，缺失或非法值归一为 `0`；音符按 `startMs` 升序排列；
  - 缺失的 `timbre` / `visualTheme` / `id` / `title` 自动补默认值；
  - `durationMs` 以清洗后音符的最大 `endMs` 重新计算。
- 因此社区模块只要产出符合本格式的 JSON，即可被创作模块直接导入。

## 7. 为社区模块预留的扩展点

- `timbre`、`visualTheme` 为字符串标识，社区端可据此映射音色与画面，无需改动音符结构。
- `formatVersion` 用于以后区分新旧数据；新增字段时保持旧字段含义不变即可向后兼容。
- 当前"发布到社区"按钮仅为占位，未接后端；接入后端时可直接上传 / 下载本 JSON 对象。
