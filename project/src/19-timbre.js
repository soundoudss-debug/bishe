// ========== 音色预设模块 v3（多引擎 + 波表引擎 + 参数驱动 + 本地预设 + 回放切换） ==========
// 数据层：v3 格式 / 范围 / 内置预设 / 校验清洗 / v1·v2 自动迁移。
// 引擎：synth/mono/fm/pluck 为旧引擎（保留，旧作品听感不变）；wave 为 Serum-lite 波表引擎
// （实现见 25-wavetable.js）；sampler 只在格式里预留名称，导入遇到直接拒绝。
const PRESET_FORMAT_VERSION = 3;

// ---------- 引擎与枚举 ----------
const ENGINE_TYPES = ['synth', 'mono', 'fm', 'pluck', 'wave', 'sampler'];
const WAVE_TYPES = ['sine', 'triangle', 'sawtooth', 'square'];
const FILTER_TYPES = ['lowpass', 'highpass', 'bandpass'];
const WT_TABLES = ['soft', 'classic', 'digital'];           // 波表组：柔亮/经典/数字
const WT_SUB_SHAPES = ['sine', 'triangle', 'square'];       // 低音波形
const LFO_TARGETS = ['off', 'cutoff', 'pitch', 'volume', 'morph'];

// ---------- 参数范围（最终确认值） ----------
const PRESET_LIMITS = {
    nameMax: 30,
    osc: {
        layers: [2, 5],          // fat 叠加层数（整数）
        spread: [5, 60],         // 各层失谐分散（音分）
        harmonicity: [0.5, 8],   // FM 谐波倍数
        modIndex: [0, 20],       // FM 调制深度
        attackNoise: [0.1, 8],   // 拨弦起拨噪声
        dampening: [500, 8000],  // 拨弦阻尼（Hz）
        resonance: [0.1, 0.99]   // 拨弦共鸣
    },
    env: {
        attack: [0, 0.15],       // 起音硬上限 150ms
        decay: [0.01, 2],
        sustain: [0.1, 1],
        release: [0.01, 0.5]
    },
    filt: {
        cutoff: [200, 12000],
        q: [0.1, 12],
        amt: [-4, 4],             // 滤波包络深度（八度，双极性，wave 引擎用）
        fAttack: [0.001, 0.5],
        fDecay: [0.01, 2],
        fSustain: [0, 1],
        fRelease: [0.01, 2],
        fBase: [80, 2000],
        fOctaves: [1, 7]
    },
    // wave 波表引擎：双振 / 低音 / LFO
    wtOsc: {
        morph: [0, 1],            // 变形位置（相邻两帧渐变）
        layers: [1, 5],           // 叠加层数（整数）
        spread: [0, 60],          // 散开失谐（音分）
        width: [0, 1],            // 立体声宽度
        level: [0, 1],            // 本振音量
        oct: [-2, 1]              // 本振八度
    },
    wtSub: {
        level: [0, 1],
        oct: [-2, 0]
    },
    wtLfo: {
        rate: [0.05, 20],         // LFO 速率 Hz
        depth: [0, 1]             // LFO 深度
    },
    fx: {
        delayTime: [0.05, 0.75],
        delayFeedback: [0, 0.6],      // 反馈安全上限 0.6
        delayWet: [0, 0.7],
        chorusFreq: [0.1, 8],
        chorusDepth: [0, 1],
        chorusWet: [0, 1],
        distortion: [0, 0.8],         // 失真安全上限 0.8，默认 0
        distortionWet: [0, 1],
        reverbSize: [0, 1],
        reverbWet: [0, 1]
    },
    volume: [-40, -6],
    octaveShift: [-2, 1]    // 整组八度偏移（贝斯低八度用），第二步引擎接线时生效
};

// ---------- 工具函数 ----------
function clampNum(v, min, max, fallback) {
    v = Number(v);
    if (!isFinite(v)) v = fallback;
    return Math.min(max, Math.max(min, v));
}
function clampEnum(v, allowed, fallback) {
    return allowed.indexOf(v) >= 0 ? v : fallback;
}
function clampInt(v, min, max, fallback) {
    v = Math.round(Number(v));
    if (!isFinite(v)) v = fallback;
    return Math.min(max, Math.max(min, v));
}
function genPresetId() {
    return 'tp_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
}
function clonePreset(p) {
    return JSON.parse(JSON.stringify(p));
}
function deepFreeze(obj) {
    Object.getOwnPropertyNames(obj).forEach(k => {
        const v = obj[k];
        if (v && typeof v === 'object') deepFreeze(v);
    });
    return Object.freeze(obj);
}

