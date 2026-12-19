// ========== 节奏游戏·统一节拍时钟（Tone.Transport） ==========
// 职责：
//   1. 用唯一的 Tone.Transport 管理 BPM、4/4 拍、开始/暂停/继续/重开；
//   2. 用 Transport 调度节拍器（强拍高音、弱拍低音），与未来的音符判定共用同一时间基准；
//   3. 提供“歌曲拍数 / 歌曲秒数 / 手势时间戳换算”，供界面 RAF 与判定模块读取。
// 本模块不操作游戏 DOM（只通过 on() 抛状态事件），也不订阅手势。
const RhythmClock = (function () {
    let chart = null;
    let beatSec = 60 / 52;          // 一拍的秒数，load() 后按 BPM 更新
    let countInBeats = 4;          // 预备拍数（歌曲第 0 拍之前）
    let state = 'idle';            // idle | running | paused | finished
    let beatEventId = null;        // Transport 周期事件 id
    let endEventId = null;         // 结束事件 id
    let beatCounter = 0;          // 本次 start 后已经过的整拍计数（含预备拍）
    let clickSynth = null;         // 节拍器专用短音合成器（独立于主音色链）
    const listeners = new Set();

    function emit(type, payload) {
        listeners.forEach((fn) => {
            try { fn(type, payload || {}); } catch (err) { console.error('RhythmClock 事件异常：', err); }
        });
    }

    function setState(next) {
        if (state === next) return;
        state = next;
        emit('state', { state });
    }

    // 节拍器音色：极短的三角波“嗒”，直接接扬声器，不经过演奏音色预设/效果链。
    function ensureClick() {
        if (clickSynth || typeof Tone === 'undefined') return clickSynth;
        clickSynth = new Tone.Synth({
            oscillator: { type: 'triangle' },
            envelope: { attack: 0.001, decay: 0.05, sustain: 0, release: 0.02 }
        });
        clickSynth.volume.value = -22;
        clickSynth.connect(Tone.Destination);
        return clickSynth;
    }

    function clearScheduled() {
        if (typeof Tone === 'undefined') return;
        if (beatEventId !== null) {
            Tone.Transport.clear(beatEventId);
            beatEventId = null;
        }
        if (endEventId !== null) {
            Tone.Transport.clear(endEventId);
            endEventId = null;
        }
    }

    // 装载谱面：只设置速度/拍号与长度，不自动播放。
    function load(nextChart) {
        if (!nextChart) return;
        chart = nextChart;
        countInBeats = Number(nextChart.countInBeats) || 0;
        beatSec = 60 / Number(nextChart.bpm || 60);
        if (typeof Tone !== 'undefined') {
            Tone.Transport.bpm.value = Number(nextChart.bpm) || 60;
            const numerator = Array.isArray(nextChart.timeSignature)
                ? nextChart.timeSignature[0] : 4;
            Tone.Transport.timeSignature = numerator;
        }
        stop();
        emit('loaded', { chart });
    }

    // 从头开始（也用于“重新挑战”）：停止并清空旧调度 → 重新挂节拍器与结束事件 → 启动。
    function start() {
        if (!chart || typeof Tone === 'undefined') return;
        ensureClick();
        clearScheduled();
        Tone.Transport.stop();
        Tone.Transport.cancel(0);
        Tone.Transport.seconds = 0;
        beatCounter = 0;

        const numerator = Array.isArray(chart.timeSignature) ? chart.timeSignature[0] : 4;

        // 每拍一次点击；beatCounter 从 Transport 0 点开始自增，前 countInBeats 下为预备拍。
        beatEventId = Tone.Transport.scheduleRepeat((time) => {
            const transportBeat = beatCounter++;
            const accent = transportBeat % numerator === 0;
            if (clickSynth) {
                clickSynth.triggerAttackRelease(
                    accent ? 'E6' : 'C6', '32n', time, accent ? 0.85 : 0.45
                );
            }
            // 音频线程只负责发声；UI 通知交给 Tone.Draw，避免在调度回调里直接改 DOM。
            Tone.Draw.schedule(() => {
                emit('beat', {
                    transportBeat,
                    songBeat: transportBeat - countInBeats,
                    time
                });
            }, time);
        }, '4n');

        // 全曲结束点（含预备拍）：到点暂停 Transport 并抛 ended，由游戏层展示结算。
        const endTransportSec = (countInBeats + (Number(chart.totalBeats) || 0)) * beatSec;
        endEventId = Tone.Transport.schedule((time) => {
            Tone.Draw.schedule(() => {
                try { Tone.Transport.pause(); } catch (e) {}
                setState('finished');
                emit('ended', { songTime: songTime() });
            }, time);
        }, endTransportSec + 0.05);

        Tone.Transport.start();
        setState('running');
    }

    function pause() {
        if (state !== 'running' || typeof Tone === 'undefined') return;
        Tone.Transport.pause();
        setState('paused');
    }

    // 暂停后继续（Transport 从暂停位置恢复，不重置拍数）。
    function resume() {
        if (state !== 'paused' || typeof Tone === 'undefined') return;
        Tone.Transport.start();
        setState('running');
    }

    // 完全停止并回到 0 点；不清空已装载谱面。
    function stop() {
        if (typeof Tone === 'undefined') { setState('idle'); return; }
        clearScheduled();
        try {
            Tone.Transport.stop();
            Tone.Transport.seconds = 0;
        } catch (e) {}
        beatCounter = 0;
        setState('idle');
    }

    // 离开节奏模式时调用：停表、清调度；节拍器音色保留以便下次快速开始。
    function exit() {
        stop();
    }

    function getState() { return state; }
    function getChart() { return chart; }
    function getBeatDuration() { return beatSec; }
    function getCountInBeats() { return countInBeats; }

    // Transport 当前位置对应的“歌曲拍”：预备拍期间为负数，第 0 拍为正式开始。
    function songBeat() {
        if (typeof Tone === 'undefined') return -countInBeats;
        return Tone.Transport.seconds / beatSec - countInBeats;
    }

    // 歌曲时间（秒）：第 0 拍为 0，预备期间为负。
    function songTime() {
        return songBeat() * beatSec;
    }

    // 把手势事件的 performance.now() 时间戳换算成歌曲时间（秒）。
    // 事件经 AppBus 同步派发，处理时刻与时间戳几乎一致；这里仍扣除派发耗时。
    // 摄像头/确认帧带来的固定链路延迟由判定层的 inputOffsetSec 统一校准。
    function perfToSongTime(perfTs) {
        if (typeof Tone === 'undefined') return 0;
        const ageSec = Number.isFinite(perfTs)
            ? Math.max(0, (performance.now() - perfTs) / 1000) : 0;
        return songTime() - ageSec;
    }

    function on(fn) {
        listeners.add(fn);
        return () => listeners.delete(fn);
    }

    return {
        load, start, pause, resume, stop, exit, on,
        getState, getChart, getBeatDuration, getCountInBeats,
        songBeat, songTime, perfToSongTime
    };
})();

window.RhythmClock = RhythmClock;
