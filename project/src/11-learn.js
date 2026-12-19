// ========== 学习模式逻辑 ==========
// 曲目数据：新增曲目时，只需在 SONGS 中追加 { id, title, notes }。
// 音符可写字符串；需要曲谱八度时写 [音名, 八度]，如 ['do', 1]、['la', -1]。
const SONGS = [
    {
        id: 'scale',
        title: '基础音阶',
        notes: ['do','re','mi','fa','sol','la','si','do']
    },
    {
        id: 'jasmine',
        title: '茉莉花（节选）',
        notes: [
            'mi','mi','sol','la','do','do','la','sol','sol','la','sol',
            'mi','mi','sol','la','do','do','la','sol','sol','la','sol'
        ]
    },
    {
        id: 'midu',
        title: '弥渡山歌·山对山段',
        // 从“山对山来崖对崖”到“祝英台”；省略装饰音，低音 6 记 -1，高音 i 记 +1。
        notes: [
            'la','mi','sol','mi','mi','re',
            'do','re','mi','mi','re','do',['la', -1],
            'do','re','mi','do','re','mi',
            'do','re','do',['la', -1],
            'la','la',['do', 1],'la','mi','re',
            'do','re','mi','mi','re','do',['la', -1],
            'do','re','mi','do','re','mi',
            'do','re','do',['la', -1]
        ]
    }
];
const NUM = { do: '1', re: '2', mi: '3', fa: '4', sol: '5', la: '6', si: '7' };
const RULE_TEXT = {
    do: 'Do-五指', re: 'Re-拇指', mi: 'Mi-食指', fa: 'Fa-中指',
    sol: 'Sol-无名指', la: 'La-小指', si: 'Si-拇指+食指'
};
const cardsEl = document.getElementById('score-cards');
const learnStatusEl = document.getElementById('learn-status');
const songSelectEl = document.getElementById('song-select');
let currentSong = SONGS[0];
let sequence = currentSong.notes;
let cardEls = [];

function stepNote(step) {
    return Array.isArray(step) ? step[0] : step;
}

function songOctave(step) {
    return Array.isArray(step) && Number.isInteger(step[1]) ? step[1] : 0;
}

// 曲谱自身八度 + 学习页空格全局偏移；只影响发声和显示，不影响手势判定。
function performanceOctave(step) {
    const globalOctave = window.PitchState && Number.isInteger(PitchState.octave)
        ? PitchState.octave : 0;
    return songOctave(step) + globalOctave;
}

function cardNumberHTML(step) {
    const note = stepNote(step);
    const octave = performanceOctave(step);
    const highCount = octave > 0 ? Math.min(octave, 2) : 0;
    const lowCount = octave < 0 ? Math.min(-octave, 2) : 0;
    const dots = (count) => '<i></i>'.repeat(count);
    return (highCount ? '<span class="oct-dots high">' + dots(highCount) + '</span>' : '') +
           '<b>' + NUM[note] + '</b>' +
           (lowCount ? '<span class="oct-dots low">' + dots(lowCount) + '</span>' : '');
}

SONGS.forEach((song) => {
    const option = document.createElement('option');
    option.value = song.id;
    option.textContent = song.title;
    songSelectEl.appendChild(option);
});
songSelectEl.value = currentSong.id;

function renderCards() {
    cardsEl.classList.toggle('compact', sequence.length > 12);
    cardsEl.innerHTML = '';
    cardEls = [];
    sequence.forEach((step) => {
        const note = stepNote(step);
        const c = document.createElement('div');
        c.className = 'score-card';
        c.innerHTML = '<span class="num">' + cardNumberHTML(step) + '</span>' +
                      '<span class="syl">' + NOTE_STYLES[note].text + '</span>';
        cardsEl.appendChild(c);
        cardEls.push(c);
    });
}

function updateCardOctaves() {
    sequence.forEach((step, i) => {
        const numEl = cardEls[i] && cardEls[i].querySelector('.num');
        if (numEl) numEl.innerHTML = cardNumberHTML(step);
    });
}

if (window.PitchState) PitchState.onChange(updateCardOctaves);

let learnState = 'idle';   // idle | demo | practice | done
let lStep = 0, lWrong = 0, lCanSubmit = false, lStartTime = 0;
const wait = (ms) => new Promise(r => setTimeout(r, ms));

function resetCards() {
    cardEls.forEach(c => c.className = 'score-card');
}