// ---------- 默认预设（三角波，听感对齐改造前） ----------
function makeDefaultWaveBlock() {
    return {
        oscA: { table: 'classic', morph: 0.25, layers: 3, spread: 18, width: 0.55, level: 0.8, oct: 0 },
        oscB: { table: 'soft', morph: 0.1, layers: 2, spread: 12, width: 0.35, level: 0.5, oct: 0 },
        sub: { on: 0, shape: 'sine', oct: -1, level: 0.5 },
        lfo: { rate: 5, depth: 0, target: 'off' }
    };
}

function makeDefaultPreset() {
    return {
        presetFormatVersion: 3,
        engine: 'synth',
        id: 'builtin-triangle',
        name: '默认三角波',
        builtIn: true,
        osc: {
            wave: 'triangle',
            layers: 2, spread: 20,
            harmonicity: 3, modIndex: 10,
            attackNoise: 1, dampening: 4000, resonance: 0.9
        },
        env: { attack: 0.08, decay: 0.3, sustain: 0.6, release: CONFIG.gesture.noteFadeOutMs / 1000 },
        filt: {
            type: 'lowpass', cutoff: 10000, q: 1, amt: 2,
            fAttack: 0.01, fDecay: 0.2, fSustain: 0.5, fRelease: 0.5, fBase: 200, fOctaves: 3
        },
        fx: {
            delayTime: 0.25, delayFeedback: 0.3, delayWet: 0,
            chorusFreq: 1.5, chorusDepth: 0.7, chorusWet: 0,
            distortion: 0, distortionWet: 0,
            reverbSize: 0.5, reverbWet: 0.2
        },
        // wave 引擎专用参数；旧引擎忽略此块，保留以便在引擎间切换不丢设置
        wave: makeDefaultWaveBlock(),
        volume: -14,
        octaveShift: 0
    };
}
const DEFAULT_PRESET = deepFreeze(makeDefaultPreset());

// ---------- 现代波表预设构造（v3 wave，8 个） ----------
// 以默认结构为底，只覆盖给出的分组；wave 内 oscA/oscB/sub/lfo 为二级合并。
function makeWavePreset(id, name, cfg) {
    const p = makeDefaultPreset();
    p.presetFormatVersion = 3;
    p.engine = 'wave';
    p.id = id;
    p.name = name;
    p.builtIn = true;
    cfg = cfg || {};
    if (cfg.env) Object.assign(p.env, cfg.env);
    if (cfg.filt) Object.assign(p.filt, cfg.filt);
    if (cfg.fx) Object.assign(p.fx, cfg.fx);
    if (cfg.wave) {
        ['oscA', 'oscB', 'sub', 'lfo'].forEach(function (k) {
            if (cfg.wave[k]) Object.assign(p.wave[k], cfg.wave[k]);
        });
    }
    if (cfg.volume !== undefined) p.volume = cfg.volume;
    if (cfg.octaveShift !== undefined) p.octaveShift = cfg.octaveShift;
    return p;
}

