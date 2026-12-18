// ========== 音色调参面板（简易/高级 + 实时调参 + 我的音色管理 + 导入导出） ==========
// 只在用户操作时调用 applyPreset 修改音频节点参数，不重建合成器、不在动画循环里轮询，
// 面板打开不会改变手势到发声的延迟。发声对外接口仍由 19-timbre 保持不变。
const timbreDock = document.getElementById('timbre-dock');
const timbreHead = document.getElementById('timbre-head');
const timbreBody = document.getElementById('timbre-body');
const timbreArrow = document.getElementById('timbre-head-arrow');

// ---------- 小工具 ----------
function h(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
}
function getPath(obj, path) {
    return path.split('.').reduce((o, k) => (o == null ? o : o[k]), obj);
}
function setPath(obj, path, val) {
    const ks = path.split('.');
    const last = ks.pop();
    ks.reduce((o, k) => o[k], obj)[last] = val;
}

// 下拉选项的中文显示
const WAVE_LABELS = { sine: '正弦 · 纯净', triangle: '三角 · 柔和', sawtooth: '锯齿 · 明亮', square: '方波 · 复古' };
const FILTER_LABELS = { lowpass: '低通 · 留住低沉', highpass: '高通 · 留住尖锐', bandpass: '带通 · 只留中段' };
// wave 波表引擎专用选项
const WT_TABLE_LABELS = { soft: '柔亮', classic: '经典', digital: '数字' };
const WT_SUB_LABELS = { sine: '正弦', triangle: '三角', square: '方波' };
const WT_ON_LABELS = { 0: '关', 1: '开' };
const LFO_TARGET_LABELS = { off: '关闭', cutoff: '截止', pitch: '音高', volume: '音量', morph: '变形' };

// 数值格式化
const FMT = {
    ms: v => Math.round(v * 1000) + ' ms',
    hz: v => Math.round(v) + ' Hz',
    cent: v => Math.round(v) + ' 音分',
    db: v => Math.round(v) + ' dB',
    n1: v => v.toFixed(1),
    n2: v => v.toFixed(2),
    int: v => String(Math.round(v))
};