function formatDuration(ms) {
    const totalSeconds = ms / 1000;
    if (totalSeconds < 60) return totalSeconds.toFixed(1) + ' 秒';
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = Math.round(totalSeconds % 60);
    return minutes + ' 分 ' + seconds + ' 秒';
}

function startPracticeUI() {
    resetCards();
    cardEls[0].classList.add('current');
    learnState = 'practice';
    lStep = 0; lWrong = 0; lCanSubmit = true;
    lStartTime = performance.now();
    learnStatusEl.textContent = '《' + currentSong.title + '》请演奏第 1 个音符；空格可整体切换高低音，每音后握拳复位';
}

function selectSong(songId) {
    currentSong = SONGS.find((song) => song.id === songId) || SONGS[0];
    sequence = currentSong.notes;
    songSelectEl.value = currentSong.id;
    renderCards();
    startPracticeUI();
}

function enterLearn() {
    startPracticeUI();
}

async function playDemo() {
    if (learnState === 'demo') return;
    learnState = 'demo';
    resetCards();
    learnStatusEl.textContent = '示范演奏中，请观察简谱与粒子...';
    for (let i = 0; i < sequence.length; i++) {
        const step = sequence[i];
        const note = stepNote(step);
        const octave = performanceOctave(step);
        cardEls[i].classList.add('current');
        pulse = 1; pulseNote = note;
        // 视觉工作室桥接：只额外发通知，不改变发声与示范时序（约 380ms 短音）。
        if (window.VisualMusic) {
            VisualMusic.notifyAttack({ note, octave, source: 'learn', durationMs: 380 });
        }
        // 曲谱八度叠加当前空格全局偏移；只影响本次起音。
        synth.triggerAttackRelease(NOTE_STYLES[note].pitch, '4n', undefined, { octave });
        await wait(430);
        cardEls[i].classList.remove('current');
        if (learnState !== 'demo') return;  // 被模式切换打断
    }
    startPracticeUI();
}

function learnOnGesture(g) {
    if (learnState !== 'practice') return;
    if (g === null) {
        lCanSubmit = true;
        cardEls[lStep].classList.remove('error');
        return;
    }
    if (!lCanSubmit) return;
    lCanSubmit = false;

    const expectedStep = sequence[lStep];
    const expected = stepNote(expectedStep);
    const expectedOctave = performanceOctave(expectedStep);
    const card = cardEls[lStep];

    if (g === expected) {
        synth.triggerAttackRelease(NOTE_STYLES[g].pitch, '4n', undefined, { octave: expectedOctave });
        pulse = 1; pulseNote = g;
        if (window.VisualMusic) {
            VisualMusic.notifyAttack({ note: g, octave: expectedOctave, source: 'learn', durationMs: 380 });
        }
        card.classList.remove('current', 'error');
        card.classList.add('done');
        lStep++;
        if (lStep >= sequence.length) {
            finishLearn();
        } else {
            cardEls[lStep].classList.add('current');
            learnStatusEl.textContent = '正确！握拳复位后演奏第 ' + (lStep + 1) + ' 个音符';
        }
    } else {
        card.classList.add('error');
        pulse = 0.5; pulseNote = 'err';
        if (window.VisualMusic) VisualMusic.notifyError({ source: 'learn' });
        lWrong++;
        learnStatusEl.textContent = '这个音应是 ' + RULE_TEXT[expected] + '，握拳复位后再试';
    }
}

function finishLearn() {
    learnState = 'done';
    cardEls.forEach(c => c.className = 'score-card done');
    const acc = Math.round(sequence.length / (sequence.length + lWrong) * 100);
    const elapsedText = formatDuration(performance.now() - lStartTime);
    learnStatusEl.textContent = '完成！正确率 ' + acc + '%，用时 ' + elapsedText + '，可点击“重新开始”再练';
}

// 学习模块订阅手势事件（内部 learnState 守卫保证仅练习中生效）
AppBus.on('gesture:note', ({ value: note }) => learnOnGesture(note));
AppBus.on('gesture:release', () => learnOnGesture(null));

renderCards();

songSelectEl.addEventListener('change', (e) => {
    selectSong(e.target.value);
});

document.getElementById('demo-btn').addEventListener('click', () => {
    if (synth) playDemo();
});
document.getElementById('reset-btn').addEventListener('click', () => {
    if (synth) startPracticeUI();
});