// 精简后保留 4 个与经典引擎差异明显、听感现代的波表预设；
// 已移除与旧“拨弦/电钢琴”重复的拨弦合成、电钢波表，以及偏复古芯片感的超锯主音、复古方波。
const MODERN_WAVE_PRESETS = [
    // 1. 和弦拨：快衰减拨弦感，明亮数字波表 + 短延时
    makeWavePreset('wave-chord-pluck', '和弦拨', {
        env: { attack: 0.005, decay: 0.25, sustain: 0.2, release: 0.18 },
        filt: { cutoff: 5200, q: 1.2, amt: 2.5, fAttack: 0.005, fDecay: 0.22, fSustain: 0.2, fRelease: 0.18 },
        fx: { delayTime: 0.28, delayFeedback: 0.3, delayWet: 0.18, reverbSize: 0.55, reverbWet: 0.28 },
        wave: {
            oscA: { table: 'digital', morph: 0.35, layers: 3, spread: 14, width: 0.5, level: 0.8 },
            oscB: { table: 'classic', morph: 0.1, layers: 2, spread: 10, width: 0.3, level: 0.4 }
        },
        volume: -13
    }),
    // 2. 亚低贝斯：低音正弦层为主，低截止高共振，短释放
    makeWavePreset('wave-sub-bass', '亚低贝斯', {
        env: { attack: 0.005, decay: 0.18, sustain: 0.5, release: 0.08 },
        filt: { cutoff: 700, q: 5, amt: 1.5, fAttack: 0.005, fDecay: 0.15, fSustain: 0.4, fRelease: 0.1 },
        fx: { delayWet: 0, chorusWet: 0, reverbWet: 0.05 },
        wave: {
            oscA: { table: 'soft', morph: 0, layers: 1, spread: 0, width: 0, level: 0.5, oct: -1 },
            oscB: { level: 0 },
            sub: { on: 1, shape: 'sine', oct: -1, level: 0.85 }
        },
        volume: -11
    }),
    // 3. 暖铺底：慢起音长释放，大混响与合唱
    makeWavePreset('wave-warm-pad', '暖铺底', {
        env: { attack: 0.35, decay: 0.5, sustain: 0.85, release: 0.45 },
        filt: { cutoff: 2600, q: 0.8, amt: 1, fAttack: 0.3, fDecay: 0.4, fSustain: 0.7, fRelease: 0.4 },
        fx: { delayWet: 0, chorusFreq: 0.8, chorusDepth: 0.8, chorusWet: 0.4, reverbSize: 0.85, reverbWet: 0.45 },
        wave: {
            oscA: { table: 'soft', morph: 0.7, layers: 4, spread: 22, width: 0.7, level: 0.8 },
            oscB: { table: 'classic', morph: 0.3, layers: 3, spread: 16, width: 0.5, level: 0.5 }
        },
        volume: -16
    }),
    // 4. 空灵铃：高变形数字帧 + 长释放，LFO 缓慢调制变形
    makeWavePreset('wave-ethereal-bell', '空灵铃', {
        env: { attack: 0.01, decay: 0.6, sustain: 0.2, release: 0.5 },
        filt: { cutoff: 8000, q: 1.5, amt: 3, fAttack: 0.01, fDecay: 0.5, fSustain: 0.2, fRelease: 0.4 },
        fx: { delayTime: 0.4, delayFeedback: 0.45, delayWet: 0.3, reverbSize: 0.9, reverbWet: 0.5 },
        wave: {
            oscA: { table: 'digital', morph: 0.9, layers: 2, spread: 14, width: 0.4, level: 0.8 },
            oscB: { table: 'soft', morph: 0.8, layers: 2, spread: 10, width: 0.35, level: 0.4 },
            lfo: { rate: 0.4, depth: 0.25, target: 'morph' }
        },
        volume: -15
    })
];

