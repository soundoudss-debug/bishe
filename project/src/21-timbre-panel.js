// ========== 音色调参面板（实时调参 + 我的音色管理 + 导入导出） ==========
// 只在用户操作时调用 applyPreset 修改音频节点参数，不重建合成器、不在动画循环里轮询，
// 因此面板打开不会改变手势到发声的延迟。发声对外接口仍由 19-timbre 保持不变。
const timbreDock = document.getElementById('timbre-dock');
const timbreHead = document.getElementById('timbre-head');
const timbreBody = document.getElementById('timbre-body');
const timbreArrow = document.getElementById('timbre-head-arrow');

// ---------- 小工具 ----------
function h(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
}
function getPath(obj, path) {
    return path.split('.').reduce((o, k) => (o == null ? o : o[k]), obj);
}
function setPath(obj, path, val) {
    const ks = path.split('.');
    const last = ks.pop();
    ks.reduce((o, k) => o[k], obj)[last] = val;
}

// 下拉选项的中文显示
const WAVE_LABELS = { sine: '正弦 · 纯净', triangle: '三角 · 柔和', sawtooth: '锯齿 · 明亮', square: '方波 · 复古' };
const FILTER_LABELS = { lowpass: '低通 · 留住低沉', highpass: '高通 · 留住尖锐', bandpass: '带通 · 只留中段' };

// ---------- 滑块定义（范围全部沿用已确认的 PRESET_LIMITS） ----------
const SLIDER_DEFS = [
    { group: '包络 ADSR：一个音从出现到消失的音量变化', key: 'env.attack', label: '起音 attack', min: 0, max: 0.15, step: 0.001,
      hint: '从无声到最响要多久，越大声音进来越柔和', fmt: v => Math.round(v * 1000) + ' ms' },
    { key: 'env.decay', label: '衰减 decay', min: 0.01, max: 2, step: 0.01,
      hint: '冲到最响后，回落到保持音量的时间', fmt: v => (v * 1000).toFixed(0) + ' ms' },
    { key: 'env.sustain', label: '保持 sustain', min: 0.1, max: 1, step: 0.01,
      hint: '手一直按住时维持的音量比例', fmt: v => v.toFixed(2) },
    { key: 'env.release', label: '释放 release', min: 0.01, max: 0.5, step: 0.01,
      hint: '松手后声音多久完全消失，越大尾音越长', fmt: v => (v * 1000).toFixed(0) + ' ms' },

    { group: '滤波器：声音的"滤镜"', key: 'filt.cutoff', label: '截止频率', min: 200, max: 12000, step: 50,
      hint: '滤波分界点，低通时调小声音会变闷', fmt: v => v.toFixed(0) + ' Hz' },
    { key: 'filt.q', label: '共振 Q', min: 0.1, max: 12, step: 0.1,
      hint: '分界点附近的强调程度，越大越尖锐、带鼻音', fmt: v => v.toFixed(1) },

    { group: '混响：模拟空间回声', key: 'fx.reverbSize', label: '空间大小', min: 0, max: 1, step: 0.01,
      hint: '模拟房间的大小，越大空间感越开阔', fmt: v => v.toFixed(2) },
    { key: 'fx.reverbWet', label: '混合量 wet', min: 0, max: 1, step: 0.01,
      hint: '回声效果占比，越大回声越明显', fmt: v => v.toFixed(2) },

    { group: '总音量', key: 'volume', label: '音色音量', min: -40, max: -6, step: 1,
      hint: '这个音色的整体音量，限幅器会兜底防爆音', fmt: v => v.toFixed(0) + ' dB' }
];

// ---------- 面板状态 ----------
let userPresets = [];
let editingPreset = clonePreset(DEFAULT_PRESET);
let selectedId = DEFAULT_PRESET.id;
const controls = {};   // 路径 -> { range, value }

// ---------- 反馈提示 ----------
const tipEl = h('div', 'timbre-tip');
function flashTip(text, isError) {
    tipEl.textContent = text;
    tipEl.classList.toggle('error', !!isError);
}

