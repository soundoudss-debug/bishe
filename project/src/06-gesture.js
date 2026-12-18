// ========== 手势识别 ==========
// 新规则（手心正对镜头）：
//   Do 五指张开 | Re 单拇指 | Mi 单食指 | Fa 单中指 | Sol 单无名指 | La 单小指 | Si 拇指+食指
//   握拳 = 复位态（不发声）；每奏一音后必须先握拳复位才能奏下一音。
const videoEl = document.getElementById('video');
const statusEl = document.getElementById('status');
const warningEl = document.getElementById('gesture-warning');

const dist3d = (a, b) =>
    Math.hypot(a.x - b.x, a.y - b.y, (a.z || 0) - (b.z || 0));

function isOpenPalm(lm) {
    const wrist = lm[0];
    const fourFingers = [[8,6], [12,10], [16,14], [20,18]];
    const fingersExtended = fourFingers.every(([tip, pip]) =>
        dist3d(lm[tip], wrist) > dist3d(lm[pip], wrist) * CONFIG.gesture.openPalmFingerRatio);
    const palmWidth = dist3d(lm[5], lm[17]);
    const thumbExtended = dist3d(lm[4], lm[17]) > palmWidth * CONFIG.gesture.openPalmThumbRatio;
    return fingersExtended && thumbExtended;
}

function isThumbOnly(lm) {
    const wrist = lm[0];
    const palmWidth = dist3d(lm[5], lm[17]);
    const othersFolded = [[8,6], [12,10], [16,14], [20,18]]
        .every(([tip, pip]) => dist3d(lm[tip], wrist) < dist3d(lm[pip], wrist));
    // 拇指外展：拇指尖远离手腕与食指根
    const thumbOut =
        dist3d(lm[4], wrist) > dist3d(lm[2], wrist) * CONFIG.gesture.thumbOutWristRatio &&
        dist3d(lm[4], lm[5]) > palmWidth * CONFIG.gesture.thumbOutPalmRatio;
    // 拇指与食指分离：Re 拇指外展时距离大；握拳时拇指贴食指，距离小
    const thumbApart = dist3d(lm[4], lm[6]) > palmWidth * CONFIG.gesture.thumbSeparateRatio;
    return othersFolded && thumbOut && thumbApart;
}

// 拳头（fist）：四指全部弯曲 + 拇指贴手不外展。与 isThumbOnly 靠同一阈值互斥，
// 在分类顺序中优先于 Re，避免握拳被误判成 Re/Si
function isFist(lm) {
    const wrist = lm[0];
    const palmWidth = dist3d(lm[5], lm[17]);
    const allFolded = [[8,6], [12,10], [16,14], [20,18]]
        .every(([tip, pip]) => dist3d(lm[tip], wrist) < dist3d(lm[pip], wrist));
    const thumbTucked = dist3d(lm[4], lm[6]) < palmWidth * CONFIG.gesture.thumbSeparateRatio;
    // 握拳瞬间清空四指迟滞状态，保证复位后下一音从"进入门槛"干净判定，无状态残留
    if (allFolded && thumbTucked) resetFingerHeld();
    return allFolded && thumbTucked;
}

// PIP 关节处夹角：MCP→PIP 与 PIP→DIP 两段的夹角，伸直时接近 180°，弯曲时变小
function angleAtJoint(mcp, pip, dip) {
    const v1 = { x: mcp.x - pip.x, y: mcp.y - pip.y, z: (mcp.z || 0) - (pip.z || 0) };
    const v2 = { x: dip.x - pip.x, y: dip.y - pip.y, z: (dip.z || 0) - (pip.z || 0) };
    const dot = v1.x * v2.x + v1.y * v2.y + v1.z * v2.z;
    const n1 = Math.hypot(v1.x, v1.y, v1.z);
    const n2 = Math.hypot(v2.x, v2.y, v2.z);
    if (n1 === 0 || n2 === 0) return 0;
    const cos = Math.max(-1, Math.min(1, dot / (n1 * n2)));
    return Math.acos(cos) * 180 / Math.PI;
}

// 四指的迟滞状态：记录上一帧每根手指是否伸出，实现双门槛、防临界横跳
const fingerHeld = { index: false, middle: false, ring: false, pinky: false };
// Si 拇指外展的迟滞状态（独立于 Re，避免改动 Do/Re 判定）
let siThumbHeld = false;

function resetFingerHeld() {
    Object.keys(fingerHeld).forEach(k => { fingerHeld[k] = false; });
    siThumbHeld = false;
}

