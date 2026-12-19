// ========== 节奏游戏·总控（第一阶段：子模式切换 + 时钟联调） ==========
// M1 只负责：学习页内“分步练习 / 节奏挑战”切换、节奏面板显隐、
// 开始/暂停/继续/重开按钮、预备倒数与拍点读数。
// 后续 M2（判定计分）、M3（时间轴/结算）在本文件与 28-rhythm-judge.js 中追加，
// 不改动 11-learn.js 的分步练习逻辑。
const RhythmGame = (function () {
    let active = false;
    let rafId = 0;
    let chart = null;
    let session = null;          // RhythmJudge 本局判定会话
    let flashTimer = 0;
    let noteChips = [];         // 与谱面音符一一对应的 DOM 块
    let beatTicks = [];         // 节拍刻度 DOM
    let legendEls = {};         // 音名 → 图例项
    let resultShown = false;

    // 与 06-gesture.js 当前识别规则一致的键位/手势提示（仅用于展示；判定不读这里）。
    const KEY_OF = { do: '1', re: '2', mi: '3', fa: '4', sol: '5', la: '6', si: '7' };
    const GESTURE_LABEL = {
        do: '五指张开', re: '拇指', mi: '单食指', fa: '单中指',
        sol: '无名指', la: '小指', si: '拇指+食指'
    };
    const PITCH_ORDER = ['do', 're', 'mi', 'fa', 'sol', 'la', 'si'];
    const JUDGE_LINE_RATIO = 0.26;   // 判定线在时间轴宽度中的位置（与 CSS 保持一致）

    const subBtns = document.querySelectorAll('[data-learnsub]');
    const el = {};

    function cacheEls() {
        el.countdown = document.getElementById('rhythm-countdown');
        el.status = document.getElementById('rhythm-status');
        el.title = document.getElementById('rhythm-chart-title');
        el.play = document.getElementById('rhythm-play');
        el.pause = document.getElementById('rhythm-pause');
        el.restart = document.getElementById('rhythm-restart');
        el.end = document.getElementById('rhythm-end');
        el.flash = document.getElementById('rhythm-flash');
        el.score = document.getElementById('rh-score');
        el.combo = document.getElementById('rh-combo');
        el.perfect = document.getElementById('rh-perfect');
        el.good = document.getElementById('rh-good');
        el.miss = document.getElementById('rh-miss');
        el.acc = document.getElementById('rh-acc');
        el.progressFill = document.getElementById('rh-progress-fill');
        el.highway = document.getElementById('rhythm-highway');
        el.notesLayer = document.getElementById('rh-notes');
        el.beatsLayer = document.getElementById('rh-beats');
        el.legend = document.getElementById('rhythm-legend');
        el.prompt = document.getElementById('rhythm-prompt');
        el.promptImg = document.getElementById('rh-prompt-img');
        el.promptName = document.getElementById('rh-prompt-name');
        el.promptGesture = document.getElementById('rh-prompt-gesture');
        el.promptKey = document.getElementById('rh-prompt-key');
        el.result = document.getElementById('rhythm-result');
        el.rrScore = document.getElementById('rr-score');
        el.rrPerfect = document.getElementById('rr-perfect');
        el.rrGood = document.getElementById('rr-good');
        el.rrMiss = document.getElementById('rr-miss');
        el.rrCombo = document.getElementById('rr-combo');
        el.rrAcc = document.getElementById('rr-acc');
        el.rrRetry = document.getElementById('rr-retry');
        el.rrBack = document.getElementById('rr-back');
    }

    function setSubTabUI(name) {
        subBtns.forEach((btn) => {
            btn.classList.toggle('active', btn.dataset.learnsub === name);
        });
    }

    function setStatus(text) {
        if (el.status && el.status.textContent !== text) el.status.textContent = text;
    }

    // ---------- M2：判定会话 / HUD / 命中发声 ----------
    function flash(text, kind) {
        if (!el.flash) return;
        el.flash.textContent = text;
        el.flash.className = 'show ' + kind;
        clearTimeout(flashTimer);
        flashTimer = setTimeout(() => { el.flash.className = ''; }, 420);
    }

    function updateHUD() {
        if (!session) return;
        const s = session.getStats();
        if (el.score) el.score.textContent = s.score;
        if (el.combo) el.combo.textContent = s.combo;
        if (el.perfect) el.perfect.textContent = s.perfect;
        if (el.good) el.good.textContent = s.good;
        if (el.miss) el.miss.textContent = s.miss;
        if (el.acc) el.acc.textContent = session.accuracy().toFixed(1) + '%';
    }

    // 命中音：复用主合成器与学习模式同款粒子脉冲。
    // 节奏模式把空格当作“音区选择器”：命中时 PitchState.octave 已与谱面 octave 一致，
    // 因此直接按当前选择发声，不再叠加 target.octave（否则高音段再按空格会高两个八度）。
    function playHit(target) {
        if (typeof synth === 'undefined' || !synth || typeof NOTE_STYLES === 'undefined') return;
        const octave = (window.PitchState && Number.isInteger(PitchState.octave))
            ? PitchState.octave : 0;
        const durSec = Math.min(target.duration * 0.9, 0.6);
        synth.triggerAttackRelease(
            NOTE_STYLES[target.pitch].pitch, durSec, undefined, { octave }
        );
        if (typeof pulse !== 'undefined') { pulse = 1; pulseNote = target.pitch; }
        if (window.VisualMusic && window.VisualMusic.notifyAttack) {
            window.VisualMusic.notifyAttack({
                note: target.pitch, octave, source: 'rhythm',
                durationMs: Math.round(durSec * 1000)
            });
        }
    }

    function playWrongFeedback() {
        if (typeof pulse !== 'undefined') { pulse = 0.5; pulseNote = 'err'; }
        if (window.VisualMusic && window.VisualMusic.notifyError) {
            window.VisualMusic.notifyError({ source: 'rhythm' });
        }
    }

    function resetSession() {
        clearTimeout(flashTimer);
        hideResult();
        if (el.flash) el.flash.className = '';
        if (el.progressFill) el.progressFill.style.width = '0%';
        if (!chart || !window.RhythmJudge) { session = null; return; }
        session = RhythmJudge.createSession(chart, {
            onEvent(type, ev) {
                if (!active) return;
                if (type === 'hit') {
                    playHit(ev.target);
                    flash(ev.judgment === 'perfect' ? 'PERFECT' : 'GOOD', ev.judgment);
                } else if (type === 'miss') {
                    flash('MISS', 'miss');
                } else if (type === 'wrong') {
                    playWrongFeedback();
                    flash('音高不符', 'wrong');
                } else if (type === 'wrong-octave') {
                    playWrongFeedback();
                    flash('八度不符', 'wrong');
                } else if (type === 'complete') {
                    updateHUD();
                    setStatus(
                        '演奏完成：Perfect ' + ev.perfect + ' / Good ' + ev.good +
                        ' / Miss ' + ev.miss + '，最高连击 ' + ev.maxCombo +
                        '，总分 ' + ev.score + '，准确率 ' + ev.accuracy + '%'
                    );
                }
            }
        });
        updateHUD();
    }

    // ---------- M3：时间轴 / 手势提示 / 图例 / 结算 ----------
    let timelineNotes = [];

    function octaveDots(octave, cls) {
        const count = octave > 0 ? Math.min(octave, 2) : (octave < 0 ? Math.min(-octave, 2) : 0);
        return count ? '<i class="rh-dot ' + cls + '"></i>'.repeat(count) : '';
    }

    function buildLegend() {
        if (!el.legend || el.legend.childElementCount) return;
        PITCH_ORDER.forEach((pitch) => {
            const item = document.createElement('span');
            item.className = 'rh-key';
            item.dataset.pitch = pitch;
            item.innerHTML =
                '<img src="../assets/gesture-' + pitch + '.png" alt="">' +
                '<kbd>' + KEY_OF[pitch] + '</kbd>' +
                '<b>' + NOTE_STYLES[pitch].text + '</b>' +
                '<em>' + GESTURE_LABEL[pitch] + '</em>';
            el.legend.appendChild(item);
            legendEls[pitch] = item;
        });
    }

    // 谱面不变，进入模式时构建一次音符块与节拍刻度；位置每帧更新。
    function buildTimeline() {
        if (!el.notesLayer || !el.beatsLayer) return;
        el.notesLayer.innerHTML = '';
        el.beatsLayer.innerHTML = '';
        noteChips = [];
        beatTicks = [];
        timelineNotes = chart.notes.slice().sort((a, b) => a.startBeat - b.startBeat);

        timelineNotes.forEach((n) => {
            const chip = document.createElement('div');
            chip.className = 'rh-note';
            const num = (window.JIANPU_NUMBERS || {})[n.pitch] || '';
            const color = NOTE_STYLES[n.pitch].color;
            chip.style.color = color;
            chip.style.borderColor = color + '66';
            chip.style.boxShadow = '0 0 18px ' + color + '22';
            chip.innerHTML =
                '<span class="rh-jp">' +
                    octaveDots(n.octave, 'high') + '<b>' + num + '</b>' +
                    octaveDots(n.octave, 'low') +
                '</span>' +
                '<span class="rh-nm">' + NOTE_STYLES[n.pitch].text + '</span>' +
                '<kbd>' + KEY_OF[n.pitch] + '</kbd>';
            el.notesLayer.appendChild(chip);
            noteChips.push(chip);
        });

        const sig = chart.timeSignature[0];
        for (let b = 0; b <= chart.totalBeats; b++) {
            const tick = document.createElement('i');
            if (b % sig === 0) tick.className = 'down';
            el.beatsLayer.appendChild(tick);
            beatTicks.push({ el: tick, time: b * RhythmClock.getBeatDuration() });
        }
    }

    function setPrompt(target) {
        if (!el.prompt) return;
        if (!target) {
            el.prompt.classList.remove('show', 'oct-wrong');
            PITCH_ORDER.forEach((p) => legendEls[p] && legendEls[p].classList.remove('is-next'));
            return;
        }
        const pitch = target.pitch;
        const requiredOctave = Number.isInteger(target.octave) ? target.octave : 0;
        const currentOctave = (window.PitchState && Number.isInteger(PitchState.octave))
            ? PitchState.octave : 0;
        el.prompt.classList.add('show');
        // 当前空格音区与目标不一致时，提示卡变橙色警示（每帧随 PitchState 刷新）。
        el.prompt.classList.toggle('oct-wrong', currentOctave !== requiredOctave);
        if (el.promptImg) el.promptImg.src = '../assets/gesture-' + pitch + '.png';
        if (el.promptName) el.promptName.textContent = NOTE_STYLES[pitch].text;
        if (el.promptGesture) el.promptGesture.textContent = GESTURE_LABEL[pitch];
        if (el.promptKey) {
            const num = (window.JIANPU_NUMBERS || {})[pitch] || '';
            const registerText = requiredOctave > 0 ? '高音区（空格切换）' : '中音区（空格切换）';
            el.promptKey.textContent =
                '键盘 ' + KEY_OF[pitch] + ' · 简谱 ' + num + ' · ' + registerText;
        }
        PITCH_ORDER.forEach((p) => {
            if (legendEls[p]) legendEls[p].classList.toggle('is-next', p === pitch);
        });
    }

    // 每帧按 Transport 歌曲时间计算横向位置；只移动可视窗口内的元素。
    function renderTimeline() {
        if (!session || !chart || !el.highway) return;
        const songTime = RhythmClock.songTime();
        const beatSec = RhythmClock.getBeatDuration();
        const approachSec = chart.approachBeats * beatSec;
        const goodSec = (CONFIG.rhythm.goodMs || 150) / 1000;
        const width = el.highway.clientWidth;
        if (!width) return;

        const judgeX = width * JUDGE_LINE_RATIO;
        const travel = width - judgeX + 70;
        const xFor = (time) => judgeX + ((time - songTime) / approachSec) * travel;

        beatTicks.forEach((tick) => {
            const delta = tick.time - songTime;
            const visible = delta <= approachSec && delta >= -0.1;
            tick.el.style.display = visible ? 'block' : 'none';
            if (visible) tick.el.style.transform = 'translateX(' + xFor(tick.time) + 'px)';
        });

        let nextIndex = -1;
        const targets = session.targets;
        for (let i = 0; i < targets.length; i++) {
            if (targets[i].status === 'pending') { nextIndex = i; break; }
        }

        targets.forEach((tg, i) => {
            const chip = noteChips[i];
            if (!chip) return;
            const delta = tg.time - songTime;
            let visible;

            if (tg.status === 'pending') {
                chip.classList.remove('is-hit', 'is-miss');
                chip.classList.toggle('is-next', i === nextIndex);
                visible = delta <= approachSec + 0.05 && delta >= -goodSec;
            } else {
                chip.classList.remove('is-next');
                chip.classList.add(tg.status === 'hit' ? 'is-hit' : 'is-miss');
                // 判定后短暂保留反馈态再隐藏。
                visible = songTime - tg.time < 0.3;
            }

            if (!visible) {
                chip.style.display = 'none';
                return;
            }
            chip.style.display = 'flex';
            chip.style.transform = 'translate3d(' + xFor(tg.time) + 'px,-50%,0)';
        });

        setPrompt(nextIndex >= 0 ? targets[nextIndex] : null);

        // 下一个音进入 Good 窗口时，让判定线呼吸高亮，给出“现在演奏”的额外信号。
        if (el.highway) {
            const hot = nextIndex >= 0 &&
                Math.abs(targets[nextIndex].time - songTime) <= goodSec;
            el.highway.classList.toggle('is-hot', hot);
        }

        if (el.progressFill) {
            const totalSec = chart.totalBeats * beatSec;
            const pct = Math.max(0, Math.min(1, songTime / totalSec)) * 100;
            el.progressFill.style.width = pct + '%';
        }
    }

    function showResult() {
        if (!session || !el.result || resultShown) return;
        const r = session.results();
        resultShown = true;
        if (el.rrScore) el.rrScore.textContent = r.score;
        if (el.rrPerfect) el.rrPerfect.textContent = r.perfect;
        if (el.rrGood) el.rrGood.textContent = r.good;
        if (el.rrMiss) el.rrMiss.textContent = r.miss;
        if (el.rrCombo) el.rrCombo.textContent = r.maxCombo;
        if (el.rrAcc) el.rrAcc.textContent = r.accuracy.toFixed(1) + '%';
        el.result.classList.add('show');
    }

    function hideResult() {
        resultShown = false;
        if (el.result) el.result.classList.remove('show');
    }

    // 根据时钟状态刷新按钮与倒数（每帧调用，仅写变化的 DOM 文本）。
    function render() {
        if (!active || !chart) return;
        const state = RhythmClock.getState();
        const songBeat = RhythmClock.songBeat();

        // 按钮可用性
        if (state === 'running') {
            el.play.disabled = true;
            el.play.textContent = '演奏中';
            el.pause.disabled = false;
            el.restart.disabled = false;
        } else if (state === 'paused') {
            el.play.disabled = false;
            el.play.textContent = '继续';
            el.pause.disabled = true;
            el.restart.disabled = false;
        } else if (state === 'finished') {
            el.play.disabled = false;
            el.play.textContent = '重新挑战';
            el.pause.disabled = true;
            el.restart.disabled = true;
        } else {
            el.play.disabled = false;
            el.play.textContent = '开始';
            el.pause.disabled = true;
            el.restart.disabled = true;
        }

        // “结束”仅在演奏/暂停中可用；待机与结算态不显示可点。
        if (el.end) el.end.disabled = !(state === 'running' || state === 'paused');

        // 倒数与状态文案
        if (state === 'running') {
            if (songBeat < 0) {
                const n = Math.ceil(-songBeat);
                el.countdown.textContent = String(Math.min(n, RhythmClock.getCountInBeats()));
                el.countdown.classList.add('show');
                setStatus('预备：听节拍器，握拳复位后准备演奏第 1 个音');
            } else if (songBeat < chart.totalBeats) {
                el.countdown.classList.remove('show');
                setStatus('音符到达左侧判定线时做出对应手势；每音后先握拳复位');
            } else {
                el.countdown.classList.remove('show');
            }
        } else if (state === 'paused') {
            el.countdown.classList.remove('show');
            setStatus('已暂停：点击“继续”恢复节拍');
        } else if (state === 'finished') {
            el.countdown.classList.remove('show');
            setStatus('本曲结束。判定与结算将在 M2/M3 接入后显示。');
        } else {
            el.countdown.classList.remove('show');
            setStatus('点击“开始”，先听 4 拍预备，再跟随节拍演奏');
        }
    }

    function loop() {
        if (!active) return;
        // 仅在播放中推进超时 Miss；暂停/结束时冻结判定时间。
        if (session && RhythmClock.getState() === 'running') {
            session.update(RhythmClock.songTime());
        }
        updateHUD();
        renderTimeline();
        render();
        rafId = requestAnimationFrame(loop);
    }

    function startLoop() {
        cancelAnimationFrame(rafId);
        rafId = requestAnimationFrame(loop);
    }

    // 进入节奏子模式：停用分步练习回调（11-learn 内部有 learnState 守卫），装载谱面。
    function activate() {
        if (active) return;
        active = true;
        setSubTabUI('rhythm');
        document.body.classList.add('learn-rhythm');
        if (typeof learnState !== 'undefined') learnState = 'idle';

        chart = RhythmCharts.getById('jasmine-rhythm');
        RhythmClock.load(chart);
        buildLegend();
        buildTimeline();
        resetSession();
        if (el.title) {
            el.title.textContent = chart.title + ' · ' + chart.bpm + ' BPM · ' +
                chart.timeSignature[0] + '/' + chart.timeSignature[1];
        }
        render();
        startLoop();
    }

    // 离开节奏子模式：停时钟/RAF、移除样式。resetPractice=true 时恢复分步练习界面。
    function deactivate(resetPractice) {
        if (!active) {
            // 即使未激活，也确保 body 类被清理（模式切换时可能重复调用）。
            document.body.classList.remove('learn-rhythm');
            return;
        }
        active = false;
        cancelAnimationFrame(rafId);
        clearTimeout(flashTimer);
        session = null;
        hideResult();
        setPrompt(null);
        RhythmClock.exit();
        document.body.classList.remove('learn-rhythm');
        setSubTabUI('practice');
        if (resetPractice && typeof enterLearn === 'function') enterLearn();
    }

    function bindEvents() {
        subBtns.forEach((btn) => {
            btn.addEventListener('click', () => {
                if (btn.dataset.learnsub === 'rhythm') activate();
                else deactivate(true);
            });
        });

        // 开始/重新挑战：先清空判定会话，再启动 Transport。
        function startNew() {
            resetSession();
            RhythmClock.start();
        }

        // 中途结束：按需求不弹结算，直接停表并回到本局待机状态，可再次开始。
        function endRun() {
            RhythmClock.stop();      // 回到 idle，RAF 会刷新为“点击开始”提示
            hideResult();
            resetSession();
        }

        el.play.addEventListener('click', () => {
            if (RhythmClock.getState() === 'paused') RhythmClock.resume();
            else startNew();   // idle / finished 均从头开始
        });
        el.pause.addEventListener('click', () => RhythmClock.pause());
        el.restart.addEventListener('click', startNew);
        if (el.end) el.end.addEventListener('click', endRun);

        // 复用识别层/键盘的同一事件；armed 握拳门控已保证每个手势只来一次，这里不做连发处理。
        AppBus.on('gesture:note', (payload) => {
            if (!active || !session) return;
            if (RhythmClock.getState() !== 'running') return;
            if (RhythmClock.songBeat() < 0) return;   // 预备拍期间不判定
            const songTime = RhythmClock.perfToSongTime(payload.timestamp);
            const inputOctave = (window.PitchState && Number.isInteger(PitchState.octave))
                ? PitchState.octave : 0;
            session.handleInput(payload.value, songTime, inputOctave);
        });

        // 时钟自然结束时兜底结算剩余音符，并立即刷新（RAF 也会持续刷新）。
        RhythmClock.on((type) => {
            if (!active) return;
            if (type === 'ended' && session) {
                session.update(RhythmClock.songTime());
                updateHUD();
                showResult();
            }
            if (type === 'ended' || type === 'state') render();
        });

        // 结算页按钮
        if (el.rrRetry) {
            el.rrRetry.addEventListener('click', () => startNew());
        }
        if (el.rrBack) {
            el.rrBack.addEventListener('click', () => deactivate(true));
        }
    }

    // 脚本在 body 末尾加载，DOM 已就绪。
    cacheEls();
    bindEvents();

    window.RhythmGame = {
        activate,
        deactivate,
        exit: () => deactivate(false)
    };

    return { activate, deactivate };
})();