// ---------- 预设下拉 + 名称框 ----------
const presetSelect = h('select', 'timbre-select');
presetSelect.addEventListener('change', () => selectPreset(presetSelect.value));

const nameInput = h('input', 'timbre-name');
nameInput.type = 'text';
nameInput.maxLength = PRESET_LIMITS.nameMax;
nameInput.placeholder = '音色名称（最多 30 字）';

function buildSelect() {
    presetSelect.innerHTML = '';
    const addGroup = (label, list) => {
        const og = document.createElement('optgroup');
        og.label = label;
        list.forEach(p => {
            const op = document.createElement('option');
            op.value = p.id;
            op.textContent = p.name;
            og.appendChild(op);
        });
        presetSelect.appendChild(og);
    };
    addGroup('内置预设', BUILT_IN_PRESETS);
    addGroup('我的音色', userPresets);
    presetSelect.value = selectedId;
}

function findPresetById(id) {
    const all = BUILT_IN_PRESETS.concat(userPresets);
    return all.filter(p => p.id === id)[0] || null;
}

function selectPreset(id) {
    const p = findPresetById(id);
    if (!p) return;
    selectedId = p.id;
    editingPreset = clonePreset(p);
    applyPreset(editingPreset);
    syncControls();
    setManageAvailability();
}

// ---------- 通用下拉（波形 / 滤波类型） ----------
function buildEnumRow(labelText, path, labels) {
    const row = h('div', 't-row enum-row');
    row.appendChild(h('label', 't-label', labelText));
    const sel = h('select', 't-enum');
    Object.keys(labels).forEach(val => {
        const op = document.createElement('option');
        op.value = val;
        op.textContent = labels[val];
        sel.appendChild(op);
    });
    sel.addEventListener('change', () => {
        setPath(editingPreset, path, sel.value);
        applyPreset(editingPreset);
    });
    controls[path] = { enum: sel };
    row.appendChild(sel);
    return row;
}

// ---------- 滑块行 ----------
function buildSliderRow(def) {
    const row = h('div', 't-row');
    const top = h('div', 't-top');
    top.appendChild(h('label', 't-label', def.label));
    const valEl = h('span', 't-value');
    top.appendChild(valEl);
    const range = document.createElement('input');
    range.type = 'range';
    range.className = 't-range';
    range.min = def.min;
    range.max = def.max;
    range.step = def.step;
    range.addEventListener('input', () => {
        setPath(editingPreset, def.key, parseFloat(range.value));
        valEl.textContent = def.fmt(getPath(editingPreset, def.key));
        applyPreset(editingPreset);   // 只改节点参数，不重建，实时听到
    });
    const hintEl = h('div', 't-hint', def.hint);
    row.appendChild(top);
    row.appendChild(range);
    row.appendChild(hintEl);
    controls[def.key] = { range: range, value: valEl, fmt: def.fmt };
    return row;
}