// 带独立阈值与迟滞的单指判定（四指均使用，参数组在 CONFIG.gesture 中按指配置）
function fingerExtendedHysteresis(lm, tip, dip, pip, mcp, params, heldKey) {
    const wrist = lm[0];
    const ratio = dist3d(lm[tip], wrist) / dist3d(lm[pip], wrist);
    const straight = dist3d(lm[tip], mcp) > dist3d(lm[pip], mcp) * params.straightRatio;
    const angle = angleAtJoint(lm[mcp], lm[pip], lm[dip]);

    // 强信号：当前收起时，满足"进入门槛"才伸出
    const strong = ratio > params.wristOn || straight || angle > params.angleOn;
    // 维持信号：当前伸出时，只要还满足更宽松的"收回门槛"就保持伸出
    const keep = ratio > params.wristOff || angle > params.angleOff;

    let held = fingerHeld[heldKey];
    if (!held && strong) held = true;
    else if (held && !keep) held = false;
    fingerHeld[heldKey] = held;
    return held;
}

// 拇指是否收拢（Mi-Fa-Sol-La 各姿势与拳头均要求拇指收拢）
// 与 isThumbOnly 采用同一组阈值、严格互斥：拇指贴食指即判收拢
function isThumbFolded(lm) {
    const wrist = lm[0];
    const palmWidth = dist3d(lm[5], lm[17]);
    const nearPalm = dist3d(lm[4], lm[5]) < palmWidth * CONFIG.gesture.thumbOutPalmRatio ||
                     dist3d(lm[4], wrist) < dist3d(lm[2], wrist) * CONFIG.gesture.thumbOutWristRatio;
    const nearIndex = dist3d(lm[4], lm[6]) < palmWidth * CONFIG.gesture.thumbSeparateRatio;
    return nearPalm || nearIndex;
}

// Si：拇指外展 + 食指伸出，中指/无名指/小指三指收拢。
// 与 Re（四指全收）靠"食指是否伸出"互斥；与 Mi 靠拇指外展迟滞互斥：
// 只有拇指明确外展（进入门槛更严）才判 Si，临界/收拢一律留给 Mi，防止 Mi 被抢判。
function isThumbIndex(lm) {
    const G = CONFIG.gesture;
    const wrist = lm[0];
    const palmWidth = dist3d(lm[5], lm[17]);
    const restFolded = [[12,10], [16,14], [20,18]]
        .every(([tip, pip]) => dist3d(lm[tip], wrist) < dist3d(lm[pip], wrist));

    const wristOut =
        dist3d(lm[4], wrist) > dist3d(lm[2], wrist) * G.thumbOutWristRatio;
    const palmOut =
        dist3d(lm[4], lm[5]) > palmWidth * G.thumbOutPalmRatio;
    // 拇指尖到食指第二关节的分离度（倍掌宽），Si/Mi 的关键分界，带进入/保持双门槛
    const sep = dist3d(lm[4], lm[6]) / palmWidth;

    if (!siThumbHeld) {
        siThumbHeld = wristOut && palmOut && sep > G.siThumbSepOn;
    } else {
        // 已处于 Si：允许拇指略收回、腕/掌条件略放宽，避免保持时长音在 Si/Mi 间横跳
        const keepWrist =
            dist3d(lm[4], wrist) > dist3d(lm[2], wrist) * G.thumbOutWristRatio * 0.9;
        const keepPalm =
            dist3d(lm[4], lm[5]) > palmWidth * G.thumbOutPalmRatio * 0.9;
        if (!(keepWrist && keepPalm && sep > G.siThumbSepOff)) siThumbHeld = false;
    }

    const indexOut =
        fingerExtendedHysteresis(lm, 8, 7, 6, 5, CONFIG.gesture.index, 'index');
    return restFolded && siThumbHeld && indexOut;
}

// 基于四指（食指/中指/无名指/小指）伸展组合的精细分类：
// 新规则只接受"恰好一根手指"的单指姿势，其余组合一律 none（过渡帧不发声，防误判）
function classifyFingerCombo(lm) {
    const key = [
        fingerExtendedHysteresis(lm, 8, 7, 6, 5, CONFIG.gesture.index, 'index'),       // 食指
        fingerExtendedHysteresis(lm, 12, 11, 10, 9, CONFIG.gesture.middle, 'middle'),  // 中指
        fingerExtendedHysteresis(lm, 16, 15, 14, 13, CONFIG.gesture.ring, 'ring'),    // 无名指
        fingerExtendedHysteresis(lm, 20, 19, 18, 17, CONFIG.gesture.pinky, 'pinky')   // 小指
    ].map(v => v ? 1 : 0).join('');

    // 单食指 = Mi。能走到这里说明 Si（拇指明确外展 + 食指）未成立；
    // 因此拇指处于收拢或临界中间区都按 Mi，不再因 isThumbFolded 的临界抖动返回 none 而断音。
    if (key === '1000') return 'mi';

    // 其余单指姿势（Fa/Sol/La）与拳头仍要求拇指收拢，避免 Re/Si 拇指外展串入。
    if (!isThumbFolded(lm)) return 'none';
    const map = {
        '0100': 'fa',
        '0010': 'sol',
        '0001': 'la',
        '0000': 'fist'
    };
    return map[key] || 'none';
}
