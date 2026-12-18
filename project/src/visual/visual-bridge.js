// ============================================================
// Visual Studio · 音乐输入桥接层
// 把三条演奏路径归一化成 VisualMusic.state，供所有主题每帧读取：
//   1) 实时演奏（Explore / Create 非回放）：直接订阅现有 gesture:* 事件，
//      不修改 06/08/09 的识别与合成逻辑；
//   2) Learn：由 11-learn.js 在正确/错误瞬间调用 notifyAttack/notifyError；
//   3) Create 回放：由 12-create.js 在视觉时间轴到点时调用 notifyAttack/Release，
//      并可携带精确 durationMs（endMs-startMs）与 octave。
// 本模块不操作 Three 对象，只维护电平、当前音、八度与触发脉冲队列。
// ============================================================
(function () {
    'use strict';

    const D = window.VisualDefaults;
    const NOTE_ORDER = D.NOTE_ORDER;

    function noteIndex(note) {
        const i = NOTE_ORDER.indexOf(note);
        return i < 0 ? 0 : i;
    }

    const state = {
        mode: 'explore',      // 镜像全局 mode
        playing: false,       // 镜像 Create 回放状态
        held: false,          // 是否处于持续音
        level: 0,             // 平滑后的总强度 0~1（快攻击、慢释放）
        note: null,           // 当前/最近音名
        noteIndex: 0,         // 0~6
        octave: 0,            // 0|1
        source: null,         // live | learn | playback | external
        errorFlash: 0,        // Learn 错误反馈强度（指数衰减）
        pulses: []            // 触发脉冲（波纹/爆发），带出生时间与时长
    };

    let pulseId = 0;
    let autoReleaseAt = 0;    // 短音（Learn/回放）自动释放时刻；0 表示等待显式 release

    function pushPulse(kind, note, octave, strength, durationMs) {
        const now = performance.now();
        state.pulses.push({
            id: ++pulseId,
            kind: kind,                 // 'attack' | 'error'
            index: note ? noteIndex(note) : 0,
            note: note || null,
            octave: Number(octave) === 1 ? 1 : 0,
            strength: strength,
            born: now,
            dur: Math.max(120, durationMs || 420)
        });
        // 脉冲上限，极端连续输入时丢弃最旧的，避免数组无限增长。
        if (state.pulses.length > 32) {
            state.pulses.splice(0, state.pulses.length - 32);
        }
    }

    // 统一的起音入口。Learn/回放/未来其他输入都可直接调用。
    function notifyAttack(opts) {
        const o = opts || {};
        if (!o.note || NOTE_ORDER.indexOf(o.note) < 0) return;

        state.note = o.note;
        state.noteIndex = noteIndex(o.note);
        state.octave = Number(o.octave) === 1 ? 1 : 0;
        state.source = o.source || 'external';
        state.held = true;
        state.errorFlash = 0;
        state.level = Math.max(state.level, 0.85 * (o.strength || 1));

        autoReleaseAt = o.durationMs ? performance.now() + o.durationMs : 0;
        pushPulse('attack', o.note, state.octave, o.strength || 1, o.durationMs);

        // 同时在总线上广播归一化事件，供后续扩展（主题外的 UI/分析）订阅。
        AppBus.emit('music:attack', {
            note: o.note,
            index: state.noteIndex,
            octave: state.octave,
            source: state.source,
            durationMs: o.durationMs || null
        });
    }

    // 统一释音入口。实时握拳/松键、回放 release 事件、模式切换都会走到。
    function notifyRelease(opts) {
        const o = opts || {};
        state.held = false;
        autoReleaseAt = 0;
        AppBus.emit('music:release', {
            source: o.source || state.source,
            reason: o.reason || null
        });
    }

    // Learn 错误音：不改变当前音高，只给主题一个红色错误脉冲。
    function notifyError(opts) {
        const o = opts || {};
        state.errorFlash = 1;
        state.level = Math.max(state.level, 0.5);
        pushPulse('error', null, 0, 0.9, 480);
        AppBus.emit('music:error', { source: 'learn' });
    }

    // 每帧由 VisualManager 调用（dt 秒）。
    function update(dt) {
        // 安全镜像其他经典脚本中的全局状态（这些脚本先于本文件加载）。
        try {
            if (typeof mode !== 'undefined') state.mode = mode;
            if (typeof playState !== 'undefined') state.playing = (playState === 'playing');
        } catch (e) { /* 全局词法绑定异常时保持上一次值 */ }

        const now = performance.now();

        // Learn 短音 / 带时长的回放事件：到时自动释放，避免长亮。
        if (state.held && autoReleaseAt && now >= autoReleaseAt) {
            notifyRelease({ source: state.source, reason: 'duration-end' });
        }
        // 回放被停止/结束但 release 事件缺失时的兜底：playState 回到 idle 即释放。
        if (state.held && state.source === 'playback' && !state.playing) {
            notifyRelease({ source: 'playback', reason: 'playback-stopped' });
        }

        // 快攻击、慢释放的平滑包络（参考成熟可视化器的 attack/release 思路）。
        const target = state.held ? 1 : 0;
        const k = 1 - Math.exp(-dt * (target ? 16 : 7));
        state.level += (target - state.level) * k;
        if (state.level < 0.001 && target === 0) state.level = 0;

        state.errorFlash = Math.max(0, state.errorFlash - dt * 2.4);

        // 清理过期脉冲（保留一小段淡出尾巴）。
        state.pulses = state.pulses.filter(p => now - p.born < p.dur + 260);
    }

    // ---------- 实时路径：直接订阅手势总线（与 07/08 的模式守卫保持一致） ----------
    AppBus.on('gesture:note', ({ value: note }) => {
        if (state.mode === 'learn') return;                                  // Learn 由 11 自行通知
        if (state.mode === 'create' && state.playing) return;                // 回放中由时间轴通知
        const octave = (window.PitchState && PitchState.octave === 1) ? 1 : 0;
        notifyAttack({ note, octave, source: 'live' });
    });

    AppBus.on('gesture:release', () => {
        if (state.mode === 'learn') return;
        if (state.mode === 'create' && state.playing) return;
        if (state.held) notifyRelease({ source: 'live' });
    });

    // 模式切换时 13 会先发 release；这里再做一次兜底，防止切到 Learn 后电平残留。
    AppBus.on('gesture:fist', () => {
        if (state.mode !== 'learn' && state.held) notifyRelease({ source: 'live', reason: 'fist' });
    });

    window.VisualMusic = {
        state,
        update,
        notifyAttack,
        notifyRelease,
        notifyError
    };
})();