// ---------- 内置预设（经典 7 个 + 现代波表 8 个） ----------
const CLASSIC_PRESETS = [
    DEFAULT_PRESET,   // 1. 默认三角波（基准 + 旧作品兼容）

    // 2. 电音主音（mono）：明亮、有厚度，最能体现合成器电音感
    {
        presetFormatVersion: 2, engine: 'mono', id: 'builtin-lead', name: '电音主音', builtIn: true,
        osc: { wave: 'sawtooth', layers: 2, spread: 25, harmonicity: 3, modIndex: 10, attackNoise: 1, dampening: 4000, resonance: 0.9 },
        env: { attack: 0.02, decay: 0.3, sustain: 0.7, release: 0.15 },
        filt: { type: 'lowpass', cutoff: 6000, q: 2, fAttack: 0.02, fDecay: 0.3, fSustain: 0.7, fRelease: 0.2, fBase: 300, fOctaves: 4 },
        fx: { delayTime: 0.25, delayFeedback: 0.35, delayWet: 0.25, chorusFreq: 1.5, chorusDepth: 0.7, chorusWet: 0.3, distortion: 0, distortionWet: 0, reverbSize: 0.5, reverbWet: 0.2 },
        volume: -14, octaveShift: 0
    },
    // 3. 电音贝斯（mono）：低八度，和主音对比最强
    {
        presetFormatVersion: 2, engine: 'mono', id: 'builtin-bass', name: '电音贝斯', builtIn: true,
        osc: { wave: 'square', layers: 2, spread: 15, harmonicity: 3, modIndex: 10, attackNoise: 1, dampening: 4000, resonance: 0.9 },
        env: { attack: 0.01, decay: 0.2, sustain: 0.4, release: 0.1 },
        filt: { type: 'lowpass', cutoff: 800, q: 4, fAttack: 0.005, fDecay: 0.2, fSustain: 0.4, fRelease: 0.1, fBase: 120, fOctaves: 2.5 },
        fx: { delayTime: 0.25, delayFeedback: 0.3, delayWet: 0, chorusFreq: 1.5, chorusDepth: 0.7, chorusWet: 0, distortion: 0, distortionWet: 0, reverbSize: 0.3, reverbWet: 0.1 },
        volume: -12, octaveShift: -1
    },
    // 4. 柔和铺底（mono）：柔和、空间大，与主音形成"柔 vs 亮"
    {
        presetFormatVersion: 2, engine: 'mono', id: 'builtin-pad', name: '柔和铺底', builtIn: true,
        osc: { wave: 'triangle', layers: 3, spread: 20, harmonicity: 3, modIndex: 10, attackNoise: 1, dampening: 4000, resonance: 0.9 },
        env: { attack: 0.4, decay: 0.5, sustain: 0.8, release: 0.4 },
        filt: { type: 'lowpass', cutoff: 3000, q: 1, fAttack: 0.3, fDecay: 0.4, fSustain: 0.8, fRelease: 0.4, fBase: 200, fOctaves: 2 },
        fx: { delayTime: 0.25, delayFeedback: 0.3, delayWet: 0, chorusFreq: 0.8, chorusDepth: 0.8, chorusWet: 0.5, distortion: 0, distortionWet: 0, reverbSize: 0.8, reverbWet: 0.4 },
        volume: -16, octaveShift: 0
    },
    // 5. 电子琴（fm）：按住不衰减，按多久响多久
    {
        presetFormatVersion: 2, engine: 'fm', id: 'builtin-organ', name: '电子琴', builtIn: true,
        osc: { wave: 'sine', layers: 2, spread: 20, harmonicity: 2, modIndex: 6, attackNoise: 1, dampening: 4000, resonance: 0.9 },
        env: { attack: 0.01, decay: 0.2, sustain: 0.85, release: 0.1 },
        filt: { type: 'lowpass', cutoff: 10000, q: 1, fAttack: 0.01, fDecay: 0.2, fSustain: 0.5, fRelease: 0.5, fBase: 200, fOctaves: 3 },
        fx: { delayTime: 0.25, delayFeedback: 0.3, delayWet: 0, chorusFreq: 2, chorusDepth: 0.5, chorusWet: 0.3, distortion: 0, distortionWet: 0, reverbSize: 0.4, reverbWet: 0.15 },
        volume: -13, octaveShift: 0
    },
    // 6. 电钢琴（fm）：起音快、自然衰减，与电子琴靠衰减区分
    {
        presetFormatVersion: 2, engine: 'fm', id: 'builtin-electric-piano', name: '电钢琴', builtIn: true,
        osc: { wave: 'sine', layers: 2, spread: 20, harmonicity: 1.5, modIndex: 4, attackNoise: 1, dampening: 4000, resonance: 0.9 },
        env: { attack: 0.02, decay: 0.35, sustain: 0.35, release: 0.25 },
        filt: { type: 'lowpass', cutoff: 10000, q: 1, fAttack: 0.01, fDecay: 0.2, fSustain: 0.5, fRelease: 0.5, fBase: 200, fOctaves: 3 },
        fx: { delayTime: 0.25, delayFeedback: 0.3, delayWet: 0, chorusFreq: 1.5, chorusDepth: 0.7, chorusWet: 0, distortion: 0, distortionWet: 0, reverbSize: 0.5, reverbWet: 0.25 },
        volume: -13, octaveShift: 0
    },
    // 7. 拨弦（pluck）：两个拨弦合并，名字就叫拨弦
    {
        presetFormatVersion: 2, engine: 'pluck', id: 'builtin-pluck', name: '拨弦', builtIn: true,
        osc: { wave: 'triangle', layers: 2, spread: 20, harmonicity: 3, modIndex: 10, attackNoise: 1.5, dampening: 3500, resonance: 0.9 },
        env: { attack: 0.08, decay: 0.3, sustain: 0.6, release: 0.15 },
        filt: { type: 'lowpass', cutoff: 10000, q: 1, fAttack: 0.01, fDecay: 0.2, fSustain: 0.5, fRelease: 0.5, fBase: 200, fOctaves: 3 },
        fx: { delayTime: 0.25, delayFeedback: 0.3, delayWet: 0, chorusFreq: 1.5, chorusDepth: 0.7, chorusWet: 0, distortion: 0, distortionWet: 0, reverbSize: 0.5, reverbWet: 0.2 },
        volume: -12, octaveShift: 0
    }
];

const BUILT_IN_PRESETS = deepFreeze(CLASSIC_PRESETS.concat(MODERN_WAVE_PRESETS));

// ---------- v1 迁移：旧结构平移到 v2（engine 固定 synth） ----------
function migrateV1(raw) {
    const base = makeDefaultPreset();
    if (raw.oscillator && raw.oscillator.type) base.osc.wave = raw.oscillator.type;
    if (raw.envelope) {
        base.env.attack = raw.envelope.attack;
        base.env.decay = raw.envelope.decay;
        base.env.sustain = raw.envelope.sustain;
        base.env.release = raw.envelope.release;
    }
    if (raw.filter) {
        base.filt.type = raw.filter.type;
        base.filt.cutoff = raw.filter.frequency;
        base.filt.q = raw.filter.Q;
    }
    if (raw.reverb) {
        base.fx.reverbSize = raw.reverb.roomSize;
        base.fx.reverbWet = raw.reverb.wet;
    }
    if (isFinite(Number(raw.volume))) base.volume = Number(raw.volume);
    if (typeof raw.id === 'string' && raw.id) base.id = raw.id;
    if (typeof raw.name === 'string' && raw.name) base.name = raw.name;
    base.builtIn = raw.builtIn === true;
    return base;
}

