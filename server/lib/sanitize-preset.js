// ============================================================
// 音色预设清洗：与前端 sanitizePreset 同规则。
// 非对象拒绝；sampler 拒绝；v1 自动迁移；越界自动夹到安全范围；
// 未知字段忽略；名称截断。
// ============================================================
const { ENUMS, LIMITS, makeDefaultPreset, genPresetId } = require('./limits');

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

// v1 旧结构迁移到 v2（引擎固定 synth）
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

function sanitizeWtOsc(o, d) {
    o = o || {};
    const L = LIMITS.wtOsc;
    return {
        table: clampEnum(o.table, ENUMS.wtTables, d.table),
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
            on: (sub.on === 1 || sub.on === true) ? 1 : 0,
            shape: clampEnum(sub.shape, ENUMS.wtSubShapes, d.sub.shape),
            oct: clampInt(sub.oct, LIMITS.wtSub.oct[0], LIMITS.wtSub.oct[1], d.sub.oct),
            level: clampNum(sub.level, LIMITS.wtSub.level[0], LIMITS.wtSub.level[1], d.sub.level)
        },
        lfo: {
            rate: clampNum(lfo.rate, LIMITS.wtLfo.rate[0], LIMITS.wtLfo.rate[1], d.lfo.rate),
            depth: clampNum(lfo.depth, LIMITS.wtLfo.depth[0], LIMITS.wtLfo.depth[1], d.lfo.depth),
            target: clampEnum(lfo.target, ENUMS.lfoTargets, d.lfo.target)
        }
    };
}

function sanitizePreset(raw) {
    if (!raw || typeof raw !== 'object') {
        throw new Error('不是有效的音色预设对象');
    }
    const ver = Number(raw.presetFormatVersion);
    const src = (ver === 2 || ver === 3) ? raw : migrateV1(raw);

    const engine = clampEnum(src.engine, ENUMS.engines, 'synth');
    if (engine === 'sampler') {
        throw new Error('采样引擎暂不支持');
    }

    const L = LIMITS;
    const d = makeDefaultPreset();
    const so = src.osc || {};
    const en = src.env || {};
    const fi = src.filt || {};
    const fx = src.fx || {};

    return {
        presetFormatVersion: 3,
        engine,
        id: (typeof src.id === 'string' && src.id) ? src.id : genPresetId(),
        name: (typeof src.name === 'string' && src.name)
            ? src.name.slice(0, L.nameMax) : d.name,
        builtIn: src.builtIn === true,
        osc: {
            wave: clampEnum(so.wave, ENUMS.waves, d.osc.wave),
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
            type: clampEnum(fi.type, ENUMS.filters, d.filt.type),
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

module.exports = sanitizePreset;
