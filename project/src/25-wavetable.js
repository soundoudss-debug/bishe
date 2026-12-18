// ========== Serum-lite 简化波表引擎（v3，engine = 'wave'） ==========
// 纯代码生成 5 张谐波波表；每个振荡器 = 相邻两帧等功率交叉淡化，
// 因此“变形(morph)”是连续增益，既可用手拖，也能被 LFO 以音频速率调制。
// 结构：A/B 双振（叠加层数/散开/立体声宽度）+ 低音层 + 滤波包络 + 音量包络 + 单 LFO。
// 单音旋律场景：所有发声节点在创建预设时一次性建好并常驻，音符只做参数调度，
// 不随每次弹奏新建振荡器，不增加手势到发声的延迟。
// 对外接口与 Tone 乐器一致：connect / set / triggerAttack / triggerRelease /
// triggerAttackRelease / dispose，并提供可写的 volume.value（dB）。
(function (global) {
    'use strict';

    // 代码生成的 5 张基础波表（谐波系数，天然抗混叠，不下载任何文件）
    const FRAME_KINDS = ['sine', 'triangle', 'saw', 'square', 'pulse'];

    // 三个可选“波表组”，每组是一对用于渐变的相邻帧
    const TABLE_PAIRS = {
        soft: ['sine', 'triangle'],
        classic: ['triangle', 'saw'],
        digital: ['square', 'pulse']
    };

    const MAX_LAYERS = 5;
    const FILTER_MIN = 40;       // 滤波器频率指数渐变下限，避免到 0
    const GAIN_FLOOR = 0.0001;   // 音量包络指数渐变下限（约 -80dB，听感为静音）

    let waveCache = null;        // { ctx, Map<kind, PeriodicWave> }

    function getCtx() {
        const tc = (typeof Tone !== 'undefined' && Tone.getContext) ? Tone.getContext() : null;
        return (tc && (tc.rawContext || tc._context)) || tc;
    }

    function dbToGain(db) {
        return Math.pow(10, Number(db) / 20);
    }

    function clamp(v, min, max, fallback) {
        v = Number(v);
        if (!isFinite(v)) v = fallback;
        return Math.min(max, Math.max(min, v));
    }

    // 由傅里叶系数生成 PeriodicWave；imag 为正弦项。
    function buildPeriodicWave(ctx, kind) {
        const H = 64;
        const real = new Float32Array(H);
        const imag = new Float32Array(H);
        for (let h = 1; h < H; h++) {
            if (kind === 'sine') {
                if (h === 1) imag[h] = 1;
            } else if (kind === 'triangle') {
                if (h % 2 === 1) {
                    const k = (h - 1) / 2;
                    imag[h] = ((k % 2 === 0) ? 1 : -1) * (8 / (Math.PI * Math.PI)) / (h * h);
                }
            } else if (kind === 'saw') {
                imag[h] = 2 / (Math.PI * h);
            } else if (kind === 'square') {
                if (h % 2 === 1) imag[h] = 4 / (Math.PI * h);
            } else if (kind === 'pulse') {
                // 占空比 0.25 的脉冲波，比方波更亮、带偶次谐波
                const duty = 0.25;
                imag[h] = 2 * Math.sin(Math.PI * h * duty) / (Math.PI * h);
            }
        }
        return ctx.createPeriodicWave(real, imag);
    }

    function getWave(ctx, kind) {
        if (!waveCache || waveCache.ctx !== ctx) {
            waveCache = { ctx: ctx, waves: new Map() };
        }
        if (!waveCache.waves.has(kind)) {
            waveCache.waves.set(kind, buildPeriodicWave(ctx, kind));
        }
        return waveCache.waves.get(kind);
    }

    // 等功率交叉淡化曲线：输入 x∈[-1,1]，实际变形量取 f=clamp(x,0,1)。
    // 0 号帧增益 cos(f*π/2)，1 号帧增益 sin(f*π/2)。
    function makeMorphCurve(which) {
        const N = 257;
        const curve = new Float32Array(N);
        for (let i = 0; i < N; i++) {
            const x = -1 + 2 * i / (N - 1);
            const f = Math.max(0, Math.min(1, x));
            curve[i] = (which === 0)
                ? Math.cos(f * Math.PI / 2)
                : Math.sin(f * Math.PI / 2);
        }
        return curve;
    }

    // 判断是否为底层原生 AudioNode（不能用 ctx.AudioNode：AudioNode 是全局构造函数，
    // AudioContext 实例上并没有该属性）。原生节点的 context 严格等于当前原生上下文。
    function isNativeNode(node, ctx) {
        return !!node &&
            typeof node.connect === 'function' &&
            typeof node.disconnect === 'function' &&
            'numberOfInputs' in node &&
            node.context === ctx;
    }

    // Tone 节点 -> 其底层原生 AudioNode（用于原生图与 Tone 效果链交界）。
    function nativeInput(node, ctx, depth) {
        depth = depth || 0;
        if (!node || depth > 8) return null;
        if (isNativeNode(node, ctx)) return node;
        if (node.input && node.input !== node) return nativeInput(node.input, ctx, depth + 1);
        return null;
    }

    function createWaveEngine(initialPreset) {
        const ctx = getCtx();
        const curve0 = makeMorphCurve(0);
        const curve1 = makeMorphCurve(1);

        // ---- 输出段：amp(音量包络) -> trem(LFO音量) -> filter(滤波包络) -> out(dB音量) ----
        const out = ctx.createGain();
        out.gain.value = dbToGain(initialPreset.volume);

        const filter = ctx.createBiquadFilter();
        filter.type = initialPreset.filt.type || 'lowpass';
        filter.Q.value = initialPreset.filt.q;
        filter.frequency.value = initialPreset.filt.cutoff;

        const trem = ctx.createGain();
        trem.gain.value = 1;

        const amp = ctx.createGain();
        amp.gain.value = 0;

        amp.connect(filter);
        filter.connect(trem);
        trem.connect(out);

        const mix = ctx.createGain();
        mix.gain.value = 1;
        mix.connect(amp);

        // ---- 一个波表振荡器模块（A 或 B）：最多 5 层，每层两帧交叉淡化 ----
        function makeOscModule() {
            const level = ctx.createGain();
            level.gain.value = 0.8;
            level.connect(mix);

            const bus0 = ctx.createGain();
            const bus1 = ctx.createGain();
            bus0.gain.value = 0;
            bus1.gain.value = 0;
            bus0.connect(level);
            bus1.connect(level);

            // 变形控制信号 = 恒定位置 + LFO 叠加，经两条等功率曲线驱动两个总线增益
            const ctrl = ctx.createGain();
            ctrl.gain.value = 1;
            const pos = ctx.createConstantSource();
            pos.offset.value = 0;
            const sh0 = ctx.createWaveShaper();
            const sh1 = ctx.createWaveShaper();
            sh0.curve = curve0;
            sh1.curve = curve1;
            pos.connect(ctrl);
            ctrl.connect(sh0);
            ctrl.connect(sh1);
            sh0.connect(bus0.gain);
            sh1.connect(bus1.gain);
            pos.start();

            const layers = [];
            for (let i = 0; i < MAX_LAYERS; i++) {
                const o0 = ctx.createOscillator();
                const o1 = ctx.createOscillator();
                const g0 = ctx.createGain();
                const g1 = ctx.createGain();
                let pan0 = null, pan1 = null;

                if (ctx.createStereoPanner) {
                    pan0 = ctx.createStereoPanner();
                    pan1 = ctx.createStereoPanner();
                    o0.connect(g0); g0.connect(pan0); pan0.connect(bus0);
                    o1.connect(g1); g1.connect(pan1); pan1.connect(bus1);
                } else {
                    o0.connect(g0); g0.connect(bus0);
                    o1.connect(g1); g1.connect(bus1);
                }
                o0.start();
                o1.start();
                layers.push({ o0: o0, o1: o1, g0: g0, g1: g1, pan0: pan0, pan1: pan1 });
            }

            return {
                level: level, ctrl: ctrl, pos: pos, layers: layers,
                tableKey: null, oct: 0
            };
        }

        const modA = makeOscModule();
        const modB = makeOscModule();

        // ---- 低音层 ----
        const subOsc = ctx.createOscillator();
        const subGain = ctx.createGain();
        subGain.gain.value = 0;
        subOsc.connect(subGain);
        subGain.connect(mix);
        subOsc.start();
        let subShape = null;

        // ---- 单个 LFO：振荡源 -> 深度增益 -> 目标参数 ----
        const lfo = ctx.createOscillator();
        lfo.type = 'sine';
        const lfoDepth = ctx.createGain();
        lfoDepth.gain.value = 0;
        lfo.connect(lfoDepth);
        lfo.start();

        let cfg = initialPreset;

        function applyOscModule(m, mp) {
            const pair = TABLE_PAIRS[mp.table] || TABLE_PAIRS.classic;
            if (m.tableKey !== mp.table) {
                const w0 = getWave(ctx, pair[0]);
                const w1 = getWave(ctx, pair[1]);
                m.layers.forEach(function (L) {
                    try {
                        L.o0.setPeriodicWave(w0);
                        L.o1.setPeriodicWave(w1);
                    } catch (e) {
                        L.o0.type = pair[0] === 'pulse' ? 'square' : pair[0];
                        L.o1.type = pair[1] === 'pulse' ? 'square' : pair[1];
                    }
                });
                m.tableKey = mp.table;
            }

            // 手动变形位置（LFO 叠加在 ctrl 上，不覆盖该恒定值）
            try { m.pos.offset.setTargetAtTime(mp.morph, ctx.currentTime, 0.01); }
            catch (e) { m.pos.offset.value = mp.morph; }

            m.level.gain.value = mp.level;
            m.oct = mp.oct;

            const n = mp.layers;
            const norm = 1 / Math.sqrt(n);   // 叠加层能量归一，防削波
            for (let i = 0; i < MAX_LAYERS; i++) {
                const L = m.layers[i];
                const active = i < n;
                const c = (n <= 1) ? 0 : (i / (n - 1) - 0.5) * 2;  // -1..1 居中
                L.g0.gain.value = active ? norm : 0;
                L.g1.gain.value = active ? norm : 0;
                const detuneCents = active ? c * mp.spread : 0;
                L.o0.detune.value = detuneCents;
                L.o1.detune.value = detuneCents;
                if (L.pan0) {
                    const pan = active ? c * mp.width : 0;
                    L.pan0.pan.value = pan;
                    L.pan1.pan.value = pan;
                }
            }
        }

        function applySub(s) {
            if (subShape !== s.shape) {
                subOsc.type = (s.shape === 'triangle' || s.shape === 'square') ? s.shape : 'sine';
                subShape = s.shape;
            }
            subGain.gain.value = s.on ? s.level : 0;
        }

        // 收集可被 LFO 调制的音高参数（A/B 全部层 + 低音）
        function pitchParams() {
            const list = [];
            [modA, modB].forEach(function (m) {
                m.layers.forEach(function (L) { list.push(L.o0.detune, L.o1.detune); });
            });
            list.push(subOsc.detune);
            return list;
        }

        function applyLfo() {
            const l = cfg.wave.lfo;
            try { lfo.frequency.setTargetAtTime(l.rate, ctx.currentTime, 0.02); }
            catch (e) { lfo.frequency.value = l.rate; }

            try { lfoDepth.disconnect(); } catch (e) {}

            if (l.target === 'off' || l.depth <= 0) {
                lfoDepth.gain.value = 0;
                return;
            }

            if (l.target === 'cutoff') {
                // 以当前截止频率为基准的频率偏移（Hz）
                lfoDepth.gain.value = l.depth * Math.min(cfg.filt.cutoff * 0.6, 4000);
                lfoDepth.connect(filter.frequency);
            } else if (l.target === 'pitch') {
                lfoDepth.gain.value = l.depth * 100;   // 最大 ±100 音分
                pitchParams().forEach(function (param) { lfoDepth.connect(param); });
            } else if (l.target === 'volume') {
                lfoDepth.gain.value = l.depth * 0.5;
                lfoDepth.connect(trem.gain);
            } else if (l.target === 'morph') {
                lfoDepth.gain.value = l.depth;
                lfoDepth.connect(modA.ctrl);
                lfoDepth.connect(modB.ctrl);
            }
        }

        // 把音符名换算成频率并应用各振八度
        function applyNoteFrequency(note, t) {
            const base = Tone.Frequency(note).toFrequency();
            const fa = base * Math.pow(2, modA.oct);
            const fb = base * Math.pow(2, modB.oct);
            const fs = base * Math.pow(2, cfg.wave.sub.oct);
            modA.layers.forEach(function (L) {
                L.o0.frequency.setValueAtTime(fa, t);
                L.o1.frequency.setValueAtTime(fa, t);
            });
            modB.layers.forEach(function (L) {
                L.o0.frequency.setValueAtTime(fb, t);
                L.o1.frequency.setValueAtTime(fb, t);
            });
            subOsc.frequency.setValueAtTime(fs, t);
        }

        function scheduleFilterAttack(t) {
            const f = cfg.filt;
            const cut = clamp(f.cutoff, FILTER_MIN, 18000, 8000);
            const amt = Number(f.amt) || 0;
            const peak = clamp(cut * Math.pow(2, amt), FILTER_MIN, 18000, cut);
            const sus = clamp(cut * Math.pow(2, amt * f.fSustain), FILTER_MIN, 18000, cut);
            const atk = Math.max(0.002, f.fAttack);
            filter.frequency.cancelScheduledValues(t);
            filter.frequency.setValueAtTime(cut, t);
            filter.frequency.exponentialRampToValueAtTime(peak, t + atk);
            filter.frequency.exponentialRampToValueAtTime(Math.max(sus, FILTER_MIN), t + atk + f.fDecay);
        }

        function scheduleFilterRelease(t) {
            const f = cfg.filt;
            const cut = clamp(f.cutoff, FILTER_MIN, 18000, 8000);
            const rel = Math.max(0.01, f.fRelease);
            const cur = Math.max(Number(filter.frequency.value) || cut, FILTER_MIN);
            filter.frequency.cancelScheduledValues(t);
            filter.frequency.setValueAtTime(cur, t);
            filter.frequency.exponentialRampToValueAtTime(cut, t + rel);
        }

        const engine = {
            // 供主链 eng.volume.value = dB 使用
            volume: {
                set value(v) { out.gain.value = dbToGain(v); },
                get value() { return 20 * Math.log10(Math.max(out.gain.value, GAIN_FLOOR)); }
            },

            connect(dest) {
                const target = nativeInput(dest, ctx) || dest;
                out.connect(target);
                return engine;
            },

            set(preset) {
                cfg = preset;
                filter.type = cfg.filt.type;
                filter.Q.value = cfg.filt.q;
                applyOscModule(modA, cfg.wave.oscA);
                applyOscModule(modB, cfg.wave.oscB);
                applySub(cfg.wave.sub);
                out.gain.value = dbToGain(cfg.volume);
                applyLfo();
                return engine;
            },

            triggerAttack(note, time) {
                const t = (time === undefined || time === null) ? ctx.currentTime : time;
                applyNoteFrequency(note, t);

                const e = cfg.env;
                const atk = Math.max(0.002, e.attack);
                amp.gain.cancelScheduledValues(t);
                amp.gain.setValueAtTime(Math.max(amp.gain.value, GAIN_FLOOR), t);
                // ADSR：起音先到峰值 1，再衰减到保持电平（旧实现误把起音终点设成 sustain，音头偏弱）
                amp.gain.exponentialRampToValueAtTime(1.0, t + atk);
                amp.gain.exponentialRampToValueAtTime(Math.max(e.sustain, GAIN_FLOOR), t + atk + Math.max(0.01, e.decay));

                scheduleFilterAttack(t);
            },

            triggerRelease(time) {
                const t = (time === undefined || time === null) ? ctx.currentTime : time;
                const rel = Math.max(0.01, cfg.env.release);
                amp.gain.cancelScheduledValues(t);
                amp.gain.setValueAtTime(Math.max(amp.gain.value, GAIN_FLOOR), t);
                amp.gain.exponentialRampToValueAtTime(GAIN_FLOOR, t + rel);
                scheduleFilterRelease(t);
            },

            triggerAttackRelease(note, duration, time) {
                const t = (time === undefined || time === null) ? ctx.currentTime : time;
                let dur = 0.3;
                try { dur = Number(Tone.Time(duration).toSeconds()) || dur; } catch (e) {}
                engine.triggerAttack(note, t);
                engine.triggerRelease(t + dur);
            },

            dispose() {
                try { lfoDepth.disconnect(); } catch (e) {}
                try { lfo.stop(); } catch (e) {}
                [modA, modB].forEach(function (m) {
                    try { m.pos.stop(); } catch (e) {}
                    m.layers.forEach(function (L) {
                        try { L.o0.stop(); L.o1.stop(); } catch (e) {}
                    });
                });
                try { subOsc.stop(); } catch (e) {}
                try { out.disconnect(); } catch (e) {}
            }
        };

        engine.set(initialPreset);
        return engine;
    }

    global.WaveSynth = {
        create: createWaveEngine,
        tables: Object.keys(TABLE_PAIRS),
        frames: FRAME_KINDS.slice()
    };
})(typeof window !== 'undefined' ? window : globalThis);