// ---------- wave 波表参数校验 ----------
function sanitizeWtOsc(o, d) {
    o = o || {};
    const L = PRESET_LIMITS.wtOsc;
    return {
        table: clampEnum(o.table, WT_TABLES, d.table),
        morph: clampNum(o.morph, L.morph[0], L.morph[1], d.morph),
        layers: clampInt(o.layers, L.layers[0], L.layers[1], d.layers),
        spread: clampNum(o.spread, L.spread[0], L.spread[1], d.spread),
        width: clampNum(o.width, L.width[0], L.width[1], d.width),
        level: clampNum(o.level, L.level[0], L.level[1], d.level),
        oct: clampInt(o.oct, L.oct[0], L.oct[1], d.oct)
    };
}

function sanitizeWave(w, d) {
    w = w || {};
    const sub = w.sub || {};
    const lfo = w.lfo || {};
    return {
        oscA: sanitizeWtOsc(w.oscA, d.oscA),
        oscB: sanitizeWtOsc(w.oscB, d.oscB),
        sub: {
            on: sub.on === 1 || sub.on === true ? 1 : 0,
            shape: clampEnum(sub.shape, WT_SUB_SHAPES, d.sub.shape),
            oct: clampInt(sub.oct, PRESET_LIMITS.wtSub.oct[0], PRESET_LIMITS.wtSub.oct[1], d.sub.oct),
            level: clampNum(sub.level, PRESET_LIMITS.wtSub.level[0], PRESET_LIMITS.wtSub.level[1], d.sub.level)
        },
        lfo: {
            rate: clampNum(lfo.rate, PRESET_LIMITS.wtLfo.rate[0], PRESET_LIMITS.wtLfo.rate[1], d.lfo.rate),
            depth: clampNum(lfo.depth, PRESET_LIMITS.wtLfo.depth[0], PRESET_LIMITS.wtLfo.depth[1], d.lfo.depth),
            target: clampEnum(lfo.target, LFO_TARGETS, d.lfo.target)
        }
    };
}

