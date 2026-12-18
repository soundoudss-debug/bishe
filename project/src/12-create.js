// ========== 创作模式：事件录制 / 精确回放 / 作品管理 ==========
// 以"音符事件"为单一真值：录制只存事件 JSON，回放由合成器与视觉模块按事件重放。
// 旧的音频 Blob / MediaRecorder 录制已移除，本模块不再依赖任何音频录制 API。
const recBtn     = document.getElementById('rec-btn');
const pauseBtn   = document.getElementById('pause-btn');
const stopBtn    = document.getElementById('stop-btn');
const playBtn    = document.getElementById('play-btn');
const recDot     = document.getElementById('rec-dot');
const recStateTx = document.getElementById('rec-state-text');
const recTimeEl  = document.getElementById('rec-time');
const segInfoEl  = document.getElementById('rec-seg-info');
const titleInput = document.getElementById('title-input');
const worksListEl= document.getElementById('works-list');
const importBtn  = document.getElementById('import-btn');
const importFile = document.getElementById('import-file');
const publishBtn = document.getElementById('publish-btn');

// ---------- 通用状态 ----------
let recState = 'idle';      // idle | recording | paused
let playState = 'idle';     // idle | playing（08/07/16 等模块依赖此值）
let recBaseMs = 0;          // 已确认的有效录制时长（暂停时刻累加）
let recSegStart = 0;        // 本次连续录制段起点
let recTick = null;

// ---------- 新事件录制 ----------
let capNotes = [];          // 本次录制的音符：{ note, octave, startMs, endMs }
let capOpen = null;         // 当前正在响的音符：{ note, octave, startMs }
let rereadTargetId = null;  // 重录目标作品 ID（null 表示新建）

// ---------- 精确回放 ----------
let playTimer = null;
let currentWorkId = null;

function fmtTime(ms) {
    const t = Math.max(0, ms / 1000);
    const m = Math.floor(t / 60);
    const s = Math.floor(t % 60);
    const d = Math.floor((t * 10) % 10);
    return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0') + '.' + d;
}

function segInfo(text, isError) {
    segInfoEl.textContent = text;
    segInfoEl.classList.toggle('error', !!isError);
}

// 当前有效录制时间（自动扣除暂停区间，作为计时与事件时间戳的单一真值）
function recNow() {
    return recState === 'recording'
        ? recBaseMs + (performance.now() - recSegStart)
        : recBaseMs;
}

// ========== 新事件录制：起音 / 释音 ==========
function capAttack(note, octave) {
    if (recState !== 'recording') return;
    // 若上一个音符未闭合，先在当前点闭合，避免数据缺口
    if (capOpen) capRelease();
    capOpen = {
        note: note,
        octave: normalizeOctave(octave),
        startMs: recNow()
    };
}

function capRelease() {
    if (recState !== 'recording' || !capOpen) return;
    const endMs = recNow();
    if (endMs > capOpen.startMs) {
        capNotes.push({
            note: capOpen.note,
            octave: normalizeOctave(capOpen.octave),
            startMs: capOpen.startMs,
            endMs: endMs
        });
    }
    capOpen = null;
}

// ========== 开始 / 暂停 / 停止录制 ==========
function startRecording() {
    if (recState !== 'idle' || playState !== 'idle') return;

    capNotes = [];
    capOpen = null;
    recBaseMs = 0;
    recSegStart = performance.now();
    recTimeEl.textContent = '00:00.0';

    // 录制开始瞬间若音符正在响，补记一个从 0 开始的音符
    if (activeNote) {
        capOpen = {
            note: activeNote,
            octave: window.PitchState ? PitchState.octave : 0,
            startMs: 0
        };
    }

    recState = 'recording';
    recTick = setInterval(() => { recTimeEl.textContent = fmtTime(recNow()); }, 100);
    segInfo('录制中…用七个手势演奏，每音后握拳复位，可随时暂停');
    updateRecUI();
}

