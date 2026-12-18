// 音符外观与音高配置（Do-Re-Mi-Fa-Sol-La-Si 七音）
const NOTE_STYLES = {
    do:  { text: 'Do', pitch: 'C4', color: '#ffe9b0',
           glow: '0 0 40px rgba(255,200,120,.85), 0 0 120px rgba(255,170,70,.5)' },
    re:  { text: 'Re', pitch: 'D4', color: '#9fcdff',
           glow: '0 0 40px rgba(30,144,255,.85), 0 0 120px rgba(70,150,255,.5)' },
    mi:  { text: 'Mi', pitch: 'E4', color: '#ffc99a',
           glow: '0 0 40px rgba(255,170,110,.85), 0 0 120px rgba(255,140,80,.5)' },
    fa:  { text: 'Fa', pitch: 'F4', color: '#a8ecc0',
           glow: '0 0 40px rgba(90,220,140,.85), 0 0 120px rgba(60,190,120,.5)' },
    sol: { text: 'Sol', pitch: 'G4', color: '#d6b6ff',
           glow: '0 0 40px rgba(180,130,255,.85), 0 0 120px rgba(150,100,240,.5)' },
    la:  { text: 'La', pitch: 'A4', color: '#ffe27a',
           glow: '0 0 40px rgba(255,210,90,.85), 0 0 120px rgba(240,180,60,.5)' },
    si:  { text: 'Si', pitch: 'B4', color: '#ffadc8',
           glow: '0 0 40px rgba(255,130,170,.85), 0 0 120px rgba(240,100,150,.5)' }
};

// 简谱数字：Do-Si 对应 1-7；高音由 octave=1 时在数字上方画圆点。
const JIANPU_NUMBERS = { do: '1', re: '2', mi: '3', fa: '4', sol: '5', la: '6', si: '7' };

function normalizeOctave(octave) {
    return Number(octave) === 1 ? 1 : 0;
}

// 返回不依赖字体组合字符的简谱 HTML；mini 用于教程小字。
function jianpuHTML(note, octave = 0, mini = false) {
    const num = JIANPU_NUMBERS[note] || '';
    const high = normalizeOctave(octave) === 1 ? ' is-high' : '';
    const size = mini ? ' jp-mini' : '';
    return '<span class="jp' + size + high + '">' +
        '<i class="jp-dot" aria-hidden="true"></i><b>' + num + '</b></span>';
}

// 全局实时演奏音高：只保存 0 / +1，不写入预设；回放事件使用各自 octave，不读这里。
const PitchState = {
    octave: 0,
    listeners: new Set(),
    isHigh() { return this.octave === 1; },
    toggle() {
        this.octave = this.octave === 1 ? 0 : 1;
        this.listeners.forEach(fn => { try { fn(this.octave); } catch (e) {} });
        return this.octave;
    },
    onChange(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
};
window.PitchState = PitchState;

function renderPitchHint() {
    const el = document.getElementById('pitch-state');
    if (!el) return;
    el.classList.toggle('is-high', PitchState.isHigh());
    el.innerHTML = '<b>' + (PitchState.isHigh() ? '高音' : '默认音') + '</b>' +
        '<span>空格键切换音高</span>';
}
PitchState.onChange(renderPitchHint);

function applyNoteStyle(note, octave = PitchState.octave) {
    if (!note) {
        noteEl.innerHTML = '';
        return;
    }
    const s = NOTE_STYLES[note];
    noteEl.innerHTML = jianpuHTML(note, normalizeOctave(octave));
    noteEl.style.color = s.color;
    noteEl.style.textShadow = s.glow;
}

// 切换视觉状态（粒子球级别 + 音符大字），不发声；实时演奏与回放共用。
// 回放必须显式传入事件 octave；实时演奏缺省跟随当前空格状态。
function setVisualNote(note, octave) {
    activeNote = note;
    applyNoteStyle(note, octave === undefined ? PitchState.octave : octave);
}

renderPitchHint();

// 视觉模块只订阅手势事件，不读取手部关键点
AppBus.on('gesture:note', ({ value: note }) => {
    if (mode === 'learn') return;                       // Learn 视觉由脉冲(pulse)驱动
    if (mode === 'create' && playState === 'playing') return; // 回放中视觉由时间轴驱动
    setVisualNote(note);
});
AppBus.on('gesture:release', () => {
    if (mode === 'learn') return;
    if (mode === 'create' && playState === 'playing') return;
    setVisualNote(null);
});