// ---------- 校验 / 规范化 ----------
// 顶层非对象拒绝；sampler 拒绝；v1/v2 自动迁移补全；越界限制；未知字段忽略；名称截断。
function sanitizePreset(raw) {
    if (!raw || typeof raw !== 'object') {
        throw new Error('不是有效的音色预设对象');
    }
    const ver = Number(raw.presetFormatVersion);
    const src = (ver === 2 || ver === 3) ? raw : migrateV1(raw);

    const engine = clampEnum(src.engine, ENGINE_TYPES, 'synth');
    if (engine === 'sampler') {
        throw new Error('采样引擎暂不支持');
    }

    const L = PRESET_LIMITS;
    const d = DEFAULT_PRESET;
    const so = src.osc || {};
    const en = src.env || {};
    const fi = src.filt || {};
    const fx = src.fx || {};

    return {
        presetFormatVersion: 3,
        engine: engine,
        id: (typeof src.id === 'string' && src.id) ? src.id : genPresetId(),
        name: (typeof src.name === 'string' && src.name)
            ? src.name.slice(0, L.nameMax) : d.name,
        builtIn: src.builtIn === true,
        osc: {
            wave: clampEnum(so.wave, WAVE_TYPES, d.osc.wave),
            layers: clampInt(so.layers, L.osc.layers[0], L.osc.layers[1], d.osc.layers),
            spread: clampNum(so.spread, L.osc.spread[0], L.osc.spread[1], d.osc.spread),
            harmonicity: clampNum(so.harmonicity, L.osc.harmonicity[0], L.osc.harmonicity[1], d.osc.harmonicity),
            modIndex: clampNum(so.modIndex, L.osc.modIndex[0], L.osc.modIndex[1], d.osc.modIndex),
            attackNoise: clampNum(so.attackNoise, L.osc.attackNoise[0], L.osc.attackNoise[1], d.osc.attackNoise),
            dampening: clampNum(so.dampening, L.osc.dampening[0], L.osc.dampening[1], d.osc.dampening),
            resonance: clampNum(so.resonance, L.osc.resonance[0], L.osc.resonance[1], d.osc.resonance)
        },
        env: {
            attack: clampNum(en.attack, L.env.attack[0], L.env.attack[1], d.env.attack),
            decay: clampNum(en.decay, L.env.decay[0], L.env.decay[1], d.env.decay),
            sustain: clampNum(en.sustain, L.env.sustain[0], L.env.sustain[1], d.env.sustain),
            release: clampNum(en.release, L.env.release[0], L.env.release[1], d.env.release)
        },
        filt: {
            type: clampEnum(fi.type, FILTER_TYPES, d.filt.type),
            cutoff: clampNum(fi.cutoff, L.filt.cutoff[0], L.filt.cutoff[1], d.filt.cutoff),
            q: clampNum(fi.q, L.filt.q[0], L.filt.q[1], d.filt.q),
            amt: clampNum(fi.amt, L.filt.amt[0], L.filt.amt[1], d.filt.amt),
            fAttack: clampNum(fi.fAttack, L.filt.fAttack[0], L.filt.fAttack[1], d.filt.fAttack),
            fDecay: clampNum(fi.fDecay, L.filt.fDecay[0], L.filt.fDecay[1], d.filt.fDecay),
            fSustain: clampNum(fi.fSustain, L.filt.fSustain[0], L.filt.fSustain[1], d.filt.fSustain),
            fRelease: clampNum(fi.fRelease, L.filt.fRelease[0], L.filt.fRelease[1], d.filt.fRelease),
            fBase: clampNum(fi.fBase, L.filt.fBase[0], L.filt.fBase[1], d.filt.fBase),
            fOctaves: clampNum(fi.fOctaves, L.filt.fOctaves[0], L.filt.fOctaves[1], d.filt.fOctaves)
        },
        fx: {
            delayTime: clampNum(fx.delayTime, L.fx.delayTime[0], L.fx.delayTime[1], d.fx.delayTime),
            delayFeedback: clampNum(fx.delayFeedback, L.fx.delayFeedback[0], L.fx.delayFeedback[1], d.fx.delayFeedback),
            delayWet: clampNum(fx.delayWet, L.fx.delayWet[0], L.fx.delayWet[1], d.fx.delayWet),
            chorusFreq: clampNum(fx.chorusFreq, L.fx.chorusFreq[0], L.fx.chorusFreq[1], d.fx.chorusFreq),
            chorusDepth: clampNum(fx.chorusDepth, L.fx.chorusDepth[0], L.fx.chorusDepth[1], d.fx.chorusDepth),
            chorusWet: clampNum(fx.chorusWet, L.fx.chorusWet[0], L.fx.chorusWet[1], d.fx.chorusWet),
            distortion: clampNum(fx.distortion, L.fx.distortion[0], L.fx.distortion[1], d.fx.distortion),
            distortionWet: clampNum(fx.distortionWet, L.fx.distortionWet[0], L.fx.distortionWet[1], d.fx.distortionWet),
            reverbSize: clampNum(fx.reverbSize, L.fx.reverbSize[0], L.fx.reverbSize[1], d.fx.reverbSize),
            reverbWet: clampNum(fx.reverbWet, L.fx.reverbWet[0], L.fx.reverbWet[1], d.fx.reverbWet)
        },
        wave: sanitizeWave(src.wave, d.wave),
        volume: clampNum(src.volume, L.volume[0], L.volume[1], d.volume),
        octaveShift: clampInt(src.octaveShift, L.octaveShift[0], L.octaveShift[1], d.octaveShift)
    };
}

// 从外部文件导入"我的音色"：清洗后强制非内置、重新生成 ID。
function importPresetFromFile(raw) {
    const p = sanitizePreset(raw);
    p.builtIn = false;
    p.id = genPresetId();
    return p;
}

// ---------- 音频信号链（多引擎 + 常驻效果 + 统一限幅） ----------
// 路由：
//   engine -> voiceGain -> filter -> limiter -> destination（干声，常驻）
//   filter -> 发送增益 -> delay / chorus / distortion / reverb -> limiter（并行效果支路）
// 效果节点常驻、只建一次；切换引擎只重建 engine，手势发声路径不变。
// 所有声音最终都经 Limiter(-1dB)，防止多音叠加或调参爆音。
let audioChain = null;
let currentPreset = null;
let presetBeforePlayback = null;

const PLUCK_FADE_SEC = 0.1;   // 拨弦握拳停音的增益淡出时长（100ms，落在 80~120ms）

// 把"时间表示"统一成秒；现场手势不传 time 时取当前音频时间。
function toSec(time) {
    return (time === undefined || time === null) ? Tone.now() : Number(time);
}

// 按“预设自带八度 + 本次触发八度”平移音符名。
// overrideOctave 用于回放事件/学习模块显式指定；现场演奏缺省读全局空格状态。
// 只在起音瞬间计算，不修改预设，也不影响正在响的音。
function shiftNoteName(note, overrideOctave) {
    const presetShift = currentPreset ? Number(currentPreset.octaveShift) || 0 : 0;
    const performanceOctave = Number.isInteger(overrideOctave)
        ? overrideOctave
        : (window.PitchState ? PitchState.octave : 0);
    const shift = presetShift + performanceOctave;
    if (!shift) return note;
    return Tone.Frequency(note).transpose(12 * shift).toNote();
}

