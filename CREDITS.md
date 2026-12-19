# 第三方资源致谢与许可证 CREDITS

本项目的前端第三方库已下载到 `project/vendor/` 本地引用，可离线运行。
以下许可证信息均以各库自带的 LICENSE 文件或 `package.json` 的 license 字段为准，未作主观推断。

## 1. MediaPipe Hands

- 名称：@mediapipe/hands
- 版本：0.4.1675469240
- 来源：https://www.npmjs.com/package/@mediapipe/hands （运行时原地址 https://unpkg.com/@mediapipe/hands@0.4.1675469240）
- 本地路径：project/vendor/hands/
- 许可证：Apache-2.0
- 依据：该包 `package.json` 的 `"license": "Apache-2.0"` 字段；包内未附独立 LICENSE 文件。

## 2. MediaPipe Camera Utils

- 名称：@mediapipe/camera_utils
- 版本：0.3.1675466862
- 来源：https://www.npmjs.com/package/@mediapipe/camera_utils （运行时原地址 https://unpkg.com/@mediapipe/camera_utils@0.3.1675466862）
- 本地路径：project/vendor/camera_utils/
- 许可证：Apache-2.0
- 依据：该包 `package.json` 的 `"license": "Apache-2.0"` 字段；包内未附独立 LICENSE 文件。

## 3. Tone.js

- 名称：tone
- 版本：14.8.49
- 来源：https://www.npmjs.com/package/tone （运行时原地址 https://unpkg.com/tone@14.8.49/build/Tone.js）
- 本地路径：project/vendor/tone/
- 许可证：MIT，Copyright (c) 2014-2020 Yotam Mann
- 许可证文件：project/vendor/tone/LICENSE.md
- 备注：打包文件旁另有 project/vendor/tone/build/Tone.js.LICENSE.txt，记录其构建所合并依赖的许可证。

## 4. Three.js

- 名称：three
- 版本：0.160.0
- 来源：https://www.npmjs.com/package/three （运行时原地址 https://unpkg.com/three@0.160.0/build/three.min.js）
- 本地路径：project/vendor/three/
- 许可证：MIT，Copyright © 2010-2023 three.js authors
- 许可证文件：project/vendor/three/LICENSE

## 字体（拉丁子集已本地化）

- Cormorant Garamond、Barlow Condensed 的拉丁 `woff2` 子集位于 `project/vendor/fonts/`，由 Google Fonts 提供；两者均为 SIL Open Font License (OFL)，许可证文件分别为 `CORMORANT-OFL.txt`、`BARLOW-OFL.txt`。
- 中文字符未打包完整字库，继续使用 `tokens.css` 中的宋体 / 苹方 / 微软雅黑等系统字体回退。
- 断网或本地字体加载失败时，页面回退到系统字体，不影响文字显示。