function togglePause() {
    if (recState === 'recording') {
        // 暂停点闭合当前音符，恢复后作为新音符重新开始
        if (capOpen) {
            const endMs = recNow();
            if (endMs > capOpen.startMs) {
                capNotes.push({
                    note: capOpen.note,
                    octave: normalizeOctave(capOpen.octave),
                    startMs: capOpen.startMs,
                    endMs: endMs
                });
            }
            capOpen = null;
        }
        recBaseMs += performance.now() - recSegStart;
        recState = 'paused';
        clearInterval(recTick);
        segInfo('已暂停 — 点击「继续」恢复录制');
    } else if (recState === 'paused') {
        recSegStart = performance.now();
        recState = 'recording';
        recTick = setInterval(() => { recTimeEl.textContent = fmtTime(recNow()); }, 100);
        segInfo('录制继续…');
    }
    updateRecUI();
}

function stopRecording() {
    if (recState === 'idle') return;
    if (recState === 'recording') recBaseMs += performance.now() - recSegStart;

    // 闭合未结束的音符
    if (capOpen) {
        if (recBaseMs > capOpen.startMs) {
            capNotes.push({
                note: capOpen.note,
                octave: normalizeOctave(capOpen.octave),
                startMs: capOpen.startMs,
                endMs: recBaseMs
            });
        }
        capOpen = null;
    }

    clearInterval(recTick);
    recTick = null;
    recState = 'idle';
    recTimeEl.textContent = '00:00.0';

    persistRecording(recBaseMs);
    updateRecUI();
}

// 把本次录制的事件保存为作品（新建或重录替换）
function persistRecording(durationMs) {
    if (!capNotes.length) {
        segInfo('没有录制到有效音符，作品未保存', true);
        return;
    }
    const now = Date.now();
    let work;
    if (rereadTargetId) {
        WorksStore.get(rereadTargetId).then(prev => {
            const base = prev || createEmptyWork();
            const updated = Object.assign({}, base, {
                formatVersion: WORK_FORMAT.VERSION,
                notes: capNotes.slice(),
                durationMs: durationMs,
                updatedAt: now
            });
            return WorksStore.put(updated);
        }).then(() => {
            segInfo('已重录并替换原作品');
            rereadTargetId = null;
            loadWorks();
        }).catch(err => segInfo('保存失败：' + err.message, true));
        return;
    }
    work = createEmptyWork(titleInput.value.trim());
    work.notes = capNotes.slice();
    work.durationMs = durationMs;
    WorksStore.put(work).then(() => {
        segInfo('已保存作品「' + work.title + '」，时长 ' + fmtTime(durationMs));
        titleInput.value = '';
        loadWorks();
    }).catch(err => segInfo('保存失败：' + err.message, true));
}