// ---------- 高级参数定义（33 个，engines 决定在哪些引擎显示） ----------
const ALL = ['synth', 'mono', 'fm', 'pluck', 'wave'];
const ADV_DEFS = [
    // 声音
    { path: 'osc.wave', label: '波形', hint: '声音的底子形状', group: '声音', type: 'enum', options: WAVE_LABELS, engines: ['synth', 'mono'] },
    { path: 'osc.layers', label: '层数', hint: '几个声音叠一起', group: '声音', min: 2, max: 5, step: 1, fmt: FMT.int, engines: ['mono'] },
    { path: 'osc.spread', label: '宽度', hint: '叠音散开程度', group: '声音', min: 5, max: 60, step: 1, fmt: FMT.cent, engines: ['mono'] },
    { path: 'osc.harmonicity', label: '金属', hint: '金属感的多少', group: '声音', min: 0.5, max: 8, step: 0.1, fmt: FMT.n1, engines: ['fm'] },
    { path: 'osc.modIndex', label: '锐度', hint: '明亮尖锐程度', group: '声音', min: 0, max: 20, step: 0.5, fmt: FMT.n1, engines: ['fm'] },
    { path: 'osc.attackNoise', label: '拨噪', hint: '起拨的颗粒声', group: '声音', min: 0.1, max: 8, step: 0.1, fmt: FMT.n1, engines: ['pluck'] },
    { path: 'osc.dampening', label: '阻尼', hint: '余音衰减快慢', group: '声音', min: 500, max: 8000, step: 50, fmt: FMT.hz, engines: ['pluck'] },
    { path: 'osc.resonance', label: '共鸣', hint: '箱体共鸣多少', group: '声音', min: 0.1, max: 0.99, step: 0.01, fmt: FMT.n2, engines: ['pluck'] },

    // wave 波表引擎：振荡器 A
    { path: 'wave.oscA.table', label: 'A波表', hint: 'A 振选波表组', group: '声音', type: 'enum', options: WT_TABLE_LABELS, engines: ['wave'] },
    { path: 'wave.oscA.morph', label: 'A变形', hint: 'A 振两帧间渐变', group: '声音', min: 0, max: 1, step: 0.01, fmt: FMT.n2, engines: ['wave'] },
    { path: 'wave.oscA.layers', label: 'A层数', hint: 'A 振叠加层数', group: '声音', min: 1, max: 5, step: 1, fmt: FMT.int, engines: ['wave'] },
    { path: 'wave.oscA.spread', label: 'A散开', hint: 'A 振失谐分散', group: '声音', min: 0, max: 60, step: 1, fmt: FMT.cent, engines: ['wave'] },
    { path: 'wave.oscA.width', label: 'A宽度', hint: 'A 振立体声展开', group: '声音', min: 0, max: 1, step: 0.01, fmt: FMT.n2, engines: ['wave'] },
    { path: 'wave.oscA.level', label: 'A音量', hint: 'A 振音量占比', group: '声音', min: 0, max: 1, step: 0.01, fmt: FMT.n2, engines: ['wave'] },
    { path: 'wave.oscA.oct', label: 'A八度', hint: 'A 振八度偏移', group: '声音', min: -2, max: 1, step: 1, fmt: FMT.int, engines: ['wave'] },
    // wave 波表引擎：振荡器 B
    { path: 'wave.oscB.table', label: 'B波表', hint: 'B 振选波表组', group: '声音', type: 'enum', options: WT_TABLE_LABELS, engines: ['wave'] },
    { path: 'wave.oscB.morph', label: 'B变形', hint: 'B 振两帧间渐变', group: '声音', min: 0, max: 1, step: 0.01, fmt: FMT.n2, engines: ['wave'] },
    { path: 'wave.oscB.layers', label: 'B层数', hint: 'B 振叠加层数', group: '声音', min: 1, max: 5, step: 1, fmt: FMT.int, engines: ['wave'] },
    { path: 'wave.oscB.spread', label: 'B散开', hint: 'B 振失谐分散', group: '声音', min: 0, max: 60, step: 1, fmt: FMT.cent, engines: ['wave'] },
    { path: 'wave.oscB.width', label: 'B宽度', hint: 'B 振立体声展开', group: '声音', min: 0, max: 1, step: 0.01, fmt: FMT.n2, engines: ['wave'] },
    { path: 'wave.oscB.level', label: 'B音量', hint: 'B 振音量占比', group: '声音', min: 0, max: 1, step: 0.01, fmt: FMT.n2, engines: ['wave'] },
    { path: 'wave.oscB.oct', label: 'B八度', hint: 'B 振八度偏移', group: '声音', min: -2, max: 1, step: 1, fmt: FMT.int, engines: ['wave'] },
    // wave 波表引擎：低音层
    { path: 'wave.sub.on', label: '低开关', hint: '启用低音层', group: '声音', type: 'enum', options: WT_ON_LABELS, numeric: true, engines: ['wave'] },
    { path: 'wave.sub.shape', label: '低波形', hint: '低音层波形', group: '声音', type: 'enum', options: WT_SUB_LABELS, engines: ['wave'] },
    { path: 'wave.sub.oct', label: '低八度', hint: '低音层八度', group: '声音', min: -2, max: 0, step: 1, fmt: FMT.int, engines: ['wave'] },
    { path: 'wave.sub.level', label: '低音量', hint: '低音层音量', group: '声音', min: 0, max: 1, step: 0.01, fmt: FMT.n2, engines: ['wave'] },

    // 包络（pluck 整组不显示）
    { path: 'env.attack', label: '起音', hint: '到最响要多久', group: '包络', min: 0, max: 0.15, step: 0.001, fmt: FMT.ms, engines: ['synth', 'mono', 'fm', 'wave'] },
    { path: 'env.decay', label: '衰减', hint: '回落到保持的时间', group: '包络', min: 0.01, max: 2, step: 0.01, fmt: FMT.ms, engines: ['synth', 'mono', 'fm', 'wave'] },
    { path: 'env.sustain', label: '保持', hint: '按住时的音量', group: '包络', min: 0.1, max: 1, step: 0.01, fmt: FMT.n2, engines: ['synth', 'mono', 'fm', 'wave'] },
    { path: 'env.release', label: '释放', hint: '松手后余音长短', group: '包络', min: 0.01, max: 0.5, step: 0.01, fmt: FMT.ms, engines: ['synth', 'mono', 'fm', 'wave'] },

    // 滤波（扫动为 mono 专属；fDecay/fSustain/fRelease 放进"更多"）
    { path: 'filt.type', label: '滤波', hint: '选择滤波的方式', group: '滤波', type: 'enum', options: FILTER_LABELS, engines: ALL },
    { path: 'filt.cutoff', label: '门槛', hint: '明暗分界的位置', group: '滤波', min: 200, max: 12000, step: 50, fmt: FMT.hz, engines: ALL },
    { path: 'filt.q', label: '共振', hint: '分界附近的强调', group: '滤波', min: 0.1, max: 12, step: 0.1, fmt: FMT.n1, engines: ALL },
    { path: 'filt.fAttack', label: '扫速', hint: '滤波包络起音', group: '滤波', min: 0.001, max: 0.5, step: 0.001, fmt: FMT.ms, engines: ['mono', 'wave'] },
    { path: 'filt.fBase', label: '起点', hint: '扫动起始频率', group: '滤波', min: 80, max: 2000, step: 10, fmt: FMT.hz, engines: ['mono'] },
    { path: 'filt.fOctaves', label: '扫幅', hint: '扫动范围大小', group: '滤波', min: 1, max: 7, step: 0.1, fmt: FMT.n1, engines: ['mono'] },
    { path: 'filt.amt', label: '滤深', hint: '滤波包络强度', group: '滤波', min: -4, max: 4, step: 0.1, fmt: FMT.n1, engines: ['wave'] },
    { path: 'filt.fDecay', label: '扫衰', hint: '滤波包络衰减', group: '更多', min: 0.01, max: 2, step: 0.01, fmt: FMT.ms, engines: ['mono', 'wave'] },
    { path: 'filt.fSustain', label: '扫保', hint: '滤波包络保持', group: '更多', min: 0, max: 1, step: 0.01, fmt: FMT.n2, engines: ['mono', 'wave'] },
    { path: 'filt.fRelease', label: '扫释', hint: '滤波包络释放', group: '更多', min: 0.01, max: 2, step: 0.01, fmt: FMT.ms, engines: ['mono', 'wave'] },

    // 效果（所有引擎通用，并行支路）
    { path: 'fx.delayTime', label: '延时', hint: '回声间隔长短', group: '效果', min: 0.05, max: 0.75, step: 0.01, fmt: FMT.ms, engines: ALL },
    { path: 'fx.delayFeedback', label: '重复', hint: '回声重复次数', group: '效果', min: 0, max: 0.6, step: 0.01, fmt: FMT.n2, engines: ALL },
    { path: 'fx.delayWet', label: '延量', hint: '回声效果占比', group: '效果', min: 0, max: 0.7, step: 0.01, fmt: FMT.n2, engines: ALL },
    { path: 'fx.chorusFreq', label: '合速', hint: '合唱晃动快慢', group: '效果', min: 0.1, max: 8, step: 0.1, fmt: FMT.n1, engines: ALL },
    { path: 'fx.chorusDepth', label: '合深', hint: '合唱晃动幅度', group: '效果', min: 0, max: 1, step: 0.01, fmt: FMT.n2, engines: ALL },
    { path: 'fx.chorusWet', label: '合量', hint: '合唱效果占比', group: '效果', min: 0, max: 1, step: 0.01, fmt: FMT.n2, engines: ALL },
    { path: 'fx.distortion', label: '失真', hint: '破音沙哑程度', group: '效果', min: 0, max: 0.8, step: 0.01, fmt: FMT.n2, engines: ALL },
    { path: 'fx.distortionWet', label: '失量', hint: '失真效果占比', group: '效果', min: 0, max: 1, step: 0.01, fmt: FMT.n2, engines: ALL },
    { path: 'fx.reverbSize', label: '混响', hint: '空间大小感觉', group: '效果', min: 0, max: 1, step: 0.01, fmt: FMT.n2, engines: ALL },
    { path: 'fx.reverbWet', label: '混量', hint: '混响效果占比', group: '效果', min: 0, max: 1, step: 0.01, fmt: FMT.n2, engines: ALL },

    // wave 波表引擎：单个 LFO 调制
    { path: 'wave.lfo.rate', label: '速率', hint: 'LFO 晃动快慢', group: '调制', min: 0.05, max: 20, step: 0.05, fmt: FMT.n1, engines: ['wave'] },
    { path: 'wave.lfo.depth', label: '深度', hint: 'LFO 调制幅度', group: '调制', min: 0, max: 1, step: 0.01, fmt: FMT.n2, engines: ['wave'] },
    { path: 'wave.lfo.target', label: '目标', hint: 'LFO 调制去向', group: '调制', type: 'enum', options: LFO_TARGET_LABELS, engines: ['wave'] },

    // 全局
    { path: 'volume', label: '音量', hint: '整体音量大小', group: '全局', min: -40, max: -6, step: 1, fmt: FMT.db, engines: ALL },
    { path: 'octaveShift', label: '八度', hint: '整体升降八度', group: '全局', min: -2, max: 1, step: 1, fmt: FMT.int, engines: ALL }
];

