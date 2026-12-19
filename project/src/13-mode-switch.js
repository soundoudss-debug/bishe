// ========== 模式切换 ==========
const tabEls = document.querySelectorAll('.tab');
tabEls.forEach(t => t.addEventListener('click', () => switchMode(t.dataset.mode)));

// 实际的模式切换逻辑（在黑框淡出后执行，逻辑与原来一致，只改变了调用时机）
function applyMode(m, prev) {
    // 释放当前长音：在 mode 改变前发事件，音频/视觉/录制按旧模式统一处理
    AppBus.emit('gesture:release', { timestamp: performance.now(), source: 'system' });
    mode = m;
    document.body.classList.toggle('learn-mode', m === 'learn');
    document.body.classList.toggle('create-mode', m === 'create');
    document.body.classList.toggle('community-mode', m === 'community');
    tabEls.forEach(t => t.classList.toggle('active', t.dataset.mode === m));
    if (m === 'learn') {
        enterLearn();
    } else {
        learnState = 'idle';
        pulse = 0;
        // 离开学习页时停掉节奏时钟与动画帧，避免 Transport 在后台继续跑。
        // 兼容浏览器缓存的旧版 RhythmGame：只有 exit 存在时才调用，避免阻断模式切换。
        if (window.RhythmGame && typeof RhythmGame.exit === 'function') {
            RhythmGame.exit();
        } else if (window.RhythmGame && typeof RhythmGame.deactivate === 'function') {
            RhythmGame.deactivate(false);
        }
    }
    // 离开创作模式：录制自动停止并保存片段，回放中止
    if (prev === 'create') {
        if (recState !== 'idle') stopRecording();
        stopPlayback();
    }

    // 进入社区：刷新登录态与作品流
    if (m === 'community' && window.Community) Community.enter();
}

function switchMode(m) {
    if (m === mode) return;
    const prev = mode;
    const stageEl = document.getElementById('stage');
    // 黑框内容先淡出（0.2s），不滑动；切换后再淡入（0.2s），合计 0.4s
    stageEl.classList.add('switching');
    setTimeout(() => {
        applyMode(m, prev);
        stageEl.classList.remove('switching');
    }, 200);
}