// ========== 精确回放（Web Audio 时钟 + lookahead 调度，不播放音频 Blob）==========
function playWork(work) {
    if (playState === 'playing' || recState !== 'idle') return;
    if (!work || !work.notes.length) { segInfo('该作品没有音符，无法播放', true); return; }

    const ctx = Tone.getContext().rawContext;
    const startCtx = ctx.currentTime + 0.08;     // 起音预留，保证第一个音整齐
    const scheduleAhead = 0.12;                  // 提前 120ms 排入 Web Audio，发声时刻由音频硬件决定

    // 展开为带绝对音频时间的 attack/release 事件
    const events = [];
    work.notes.forEach(n => {
        const octave = normalizeOctave(n.octave);
        // dur 仅用于视觉桥接的持续时间；声音调度只读取 when/type/note/octave，不受影响。
        events.push({
            when: startCtx + n.startMs / 1000, type: 'attack',
            note: n.note, octave, dur: n.endMs - n.startMs
        });
        events.push({ when: startCtx + n.endMs / 1000, type: 'release', note: n.note, octave });
    });
    events.sort((a, b) => a.when - b.when);

    let sndIdx = 0;   // 声音消费索引（提前调度，消费更快）
    let visIdx = 0;   // 画面消费索引（到点才切换）
    currentWorkId = work.id;
    playState = 'playing';
    beginPlaybackPreset(work.timbre);   // 临时套用作品嵌入的预设，结束后恢复
    setVisualNote(null);
    updateRecUI();
    segInfo('回放中…事件驱动声音与画面，与现场演奏一致');

    playTimer = setInterval(() => {
        const now = ctx.currentTime;
        // 声音：在提前窗口内排入 Web Audio，实际发声时刻由硬件在 when 决定
        const horizon = now + scheduleAhead;
        while (sndIdx < events.length && events[sndIdx].when <= horizon) {
            const ev = events[sndIdx++];
            if (ev.type === 'attack') {
                // 回放音高完全来自录制事件，显式传入 octave，不读当前空格状态。
                synth.triggerAttack(NOTE_STYLES[ev.note].pitch, ev.when, { octave: ev.octave });
            } else synth.triggerRelease(ev.when);
        }
        // 画面：到点才切换，与声音的实际发声时刻对齐
        while (visIdx < events.length && events[visIdx].when <= now) {
            const ev = events[visIdx++];
            setVisualNote(ev.type === 'attack' ? ev.note : null, ev.octave);
            // Visual Studio 桥接：回放 attack/release 与精确时长、八度同步给新主题。
            if (window.VisualMusic) {
                if (ev.type === 'attack') {
                    VisualMusic.notifyAttack({
                        note: ev.note, octave: ev.octave,
                        source: 'playback', durationMs: ev.dur
                    });
                } else {
                    VisualMusic.notifyRelease({ source: 'playback' });
                }
            }
        }
        const elapsed = Math.max(0, (now - startCtx) * 1000);
        recTimeEl.textContent = fmtTime(Math.min(elapsed, work.durationMs));
        if (now >= startCtx + work.durationMs / 1000 + 0.05) {
            finishPlayback('回放结束 — 可再次播放或录制新作品');
        }
    }, 25);
}

function finishPlayback(msg) {
    if (playTimer) { clearInterval(playTimer); playTimer = null; }
    endPlaybackPreset();
    setVisualNote(null);
    playState = 'idle';
    currentWorkId = null;
    recTimeEl.textContent = '00:00.0';
    if (msg) segInfo(msg);
    updateRecUI();
    loadWorks();
}

function stopPlayback() {
    if (playState !== 'playing') return;
    if (playTimer) { clearInterval(playTimer); playTimer = null; }
    endPlaybackPreset();
    if (synth) { try { synth.triggerRelease(); } catch (e) {} }
    setVisualNote(null);
    playState = 'idle';
    currentWorkId = null;
    recTimeEl.textContent = '00:00.0';
    updateRecUI();
    loadWorks();
}

// ========== 作品列表与管理 ==========
function mkBtn(label, cls, onClick) {
    const b = document.createElement('button');
    b.className = 'work-btn ' + cls;
    b.textContent = label;
    b.addEventListener('click', onClick);
    return b;
}

function trimSilence(work) {
    if (!work.notes.length) return;
    const first = Math.min(...work.notes.map(n => n.startMs));
    const lastEnd = Math.max(...work.notes.map(n => n.endMs));
    const notes = work.notes.map(n => ({
        note: n.note,
        octave: normalizeOctave(n.octave),
        startMs: n.startMs - first,
        endMs: n.endMs - first
    }));
    const updated = Object.assign({}, work, {
        notes: notes, durationMs: lastEnd - first, updatedAt: Date.now()
    });
    WorksStore.put(updated).then(() => {
        segInfo('已裁掉开头与结尾空白');
        loadWorks();
    }).catch(err => segInfo('裁剪失败：' + err.message, true));
}