// ---------- 简易模式：归一化位置(0..1)与底层参数的映射 ----------
const linMap = (p, a, b) => a + (b - a) * p;
const linInv = (x, a, b) => Math.min(1, Math.max(0, (x - a) / (b - a)));

const SIMPLE_DEFS = [
    {
        id: 'bright', label: '明亮', hint: '声音更亮还是更闷', engines: ALL,
        apply(p, eng) {
            if (eng === 'mono') {
                setPath(editingPreset, 'filt.cutoff', linMap(p, 200, 12000));
                setPath(editingPreset, 'filt.fOctaves', linMap(p, 1, 7));
            } else if (eng === 'fm') {
                setPath(editingPreset, 'osc.harmonicity', linMap(p, 0.5, 8));
                setPath(editingPreset, 'osc.modIndex', linMap(p, 0, 20));
            } else if (eng === 'pluck') {
                setPath(editingPreset, 'osc.dampening', linMap(p, 500, 8000));
            } else {
                setPath(editingPreset, 'filt.cutoff', linMap(p, 200, 12000));
            }
        },
        read(eng) {
            if (eng === 'fm') return linInv(getPath(editingPreset, 'osc.harmonicity'), 0.5, 8);
            if (eng === 'pluck') return linInv(getPath(editingPreset, 'osc.dampening'), 500, 8000);
            return linInv(getPath(editingPreset, 'filt.cutoff'), 200, 12000);
        }
    },
    {
        id: 'thick', label: '厚度', hint: '声音更厚更饱满', engines: ['mono', 'wave'],
        apply(p, eng) {
            if (eng === 'wave') {
                // wave：用主振 A 的层数/散开/宽度共同决定厚度
                setPath(editingPreset, 'wave.oscA.layers', Math.round(linMap(p, 1, 5)));
                setPath(editingPreset, 'wave.oscA.spread', linMap(p, 0, 60));
                setPath(editingPreset, 'wave.oscA.width', linMap(p, 0, 1));
                return;
            }
            setPath(editingPreset, 'osc.layers', Math.round(linMap(p, 2, 5)));
            setPath(editingPreset, 'osc.spread', linMap(p, 5, 60));
        },
        read(eng) {
            if (eng === 'wave') return linInv(getPath(editingPreset, 'wave.oscA.spread'), 0, 60);
            return linInv(getPath(editingPreset, 'osc.spread'), 5, 60);
        }
    },
    {
        id: 'attack', label: '起音', hint: '声音进来的快慢', engines: ['synth', 'mono', 'fm', 'wave'],
        apply(p) { setPath(editingPreset, 'env.attack', linMap(p, 0, 0.15)); },
        read() { return linInv(getPath(editingPreset, 'env.attack'), 0, 0.15); }
    },
    {
        id: 'tail', label: '余音', hint: '松手后声音留多久', engines: ALL,
        apply(p, eng) {
            if (eng === 'pluck') {
                setPath(editingPreset, 'osc.resonance', linMap(p, 0.1, 0.99));
                setPath(editingPreset, 'osc.dampening', linMap(p, 500, 8000));
            } else {
                setPath(editingPreset, 'env.release', linMap(p, 0.01, 0.5));
            }
        },
        read(eng) {
            if (eng === 'pluck') return linInv(getPath(editingPreset, 'osc.resonance'), 0.1, 0.99);
            return linInv(getPath(editingPreset, 'env.release'), 0.01, 0.5);
        }
    },
    {
        id: 'space', label: '空间', hint: '空间感和回声大小', engines: ALL,
        apply(p) {
            setPath(editingPreset, 'fx.reverbSize', p);
            setPath(editingPreset, 'fx.reverbWet', linMap(p, 0, 1));
        },
        read() { return linInv(getPath(editingPreset, 'fx.reverbSize'), 0, 1); }
    },
    {
        id: 'vol', label: '音量', hint: '整体音量大小', engines: ALL, isVolume: true,
        apply(p) { setPath(editingPreset, 'volume', p); },
        read() { return getPath(editingPreset, 'volume'); }
    }
];