// ---------- 组装整个 body ----------
function buildPanel() {
    timbreBody.innerHTML = '';

    timbreBody.appendChild(h('div', 't-section-label', '选择预设'));
    timbreBody.appendChild(presetSelect);
    timbreBody.appendChild(nameInput);

    // 波形
    timbreBody.appendChild(h('div', 't-section-label', '波形：声音的底子'));
    timbreBody.appendChild(buildEnumRow('波形类型', 'osc.wave', WAVE_LABELS));

    // 滑块（按定义，遇到 group 先插分组标题；滤波类型插在滤波组前）
    SLIDER_DEFS.forEach(def => {
        if (def.group) {
            if (def.key === 'filt.cutoff') {
                timbreBody.appendChild(h('div', 't-section-label', def.group));
                timbreBody.appendChild(buildEnumRow('滤波类型', 'filt.type', FILTER_LABELS));
            } else {
                timbreBody.appendChild(h('div', 't-section-label', def.group));
            }
        }
        timbreBody.appendChild(buildSliderRow(def));
    });

    // 操作按钮
    const btnRow1 = h('div', 't-btn-row');
    const auditionBtn = h('button', 'pbtn primary', '试听 do-mi-sol');
    const resetBtn = h('button', 'pbtn', '恢复默认');
    btnRow1.appendChild(auditionBtn);
    btnRow1.appendChild(resetBtn);

    const btnRow2 = h('div', 't-btn-row');
    const saveAsBtn = h('button', 'pbtn', '另存为我的音色');
    const overwriteBtn = h('button', 'pbtn', '覆盖保存');
    const delBtn = h('button', 'pbtn danger', '删除');
    btnRow2.appendChild(saveAsBtn);
    btnRow2.appendChild(overwriteBtn);
    btnRow2.appendChild(delBtn);

    const btnRow3 = h('div', 't-btn-row');
    const exportBtn = h('button', 'pbtn', '导出预设');
    const importBtn = h('button', 'pbtn', '导入预设');
    const shareBtn = h('button', 'pbtn', '分享到社区');
    btnRow3.appendChild(exportBtn);
    btnRow3.appendChild(importBtn);
    btnRow3.appendChild(shareBtn);
    const importFile = document.createElement('input');
    importFile.type = 'file';
    importFile.accept = 'application/json,.json';
    importFile.hidden = true;

    timbreBody.appendChild(btnRow1);
    timbreBody.appendChild(btnRow2);
    timbreBody.appendChild(btnRow3);
    timbreBody.appendChild(importFile);
    timbreBody.appendChild(tipEl);

    // ----- 事件 -----
    auditionBtn.addEventListener('click', audition);
    resetBtn.addEventListener('click', resetDefault);
    saveAsBtn.addEventListener('click', saveAsNew);
    overwriteBtn.addEventListener('click', overwriteSave);
    delBtn.addEventListener('click', deleteCurrent);
    exportBtn.addEventListener('click', exportCurrent);
    importBtn.addEventListener('click', () => importFile.click());
    shareBtn.addEventListener('click', () => flashTip('「分享到社区」按钮已预留，后端尚未接入，当前为纯前端版本'));

    importFile.addEventListener('change', e => {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => importPresetText(reader.result);
        reader.readAsText(file);
        e.target.value = '';
    });
}

// 把当前控件值同步到界面（切换预设 / 初始化时）
function syncControls() {
    presetSelect.value = selectedId;
    nameInput.value = editingPreset.name;
    Object.keys(controls).forEach(path => {
        const c = controls[path];
        const v = getPath(editingPreset, path);
        if (c.range) {
            c.range.value = v;
            c.value.textContent = c.fmt(v);
        } else if (c.enum) {
            c.enum.value = v;
        }
    });
}

function isCurrentBuiltIn() {
    return editingPreset.builtIn === true;
}

// ---------- 试听：当前音色自动弹 do-mi-sol，不依赖手势 ----------
function audition() {
    if (!synth) { flashTip('音频尚未启动，请先点「启动摄像头」', true); return; }
    const t0 = Tone.now() + 0.05;
    ['do', 'mi', 'sol'].forEach((n, i) => {
        synth.triggerAttackRelease(NOTE_STYLES[n].pitch, 0.32, t0 + i * 0.38);
    });
    flashTip('试听中…用的是当前音色');
}

// ---------- 恢复默认 ----------
function resetDefault() {
    selectedId = DEFAULT_PRESET.id;
    editingPreset = clonePreset(DEFAULT_PRESET);
    applyPreset(editingPreset);
    syncControls();
    setManageAvailability();
    flashTip('已恢复到默认三角波');
}

// ---------- 另存为我的音色 ----------
function saveAsNew() {
    const name = nameInput.value.trim();
    if (!name) { flashTip('请先在名称框填写音色名称', true); return; }
    PresetStore.count().then(count => {
        if (count >= MAX_USER_PRESETS) {
            flashTip('我的音色已达上限 ' + MAX_USER_PRESETS + ' 个，请先删除一些', true);
            return;
        }
        const p = sanitizePreset(editingPreset);
        p.builtIn = false;
        p.id = genPresetId();
        p.name = name.slice(0, PRESET_LIMITS.nameMax);
        return PresetStore.put(p).then(() => loadUserPresets(p.id))
            .then(() => flashTip('已另存为我的音色「' + p.name + '」'));
    }).catch(err => flashTip('保存失败：' + err.message, true));
}