function exportWork(work) {
    const blob = new Blob([JSON.stringify(work, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = work.title + '.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    segInfo('已导出「' + work.title + '.json」');
}

function deleteWork(work) {
    if (currentWorkId === work.id && playState === 'playing') stopPlayback();
    WorksStore.remove(work.id).then(() => {
        segInfo('已删除作品「' + work.title + '」');
        loadWorks();
    }).catch(err => segInfo('删除失败：' + err.message, true));
}

function startReread(work) {
    if (playState === 'playing') stopPlayback();
    rereadTargetId = work.id;
    titleInput.value = '';
    segInfo('准备重录「' + work.title + '」，点击「录制」开始，停止后自动替换');
}

function loadWorks() {
    WorksStore.getAll().then(list => {
        worksListEl.innerHTML = '';
        if (!list.length) {
            const empty = document.createElement('div');
            empty.className = 'work-empty';
            empty.textContent = '还没有作品，点击「录制」开始创作';
            worksListEl.appendChild(empty);
            return;
        }
        list.forEach(w => {
            const item = document.createElement('div');
            item.className = 'work-item' + (currentWorkId === w.id ? ' active' : '');

            const meta = document.createElement('div');
            meta.className = 'work-meta';
            const t = document.createElement('div');
            t.className = 'work-title';
            t.textContent = w.title;
            const s = document.createElement('div');
            s.className = 'work-sub';
            s.textContent = fmtTime(w.durationMs) + ' · ' + new Date(w.updatedAt).toLocaleString();
            meta.appendChild(t);
            meta.appendChild(s);

            const ops = document.createElement('div');
            ops.className = 'work-ops';
            const isPlayingThis = currentWorkId === w.id && playState === 'playing';
            ops.appendChild(mkBtn(isPlayingThis ? '停止' : '播放', 'play', () => {
                if (isPlayingThis) stopPlayback(); else playWork(w);
            }));
            ops.appendChild(mkBtn('重录', 'reread', () => startReread(w)));
            ops.appendChild(mkBtn('裁剪', 'trim', () => trimSilence(w)));
            ops.appendChild(mkBtn('导出', 'export', () => exportWork(w)));
            ops.appendChild(mkBtn('删除', 'delete', () => deleteWork(w)));

            item.appendChild(meta);
            item.appendChild(ops);
            worksListEl.appendChild(item);
        });
    }).catch(err => segInfo('读取作品列表失败：' + err.message, true));
}

// ========== 导入 / 发布占位 ==========
importBtn.addEventListener('click', () => importFile.click());
importFile.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
        try {
            const data = JSON.parse(reader.result);
            const work = normalizeWork(data);
            if (!work.notes.length) {
                segInfo('文件中没有有效音符', true);
                return;
            }
            WorksStore.put(work).then(() => {
                segInfo('已导入作品「' + work.title + '」');
                loadWorks();
            });
        } catch (err) {
            segInfo('导入失败：' + err.message, true);
        }
    };
    reader.readAsText(file);
    e.target.value = '';
});

publishBtn.addEventListener('click', () => {
    // 进入社区发布视图（未登录会在该视图内提示先登录）
    if (window.Community) Community.openPublish();
    else segInfo('社区模块未加载', true);
});

// ========== 按钮、状态灯、文案的统一刷新 ==========
function updateRecUI() {
    recBtn.disabled   = recState !== 'idle' || playState !== 'idle';
    pauseBtn.disabled = !(recState === 'recording' || recState === 'paused');
    pauseBtn.textContent = recState === 'paused' ? '继续' : '暂停';
    stopBtn.disabled  = recState === 'idle';
    playBtn.disabled  = playState === 'playing' || recState !== 'idle';
    playBtn.textContent = playState === 'playing' ? '播放中' : '快速播放';

    recBtn.classList.toggle('live', recState === 'recording');
    recDot.className = recState !== 'idle' ? recState : (playState === 'playing' ? 'playing' : '');
    if (recState === 'recording') recStateTx.textContent = '录制中';
    else if (recState === 'paused') recStateTx.textContent = '已暂停';
    else if (playState === 'playing') recStateTx.textContent = '回放中';
    else recStateTx.textContent = '待机';
}

// 录制时间轴订阅手势事件（仅在录制中写入）
AppBus.on('gesture:note', ({ value: note }) =>
    capAttack(note, window.PitchState ? PitchState.octave : 0));
AppBus.on('gesture:release', () => capRelease());

recBtn.addEventListener('click', startRecording);
pauseBtn.addEventListener('click', togglePause);
stopBtn.addEventListener('click', stopRecording);
playBtn.addEventListener('click', () => {
    // 顶部「快速播放」：播放最近更新的作品
    WorksStore.getAll().then(list => { if (list.length) playWork(list[0]); else segInfo('还没有可播放的作品', true); });
});

updateRecUI();
loadWorks();