// ---------- 面板状态 ----------
let userPresets = [];
let editingPreset = clonePreset(DEFAULT_PRESET);
let selectedId = DEFAULT_PRESET.id;
let simpleMode = true;
const advControls = {};   // path -> { range/enum, value }
const simpleControls = {}; // id -> { range, value }
const foldState = {};     // 分组/更多 是否折叠

// ---------- 反馈提示 ----------
const tipEl = h('div', 'timbre-tip');
function flashTip(text, isError) {
    tipEl.textContent = text;
    tipEl.classList.toggle('error', !!isError);
}

// ---------- 预设下拉 + 名称框 ----------
const presetSelect = h('select', 'timbre-select');
presetSelect.addEventListener('change', () => selectPreset(presetSelect.value));
const nameInput = h('input', 'timbre-name');
nameInput.type = 'text';
nameInput.maxLength = PRESET_LIMITS.nameMax;
nameInput.placeholder = '音色名称（最多 30 字）';

function buildSelect() {
    presetSelect.innerHTML = '';
    const addGroup = (label, list) => {
        const og = document.createElement('optgroup');
        og.label = label;
        list.forEach(p => {
            const op = document.createElement('option');
            op.value = p.id;
            op.textContent = p.name;
            og.appendChild(op);
        });
        presetSelect.appendChild(og);
    };
    addGroup('内置预设', BUILT_IN_PRESETS);
    addGroup('我的音色', userPresets);
    presetSelect.value = selectedId;
}

