// ============================================================
// 音色参数范围 / 枚举 / 默认预设（与前端 19-timbre.js 的 PRESET_LIMITS 一致）
// 改范围时前端与本文件要同步。
// ============================================================
const ENUMS = {
    engines: ['synth', 'mono', 'fm', 'pluck', 'wave', 'sampler'],
    waves: ['sine', 'triangle', 'sawtooth', 'square'],
    filters: ['lowpass', 'highpass', 'bandpass'],
    wtTables: ['soft', 'classic', 'digital'],
    wtSubShapes: ['sine', 'triangle', 'square'],
    lfoTargets: ['off', 'cutoff', 'pitch', 'volume', 'morph']
};

const LIMITS = {
    nameMax: 30,
    osc: {
        layers: [2, 5],
        spread: [5, 60],
        harmonicity: [0.5, 8],
        modIndex: [0, 20],
        attackNoise: [0.1, 8],
        dampening: [500, 8000],
        resonance: [0.1, 0.99]
    },
    env: {
        attack: [0, 0.15],
        decay: [0.01, 2],
        sustain: [0.1, 1],
        release: [0.01, 0.5]
    },
    filt: {
        cutoff: [200, 12000],
        q: [0.1, 12],
        amt: [-4, 4],
        fAttack: [0.001, 0.5],
        fDecay: [0.01, 2],
        fSustain: [0, 1],
        fRelease: [0.01, 2],
        fBase: [80, 2000],
        fOctaves: [1, 7]
    },
    wtOsc: {
        morph: [0, 1],
        layers: [1, 5],
        spread: [0, 60],
        width: [0, 1],
        level: [0, 1],
        oct: [-2, 1]
    },
    wtSub: {
        level: [0, 1],
        oct: [-2, 0]
    },
    wtLfo: {
        rate: [0.05, 20],
        depth: [0, 1]
    },
    fx: {
        delayTime: [0.05, 0.75],
        delayFeedback: [0, 0.6],
        delayWet: [0, 0.7],
        chorusFreq: [0.1, 8],
        chorusDepth: [0, 1],
        chorusWet: [0, 1],
        distortion: [0, 0.8],
        distortionWet: [0, 1],
        reverbSize: [0, 1],
        reverbWet: [0, 1]
    },
    volume: [-40, -6],
    octaveShift: [-2, 1]
};

// wave 波表引擎默认参数（与前端 19-timbre.js 一致）
function makeDefaultWaveBlock() {
    return {
        oscA: { table: 'classic', morph: 0.25, layers: 3, spread: 18, width: 0.55, level: 0.8, oct: 0 },
        oscB: { table: 'soft', morph: 0.1, layers: 2, spread: 12, width: 0.35, level: 0.5, oct: 0 },
        sub: { on: 0, shape: 'sine', oct: -1, level: 0.5 },
        lfo: { rate: 5, depth: 0, target: 'off' }
    };
}

// 默认预设：三角波，release 固定 0.1（对应前端 noteFadeOutMs=100）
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
        env: { attack: 0.08, decay: 0.3, sustain: 0.6, release: 0.1 },
        filt: {
            type: 'lowpass', cutoff: 10000, q: 1, amt: 2,
            fAttack: 0.01, fDecay: 0.2, fSustain: 0.5, fRelease: 0.5,
            fBase: 200, fOctaves: 3
        },
        fx: {
            delayTime: 0.25, delayFeedback: 0.3, delayWet: 0,
            chorusFreq: 1.5, chorusDepth: 0.7, chorusWet: 0,
            distortion: 0, distortionWet: 0,
            reverbSize: 0.5, reverbWet: 0.2
        },
        wave: makeDefaultWaveBlock(),
        volume: -14,
        octaveShift: 0
    };
}

function genPresetId() {
    return 'tp_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
}

module.exports = { ENUMS, LIMITS, makeDefaultPreset, genPresetId };
