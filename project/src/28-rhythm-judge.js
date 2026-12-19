// ========== 节奏游戏·判定与计分（纯逻辑，不碰 DOM / 音频 / 手势） ==========
// 一个 Session 对应一次演奏：输入“音名 + 歌曲时间(秒)”，输出判定事件；
// 游戏层每帧调用 update(songTime) 把超过晚判定窗仍未击中的音自动判 Miss。
// 时间单位：内部一律秒；CONFIG.rhythm 的毫秒在创建时换算。
//
// 判定规则（第一阶段）：
//   Perfect：音高正确且 |误差| ≤ perfectMs
//   Good   ：音高正确且 |误差| ≤ goodMs
//   Miss   ：超过 goodMs 仍未击中（由 update 判定）
//   音高错误但时间在窗口内：发 'wrong' 反馈并中断连击，但不消耗目标音；
//                          目标音保留，超时后仍会记一次 Miss（受握拳复位限制，通常来不及补救）。
//   窗口外的手势：忽略，不扣分、不断连击。
const RhythmJudge = (function () {
    function createSession(chart, options) {
        const cfg = Object.assign({
            perfectMs: 80,
            goodMs: 150,
            inputOffsetMs: 0,
            scorePerfect: 1000,
            scoreGood: 600,
            accuracyGoodWeight: 0.5,
            octaveCheck: true       // 是否校验空格选择的音区与谱面八度一致
        }, (typeof CONFIG !== 'undefined' && CONFIG.rhythm) || {}, options || {});

        const beatSec = 60 / (Number(chart && chart.bpm) || 60);
        const perfectSec = cfg.perfectMs / 1000;
        const goodSec = cfg.goodMs / 1000;
        const offsetSec = cfg.inputOffsetMs / 1000;

        // 目标音按 startBeat 排序后复制为可变状态，不修改原始谱面。
        const targets = (chart && Array.isArray(chart.notes) ? chart.notes : [])
            .slice()
            .sort((a, b) => a.startBeat - b.startBeat)
            .map((n, i) => ({
                index: i,
                pitch: n.pitch,
                octave: Number.isInteger(n.octave) ? n.octave : 0,
                time: n.startBeat * beatSec,
                duration: (Number(n.durationBeats) || 1) * beatSec,
                status: 'pending',      // pending | hit | missed
                judgment: null          // perfect | good | miss
            }));

        const stats = {
            perfect: 0,
            good: 0,
            miss: 0,
            combo: 0,
            maxCombo: 0,
            score: 0
        };
        let finished = false;
        const eventHandler = (options && options.onEvent) || null;

        function emit(type, payload) {
            if (!eventHandler) return;
            try { eventHandler(type, Object.assign({ type }, payload)); }
            catch (err) { console.error('RhythmJudge 事件回调异常：', err); }
        }

        function totalNotes() { return targets.length; }

        function resolvedCount() {
            return stats.perfect + stats.good + stats.miss;
        }

        // 实时准确率：已判定音符中 Perfect=1、Good=weight、Miss=0；
        // 全部结束后分母等于总音符数。
        function accuracy() {
            const resolved = resolvedCount();
            if (!resolved) return 100;
            const weighted = stats.perfect + stats.good * cfg.accuracyGoodWeight;
            return Math.round((weighted / resolved) * 1000) / 10;
        }

        function results() {
            return {
                total: totalNotes(),
                perfect: stats.perfect,
                good: stats.good,
                miss: stats.miss,
                maxCombo: stats.maxCombo,
                score: stats.score,
                accuracy: accuracy(),
                finished
            };
        }

        function checkFinished() {
            if (!finished && targets.every(n => n.status !== 'pending')) {
                finished = true;
                emit('complete', results());
            }
        }

        // 处理一次手势/键盘输入。songTimeSec 为时钟换算出的歌曲时间（第 0 拍为 0）；
        // inputOctave 为玩家当前空格选择的音区（0/1），用于八度校验。
        function handleInput(pitch, songTimeSec, inputOctave) {
            if (finished || !pitch || !Number.isFinite(songTimeSec)) return null;

            // 补偿识别链路固定延迟：偏移为正表示实际起意早于事件确认时间。
            const inputTime = songTimeSec - offsetSec;

            // 在 ±good 窗口内寻找时间最近的未判定目标（允许略提前击打下一音）。
            let candidate = null;
            let bestAbs = Infinity;
            for (const n of targets) {
                if (n.status !== 'pending') continue;
                const delta = inputTime - n.time;
                const abs = Math.abs(delta);
                if (abs <= goodSec && abs < bestAbs) {
                    bestAbs = abs;
                    candidate = n;
                }
            }

            // 窗口内没有可匹配的目标：间隙误触，不惩罚。
            if (!candidate) return { type: 'ignored' };

            // 音高不符：中断连击并提示，但不消耗目标，超时后自动 Miss。
            if (candidate.pitch !== pitch) {
                stats.combo = 0;
                emit('wrong', {
                    target: candidate,
                    inputPitch: pitch,
                    deltaMs: Math.round((inputTime - candidate.time) * 1000)
                });
                return { type: 'wrong', target: candidate };
            }

            // 音名正确但音区（空格八度）不符：同样不消耗目标，超时后自动 Miss。
            // 节奏模式把空格视为“音区选择”，要求与谱面 octave 一致。
            const requiredOctave = Number.isInteger(candidate.octave) ? candidate.octave : 0;
            const playedOctave = Number.isInteger(inputOctave) ? inputOctave : 0;
            if (cfg.octaveCheck && playedOctave !== requiredOctave) {
                stats.combo = 0;
                emit('wrong-octave', {
                    target: candidate,
                    requiredOctave,
                    playedOctave,
                    deltaMs: Math.round((inputTime - candidate.time) * 1000)
                });
                return { type: 'wrong-octave', target: candidate, requiredOctave, playedOctave };
            }

            const deltaMs = Math.round((inputTime - candidate.time) * 1000);
            const judgment = bestAbs <= perfectSec ? 'perfect' : 'good';

            candidate.status = 'hit';
            candidate.judgment = judgment;
            candidate.deltaMs = deltaMs;

            if (judgment === 'perfect') {
                stats.perfect++;
                stats.score += cfg.scorePerfect;
            } else {
                stats.good++;
                stats.score += cfg.scoreGood;
            }
            stats.combo++;
            if (stats.combo > stats.maxCombo) stats.maxCombo = stats.combo;

            emit('hit', {
                judgment,
                target: candidate,
                deltaMs,
                stats: Object.assign({}, stats),
                accuracy: accuracy()
            });
            checkFinished();
            return { type: 'hit', judgment, target: candidate, deltaMs };
        }

        // 每帧调用：把晚于 target.time + goodSec 仍未击中的音判 Miss。
        // 注意：超时判定使用真实歌曲时间，不应用输入偏移（偏移只补偿输入事件）。
        function update(songTimeSec) {
            if (finished || !Number.isFinite(songTimeSec)) return [];
            const newlyMissed = [];
            for (const n of targets) {
                if (n.status !== 'pending') continue;
                if (songTimeSec - n.time > goodSec) {
                    n.status = 'missed';
                    n.judgment = 'miss';
                    stats.miss++;
                    stats.combo = 0;
                    newlyMissed.push(n);
                    emit('miss', { target: n, stats: Object.assign({}, stats) });
                }
            }
            if (newlyMissed.length) checkFinished();
            return newlyMissed;
        }

        return {
            handleInput,
            update,
            accuracy,
            results,
            getStats: () => Object.assign({}, stats),
            isFinished: () => finished,
            targets
        };
    }

    return { createSession };
})();

if (typeof window !== 'undefined') window.RhythmJudge = RhythmJudge;