// ---------- 高级：滑块 / 下拉行 ----------
function bindAdvRow(def, row) {
    if (def.type === 'enum') {
        const sel = h('select', 't-enum');
        Object.keys(def.options).forEach(val => {
            const op = document.createElement('option');
            op.value = val;
            op.textContent = def.options[val];
            sel.appendChild(op);
        });
        sel.addEventListener('change', () => {
            // 数字型枚举（如低音开关 0/1）必须转回数字，否则 "0" 为非空字符串会被误判为开
            const val = def.numeric ? Number(sel.value) : sel.value;
            setPath(editingPreset, def.path, val);
            applyPreset(editingPreset);
        });
        advControls[def.path] = { enum: sel };
        row.appendChild(sel);
        return;
    }
    const top = h('div', 't-top');
    top.appendChild(h('label', 't-label', def.label));
    const valEl = h('span', 't-value');
    top.appendChild(valEl);
    const range = document.createElement('input');
    range.type = 'range';
    range.className = 't-range';
    range.min = def.min; range.max = def.max; range.step = def.step;
    range.addEventListener('input', () => {
        setPath(editingPreset, def.path, parseFloat(range.value));
        valEl.textContent = def.fmt(getPath(editingPreset, def.path));
        applyPreset(editingPreset);
    });
    row.appendChild(top);
    row.appendChild(range);
    row.appendChild(h('div', 't-hint', def.hint));
    advControls[def.path] = { range, value: valEl, fmt: def.fmt };
}

// ---------- 折叠容器 ----------
function makeFold(title, bodyEl, key) {
    const wrap = h('div', 't-fold');
    const head = h('div', 't-fold-head');
    head.appendChild(h('span', 't-fold-title', title));
    const arrow = h('span', 't-fold-arrow', '▾');
    head.appendChild(arrow);
    wrap.appendChild(head);
    wrap.appendChild(bodyEl);
    head.addEventListener('click', () => {
        const collapsed = bodyEl.classList.toggle('collapsed');
        foldState[key] = collapsed;
        arrow.textContent = collapsed ? '▸' : '▾';
    });
    if (foldState[key]) { bodyEl.classList.add('collapsed'); arrow.textContent = '▸'; }
    return wrap;
}

// ---------- 简易模式构建 ----------
let simpleBox, advancedBox;
function buildSimple() {
    simpleBox = h('div', 't-simple');
    SIMPLE_DEFS.forEach(def => {
        const row = h('div', 't-row simple-row');
        const top = h('div', 't-top');
        top.appendChild(h('label', 't-label', def.label));
        const valEl = h('span', 't-value');
        top.appendChild(valEl);
        const range = document.createElement('input');
        range.type = 'range';
        range.className = 't-range';
        if (def.isVolume) { range.min = -40; range.max = -6; range.step = 1; }
        else { range.min = 0; range.max = 100; range.step = 1; }
        range.addEventListener('input', () => {
            const raw = parseFloat(range.value);
            const p = def.isVolume ? raw : raw / 100;
            def.apply(p, editingPreset.engine);
            applyPreset(editingPreset);
            valEl.textContent = def.isVolume ? FMT.db(getPath(editingPreset, 'volume')) : Math.round(raw) + '';
        });
        row.appendChild(top);
        row.appendChild(range);
        row.appendChild(h('div', 't-hint', def.hint));
        row.title = def.hint;
        simpleBox.appendChild(row);
        simpleControls[def.id] = { range, value: valEl, def };
    });
}