// 创建指定引擎实例并接入 voiceGain。
function createEngine(p) {
    const adsr = {
        attack: p.env.attack, decay: p.env.decay,
        sustain: p.env.sustain, release: p.env.release
    };
    let eng;
    if (p.engine === 'wave') {
        // 波表引擎自带滤波/音量包络，输出仍接入统一 voiceGain 与限幅器
        eng = window.WaveSynth.create(p);
    } else if (p.engine === 'mono') {
        eng = new Tone.MonoSynth({
            oscillator: { type: 'fat' + p.osc.wave, count: p.osc.layers, spread: p.osc.spread },
            envelope: adsr,
            filter: { type: p.filt.type, Q: p.filt.q },
            filterEnvelope: {
                attack: p.filt.fAttack, decay: p.filt.fDecay,
                sustain: p.filt.fSustain, release: p.filt.fRelease,
                baseFrequency: p.filt.fBase, octaves: p.filt.fOctaves
            }
        });
    } else if (p.engine === 'fm') {
        eng = new Tone.FMSynth({
            harmonicity: p.osc.harmonicity,
            modulationIndex: p.osc.modIndex,
            envelope: adsr
        });
    } else if (p.engine === 'pluck') {
        eng = new Tone.PluckSynth({
            attackNoise: p.osc.attackNoise,
            dampening: p.osc.dampening,
            resonance: p.osc.resonance
        });
    } else {
        eng = new Tone.Synth({
            oscillator: { type: p.osc.wave },
            envelope: adsr
        });
    }
    eng.connect(audioChain.voiceGain);
    return eng;
}

// 引擎类型变化时才重建（切换预设时）；拖滑块同引擎不重建、不增加延迟。
function ensureEngine(p) {
    if (audioChain.engine && audioChain.engineName === p.engine) return;
    if (audioChain.engine) {
        try { audioChain.engine.dispose(); } catch (e) {}
    }
    audioChain.engineName = p.engine;
    audioChain.engine = createEngine(p);
}

function buildSynthChain(preset) {
    const p = sanitizePreset(preset);

    const limiter = new Tone.Limiter(-1).toDestination();
    const voiceGain = new Tone.Gain(1);
    const filter = new Tone.Filter();

    // 四个并行效果支路：发送增益控制混合量；效果节点 wet 固定 1（干声已独立走 limiter）
    const delay = new Tone.FeedbackDelay(p.fx.delayTime, p.fx.delayFeedback);
    const delaySend = new Tone.Gain(0);
    const chorus = new Tone.Chorus(p.fx.chorusFreq, 3.5, p.fx.chorusDepth);
    const chorusSend = new Tone.Gain(0);
    const distortion = new Tone.Distortion(p.fx.distortion);
    const distSend = new Tone.Gain(0);
    const reverb = new Tone.Freeverb();
    const reverbSend = new Tone.Gain(0);

    voiceGain.connect(filter);
    filter.connect(limiter);                        // 干声

    filter.connect(delaySend); delaySend.connect(delay); delay.wet = 1; delay.connect(limiter);
    filter.connect(chorusSend); chorusSend.connect(chorus); chorus.wet = 1; chorus.start(); chorus.connect(limiter);
    filter.connect(distSend); distSend.connect(distortion); distortion.wet = 1; distortion.connect(limiter);
    filter.connect(reverbSend); reverbSend.connect(reverb); reverb.wet = 1; reverb.connect(limiter);

    audioChain = {
        limiter, voiceGain, filter,
        delay, delaySend, chorus, chorusSend,
        distortion, distSend, reverb, reverbSend,
        engine: null, engineName: null
    };

    ensureEngine(p);
    applyPreset(p);

    // 对外仍是一个支持 triggerAttack/Release/AttackRelease 的"合成器"，
    // 内部处理八度偏移与拨弦增益淡出；方法名与参数和旧版一致。
    synth = makeVoice();
    return audioChain;
}

// 拨弦：在指定时刻把 voiceGain 打开（起音前调用）。
function openVoiceGain(time) {
    const t = toSec(time);
    const g = audioChain.voiceGain.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(1, t);
}

// 拨弦：握拳时在 100ms 内把 voiceGain 从当前值淡到 0，保证能停音。
function fadeOutVoiceGain(time) {
    const t = toSec(time);
    const g = audioChain.voiceGain.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(0, t + PLUCK_FADE_SEC);
}