// ---------- 覆盖保存（含改名）：仅我的音色 ----------
function overwriteSave() {
    if (isCurrentBuiltIn()) { flashTip('内置预设不能覆盖，请改用「另存为我的音色」', true); return; }
    const name = nameInput.value.trim();
    const p = sanitizePreset(editingPreset);
    p.builtIn = false;
    p.id = selectedId;
    if (name) p.name = name.slice(0, PRESET_LIMITS.nameMax);
    PresetStore.put(p).then(() => loadUserPresets(p.id))
        .then(() => flashTip('已保存对「' + p.name + '」的修改'))
        .catch(err => flashTip('保存失败：' + err.message, true));
}

// ---------- 删除：仅我的音色 ----------
function deleteCurrent() {
    if (isCurrentBuiltIn()) { flashTip('内置预设不能删除', true); return; }
    const removedId = selectedId;
    PresetStore.remove(removedId).then(() => {
        flashTip('已删除该音色');
        selectedId = DEFAULT_PRESET.id;
        editingPreset = clonePreset(DEFAULT_PRESET);
        applyPreset(editingPreset);
        return loadUserPresets(DEFAULT_PRESET.id);
    }).catch(err => flashTip('删除失败：' + err.message, true));
}

// ---------- 导出当前预设 ----------
function exportCurrent() {
    const blob = new Blob([JSON.stringify(editingPreset, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = editingPreset.name + '.timbre.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    flashTip('已导出「' + editingPreset.name + '.timbre.json」');
}

// ---------- 导入预设（沿用 19 的安全规则） ----------
function importPresetText(text) {
    let data;
    try {
        data = JSON.parse(text);
    } catch (e) {
        flashTip('导入失败：文件不是合法的 JSON', true);
        return;
    }
    let p;
    try {
        p = importPresetFromFile(data);   // 强制 builtIn=false、重新生成 id、越界限制、未知忽略
    } catch (e) {
        flashTip('导入失败：' + e.message, true);
        return;
    }
    PresetStore.count().then(count => {
        if (count >= MAX_USER_PRESETS) {
            flashTip('我的音色已达上限 ' + MAX_USER_PRESETS + ' 个，请先删除一些', true);
            return;
        }
        return PresetStore.put(p).then(() => loadUserPresets(p.id))
            .then(() => flashTip('已导入音色「' + p.name + '」'));
    }).catch(err => flashTip('导入失败：' + err.message, true));
}

// ---------- 加载我的音色并刷新下拉 ----------
function loadUserPresets(selectAfter) {
    return PresetStore.getAll().then(list => {
        userPresets = list;
        if (selectAfter) selectedId = selectAfter;
        buildSelect();
        syncControls();
        setManageAvailability();
    }).catch(err => flashTip('读取我的音色失败：' + err.message, true));
}

// 根据当前是否内置，切换覆盖/删除按钮可用性
function setManageAvailability() {
    const builtIn = isCurrentBuiltIn();
    const btns = timbreBody.querySelectorAll('.pbtn');
    // 通过文本定位覆盖/删除按钮，避免再存额外引用
    btns.forEach(b => {
        if (b.textContent === '覆盖保存' || b.textContent === '删除') {
            b.disabled = builtIn;
            b.classList.toggle('is-disabled', builtIn);
        }
    });
}

// ---------- 头部展开 / 收起 ----------
timbreHead.addEventListener('click', () => {
    const open = timbreBody.classList.toggle('open');
    timbreArrow.textContent = open ? '▾' : '▸';
});

// ---------- 初始化 ----------
buildPanel();
buildSelect();
syncControls();
setManageAvailability();
loadUserPresets();