// ---------- 高级模式构建（按 声音/包络/滤波/效果/全局 折叠；"更多"为滤波内子折叠） ----------
function buildAdvanced() {
    advancedBox = h('div', 't-advanced');
    // 展示顺序：振荡器 → 滤波 → 包络 → LFO 调制 → 效果 → 全局
    const groups = ['声音', '滤波', '包络', '调制', '效果', '全局'];
    const groupTitles = { '声音': '振荡器' };
    groups.forEach(g => {
        const body = h('div', 't-fold-body');
        ADV_DEFS.filter(d => d.group === g).forEach(def => {
            const row = h('div', 't-row adv-row');
            row.title = def.hint;
            const top = h('div', 't-top');
            top.appendChild(h('label', 't-label', def.label));
            row.appendChild(top);
            bindAdvRow(def, row);
            body.appendChild(row);
        });
        // 滤波组：把"更多"的三个参数放进子折叠，追加到该组 body 末尾
        if (g === '滤波') {
            const moreBody = h('div', 't-fold-body');
            ADV_DEFS.filter(d => d.group === '更多').forEach(def => {
                const row = h('div', 't-row adv-row');
                row.title = def.hint;
                row.appendChild((() => { const t = h('div', 't-top'); t.appendChild(h('label', 't-label', def.label)); return t; })());
                bindAdvRow(def, row);
                moreBody.appendChild(row);
            });
            body.appendChild(makeFold('更多（滤波包络）', moreBody, '更多'));
        }
        advancedBox.appendChild(makeFold(groupTitles[g] || g, body, g));
    });
}

// ---------- 模式切换 ----------
let modeSwitch, simpleTab, advancedTab;
function setMode(simple) {
    simpleMode = simple;
    simpleBox.style.display = simple ? '' : 'none';
    advancedBox.style.display = simple ? 'none' : '';
    simpleTab.classList.toggle('active', simple);
    advancedTab.classList.toggle('active', !simple);
    syncControls();
}

// ---------- 组装整个 body ----------
function buildPanel() {
    timbreBody.innerHTML = '';
    timbreBody.appendChild(h('div', 't-section-label', '选择预设'));
    timbreBody.appendChild(presetSelect);
    timbreBody.appendChild(nameInput);

    modeSwitch = h('div', 't-mode-switch');
    simpleTab = h('button', 't-mode-btn', '简易');
    advancedTab = h('button', 't-mode-btn', '高级');
    modeSwitch.appendChild(simpleTab);
    modeSwitch.appendChild(advancedTab);
    simpleTab.addEventListener('click', () => setMode(true));
    advancedTab.addEventListener('click', () => setMode(false));
    timbreBody.appendChild(modeSwitch);

    buildSimple();
    buildAdvanced();
    timbreBody.appendChild(simpleBox);
    timbreBody.appendChild(advancedBox);

    // 操作按钮
    const btnRow1 = h('div', 't-btn-row');
    const auditionBtn = h('button', 'pbtn primary', '试听 do-mi-sol');
    const resetBtn = h('button', 'pbtn', '恢复默认');
    btnRow1.appendChild(auditionBtn); btnRow1.appendChild(resetBtn);

    const btnRow2 = h('div', 't-btn-row');
    const saveAsBtn = h('button', 'pbtn', '另存为我的音色');
    const overwriteBtn = h('button', 'pbtn', '覆盖保存');
    const delBtn = h('button', 'pbtn danger', '删除');
    btnRow2.appendChild(saveAsBtn); btnRow2.appendChild(overwriteBtn); btnRow2.appendChild(delBtn);

    const btnRow3 = h('div', 't-btn-row');
    const exportBtn = h('button', 'pbtn', '导出预设');
    const importBtn = h('button', 'pbtn', '导入预设');
    const shareBtn = h('button', 'pbtn', '分享到社区');
    btnRow3.appendChild(exportBtn); btnRow3.appendChild(importBtn); btnRow3.appendChild(shareBtn);
    const importFile = document.createElement('input');
    importFile.type = 'file';
    importFile.accept = 'application/json,.json';
    importFile.hidden = true;

    timbreBody.appendChild(btnRow1);
    timbreBody.appendChild(btnRow2);
    timbreBody.appendChild(btnRow3);
    timbreBody.appendChild(importFile);
    timbreBody.appendChild(tipEl);

    auditionBtn.addEventListener('click', audition);
    resetBtn.addEventListener('click', resetDefault);
    saveAsBtn.addEventListener('click', saveAsNew);
    overwriteBtn.addEventListener('click', overwriteSave);
    delBtn.addEventListener('click', deleteCurrent);
    exportBtn.addEventListener('click', exportCurrent);
    importBtn.addEventListener('click', () => importFile.click());
    shareBtn.addEventListener('click', async () => {
        if (!ApiClient.isLoggedIn()) {
            flashTip('请先在社区登录，再分享音色', true);
            return;
        }
        shareBtn.disabled = true;
        try {
            await ApiClient.post('/timbres', editingPreset);
            flashTip('已分享到社区音色广场');
        } catch (e) {
            flashTip(e.message, true);
        }
        shareBtn.disabled = false;
    });
    importFile.addEventListener('change', e => {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => importPresetText(reader.result);
        reader.readAsText(file);
        e.target.value = '';
    });
}