// 统一发声包装：对外接口与 Tone 乐器一致，08/11/12 调用方式不变。
function makeVoice() {
    return {
        triggerAttack(note, time, options = {}) {
            const n = shiftNoteName(note, options.octave);
            // 每次起音都恢复共享 voiceGain：pluck 握拳淡出会把它降到 0，
            // 若不恢复，切到 wave/mono 等引擎或下一个音会整体无声。
            openVoiceGain(time);
            audioChain.engine.triggerAttack(n, time);
        },
        triggerRelease(time) {
            if (audioChain.engineName === 'pluck') {
                fadeOutVoiceGain(time);
            } else {
                audioChain.engine.triggerRelease(time);
            }
        },
        triggerAttackRelease(note, duration, time, options = {}) {
            const n = shiftNoteName(note, options.octave);
            // 同样先恢复可能被上一次 pluck 淡出到 0 的共享增益。
            openVoiceGain(time);
            if (audioChain.engineName === 'pluck') {
                // PluckSynth 无可靠 release：打开增益起音，再按短音时长安排淡出。
                audioChain.engine.triggerAttack(n, time);
                const t = toSec(time);
                const dur = Number(Tone.Time(duration).toSeconds());
                const g = audioChain.voiceGain.gain;
                g.setValueAtTime(1, t + dur);
                g.linearRampToValueAtTime(0, t + dur + PLUCK_FADE_SEC);
            } else {
                audioChain.engine.triggerAttackRelease(n, duration, time);
            }
        }
    };
}

// 实时把预设写到现有节点（不重建效果节点；同引擎也不重建，不增加手势延迟）。
function applyPreset(preset) {
    if (!audioChain) return;
    const p = sanitizePreset(preset);
    ensureEngine(p);
    const eng = audioChain.engine;
    const adsr = {
        attack: p.env.attack, decay: p.env.decay,
        sustain: p.env.sustain, release: p.env.release
    };

    if (p.engine === 'wave') {
        // 波表引擎内部自行处理双振/低音/LFO/滤波包络/音量包络
        eng.set(p);
    } else if (p.engine === 'mono') {
        eng.set({
            oscillator: { type: 'fat' + p.osc.wave, count: p.osc.layers, spread: p.osc.spread },
            envelope: adsr,
            filter: { type: p.filt.type, Q: p.filt.q },
            filterEnvelope: {
                attack: p.filt.fAttack, decay: p.filt.fDecay,
                sustain: p.filt.fSustain, release: p.filt.fRelease,
                baseFrequency: p.filt.fBase, octaves: p.filt.fOctaves
            }
        });
    } else if (p.engine === 'fm') {
        eng.set({
            harmonicity: p.osc.harmonicity,
            modulationIndex: p.osc.modIndex,
            envelope: adsr
        });
    } else if (p.engine === 'pluck') {
        eng.set({
            attackNoise: p.osc.attackNoise,
            dampening: p.osc.dampening,
            resonance: p.osc.resonance
        });
    } else {
        eng.set({ oscillator: { type: p.osc.wave }, envelope: adsr });
    }
    eng.volume.value = p.volume;

    // 共用滤波器：wave 引擎自带滤波与包络，这里把外部分频点完全打开，避免双重滤波；
    // 其余旧引擎沿用共用静态滤波（mono 内部滤波包络维持原状）。
    if (p.engine === 'wave') {
        audioChain.filter.set({ type: 'lowpass', frequency: 18000, Q: 0.7 });
    } else {
        audioChain.filter.set({ type: p.filt.type, frequency: p.filt.cutoff, Q: p.filt.q });
    }

    // 效果参数与发送量
    audioChain.delay.set({ delayTime: p.fx.delayTime, feedback: p.fx.delayFeedback });
    audioChain.delaySend.gain.value = p.fx.delayWet;

    audioChain.chorus.set({ frequency: p.fx.chorusFreq, depth: p.fx.chorusDepth });
    audioChain.chorusSend.gain.value = p.fx.chorusWet;

    audioChain.distortion.set({ distortion: p.fx.distortion });
    audioChain.distSend.gain.value = p.fx.distortionWet;

    audioChain.reverb.set({ roomSize: p.fx.reverbSize });
    audioChain.reverbSend.gain.value = p.fx.reverbWet;

    currentPreset = clonePreset(p);
}

function getCurrentPreset() {
    return currentPreset ? clonePreset(currentPreset) : clonePreset(DEFAULT_PRESET);
}

// ---------- 回放临时切换 ----------
function beginPlaybackPreset(workTimbre) {
    presetBeforePlayback = currentPreset ? clonePreset(currentPreset) : null;
    let p;
    try {
        p = sanitizePreset(workTimbre);
    } catch (e) {
        p = clonePreset(DEFAULT_PRESET);
    }
    applyPreset(p);
}

function endPlaybackPreset() {
    if (presetBeforePlayback) {
        applyPreset(presetBeforePlayback);
        presetBeforePlayback = null;
    }
}