// ---------- 按引擎显隐 ----------
function refreshVisibility() {
    const eng = editingPreset.engine;
    // 高级
    ADV_DEFS.forEach(def => {
        const c = advControls[def.path];
        const row = c ? (c.enum || c.range).closest('.t-row') : null;
        if (row) row.style.display = def.engines.includes(eng) ? '' : 'none';
    });
    // 简易
    SIMPLE_DEFS.forEach(def => {
        const c = simpleControls[def.id];
        const row = c ? c.range.closest('.t-row') : null;
        if (row) row.style.display = def.engines.includes(eng) ? '' : 'none';
    });
    // 高级：整组（含"更多"子折叠）在没有任何可见行时隐藏，
    // 避免旧引擎出现空的"LFO 调制"折叠、或非 mono/wave 出现空的"滤波包络"折叠。
    if (advancedBox) {
        advancedBox.querySelectorAll('.t-fold').forEach(fold => {
            const hasVisibleRow = Array.from(fold.querySelectorAll('.adv-row'))
                .some(r => r.style.display !== 'none');
            fold.style.display = hasVisibleRow ? '' : 'none';
        });
    }
}

// 把当前控件值同步到界面（切换预设 / 模式 / 初始化时）
function syncControls() {
    presetSelect.value = selectedId;
    nameInput.value = editingPreset.name;
    const eng = editingPreset.engine;

    Object.keys(advControls).forEach(path => {
        const c = advControls[path];
        const v = getPath(editingPreset, path);
        if (c.range) {
            c.range.value = v;
            c.value.textContent = c.fmt(v);
        } else if (c.enum) {
            c.enum.value = v;
        }
    });
    Object.keys(simpleControls).forEach(id => {
        const c = simpleControls[id];
        const def = c.def;
        if (def.isVolume) {
            c.range.value = def.read(eng);
            c.value.textContent = FMT.db(getPath(editingPreset, 'volume'));
        } else {
            const p = def.read(eng);
            c.range.value = Math.round(p * 100);
            c.value.textContent = Math.round(p * 100) + '';
        }
    });
    refreshVisibility();
}

function isCurrentBuiltIn() {
    return editingPreset.builtIn === true;
}

// ---------- 试听：当前音色自动弹 do-mi-sol，不依赖手势 ----------
function audition() {
    if (!synth) { flashTip('音频尚未启动，请先点「启动摄像头」', true); return; }
    const t0 = Tone.now() + 0.05;
    ['do', 'mi', 'sol'].forEach((n, i) => {
        synth.triggerAttackRelease(NOTE_STYLES[n].pitch, 0.32, t0 + i * 0.38);
    });
    flashTip('试听中…用的是当前音色');
}

// ---------- 恢复默认 ----------
function resetDefault() {
    selectedId = DEFAULT_PRESET.id;
    editingPreset = clonePreset(DEFAULT_PRESET);
    applyPreset(editingPreset);
    syncControls();
    setManageAvailability();
    flashTip('已恢复到默认三角波');
}

// ---------- 另存为我的音色 ----------
function saveAsNew() {
    const name = nameInput.value.trim();
    if (!name) { flashTip('请先在名称框填写音色名称', true); return; }
    PresetStore.count().then(count => {
        if (count >= MAX_USER_PRESETS) {
            flashTip('我的音色已达上限 ' + MAX_USER_PRESETS + ' 个，请先删除一些', true);
            return;
        }
        const p = sanitizePreset(editingPreset);
        p.builtIn = false;
        p.id = genPresetId();
        p.name = name.slice(0, PRESET_LIMITS.nameMax);
        return PresetStore.put(p).then(() => loadUserPresets(p.id))
            .then(() => flashTip('已另存为我的音色「' + p.name + '」'));
    }).catch(err => flashTip('保存失败：' + err.message, true));
}

// ---------- 覆盖保存（含改名）：仅我的音色 ----------
function overwriteSave() {
    if (isCurrentBuiltIn()) { flashTip('内置预设不能覆盖，请改用「另存为我的音色」', true); return; }
    const name = nameInput.value.trim();
    const p = sanitizePreset(editingPreset);
    p.builtIn = false;
    p.id = selectedId;
    if (name) p.name = name.slice(0, PRESET_LIMITS.nameMax);
    PresetStore.put(p).then(() => loadUserPresets(p.id))
        .then(() => flashTip('已保存对「' + p.name + '」的修改'))
        .catch(err => flashTip('保存失败：' + err.message, true));
}

// ---------- 删除：仅我的音色 ----------
function deleteCurrent() {
    if (isCurrentBuiltIn()) { flashTip('内置预设不能删除', true); return; }
    const removedId = selectedId;
    PresetStore.remove(removedId).then(() => {
        flashTip('已删除该音色');
        selectedId = DEFAULT_PRESET.id;
        editingPreset = clonePreset(DEFAULT_PRESET);
        applyPreset(editingPreset);
        return loadUserPresets(DEFAULT_PRESET.id);
    }).catch(err => flashTip('删除失败：' + err.message, true));
}

// ---------- 导出当前预设 ----------
function exportCurrent() {
    const blob = new Blob([JSON.stringify(editingPreset, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = editingPreset.name + '.timbre.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    flashTip('已导出「' + editingPreset.name + '.timbre.json」');
}

// ---------- 导入预设（沿用 19 的安全规则） ----------
function importPresetText(text) {
    let data;
    try {
        data = JSON.parse(text);
    } catch (e) {
        flashTip('导入失败：文件不是合法的 JSON', true);
        return;
    }
    let p;
    try {
        p = importPresetFromFile(data);
    } catch (e) {
        flashTip('导入失败：' + e.message, true);
        return;
    }
    PresetStore.count().then(count => {
        if (count >= MAX_USER_PRESETS) {
            flashTip('我的音色已达上限 ' + MAX_USER_PRESETS + ' 个，请先删除一些', true);
            return;
        }
        return PresetStore.put(p).then(() => loadUserPresets(p.id))
            .then(() => flashTip('已导入音色「' + p.name + '」'));
    }).catch(err => flashTip('导入失败：' + err.message, true));
}

// ---------- 加载我的音色并刷新下拉 ----------
function loadUserPresets(selectAfter) {
    return PresetStore.getAll().then(list => {
        userPresets = list;
        if (selectAfter) selectedId = selectAfter;
        buildSelect();
        syncControls();
        setManageAvailability();
    }).catch(err => flashTip('读取我的音色失败：' + err.message, true));
}

function selectPreset(id) {
    const p = findPresetById(id);
    if (!p) return;
    selectedId = p.id;
    editingPreset = clonePreset(p);
    applyPreset(editingPreset);
    syncControls();
    setManageAvailability();
}

function findPresetById(id) {
    const all = BUILT_IN_PRESETS.concat(userPresets);
    return all.filter(p => p.id === id)[0] || null;
}

// 根据当前是否内置，切换覆盖/删除按钮可用性
function setManageAvailability() {
    const builtIn = isCurrentBuiltIn();
    timbreBody.querySelectorAll('.pbtn').forEach(b => {
        if (b.textContent === '覆盖保存' || b.textContent === '删除') {
            b.disabled = builtIn;
            b.classList.toggle('is-disabled', builtIn);
        }
    });
}

// ---------- 头部展开 / 收起 ----------
timbreHead.addEventListener('click', () => {
    const open = timbreBody.classList.toggle('open');
    timbreArrow.textContent = open ? '▾' : '▸';
});

// ---------- 初始化 ----------
buildPanel();
buildSelect();
setMode(true);
setManageAvailability();
loadUserPresets();
