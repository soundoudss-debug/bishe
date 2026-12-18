// ============================================================
// Visual Studio · 控制面板（右侧折叠坞）
// 与「音色调参」共用一条右栏 #right-dock-rail，位于摄像头预览下方；
// 原生 DOM + styles/visual.css，复用 tokens.css 设计变量。
// 只负责把控件操作转给 VisualManager；主题专属滑块按 schema 自动生成。
// ============================================================
(function () {
    'use strict';

    const D = window.VisualDefaults;
    const M = window.VisualManager;
    if (!D || !M) return;

    // 后续主题重新开发时，在此登记 { id, name, enabled } 即可。
    const THEME_OPTIONS = [
        { id: 'classic',  name: '经典粒子', enabled: true },
        { id: 'geometry', name: '几何韵律', enabled: true }
    ];

    const THEME_PARAM_LABEL = {
        geometry: '几何参数'
    };

    const GLOBAL_SLIDERS = [
        { key: 'speed',    label: '运动速度', min: 0, max: 2, step: 0.01, fmt: v => Number(v).toFixed(2) },
        { key: 'response', label: '音乐响应', min: 0, max: 2, step: 0.01, fmt: v => Number(v).toFixed(2) },
        { key: 'glow',     label: '发光强度', min: 0, max: 2, step: 0.01, fmt: v => Number(v).toFixed(2) }
    ];

    const QUALITY_OPTIONS = [
        { id: 'auto', name: '自动' },
        { id: 'low',  name: '低' },
        { id: 'mid',  name: '中' },
        { id: 'high', name: '高' }
    ];

    const dock = document.createElement('div');
    dock.id = 'visual-dock';
    dock.innerHTML = `
        <div id="vs-head" role="button" tabindex="0" aria-expanded="false">
            <span id="vs-head-title">
                <svg class="head-ic" width="14" height="14" viewBox="0 0 14 14" fill="none"
                     stroke="currentColor" stroke-width="1.2" aria-hidden="true">
                    <circle cx="7" cy="7" r="5.2"/>
                    <circle cx="7" cy="7" r="1.6"/>
                </svg>
                视觉工作室
            </span>
            <span id="vs-head-arrow">▸</span>
        </div>
        <div id="vs-body">
            <div class="vs-group">
                <span class="vs-label">视觉主题</span>
                <div class="vs-theme-grid" id="vs-themes"></div>
            </div>

            <div class="vs-group">
                <span class="vs-label">颜色</span>
                <div class="vs-color-row">
                    <label class="vs-color"><span>主色</span><input type="color" data-gkey="primary"></label>
                    <label class="vs-color"><span>辅色</span><input type="color" data-gkey="secondary"></label>
                    <label class="vs-color"><span>背景</span><input type="color" data-gkey="background"></label>
                </div>
            </div>

            <div class="vs-group" id="vs-global-sliders"></div>

            <div class="vs-group" id="vs-theme-params"></div>

            <div class="vs-group">
                <span class="vs-label">性能档位</span>
                <div class="vs-seg" id="vs-quality"></div>
            </div>

            <button id="vs-reset" type="button" class="vs-reset">恢复默认视觉设置</button>
            <p class="vs-hint">参数实时生效，自动保存在本浏览器；不影响演奏、录制与作品。</p>
        </div>
    `;

    // 与音色 dock 组成同一条右栏：摄像头在右上，其下依次是音色、视觉。
    const rail = document.createElement('div');
    rail.id = 'right-dock-rail';
    document.body.appendChild(rail);
    const timbreDock = document.getElementById('timbre-dock');
    if (timbreDock) rail.appendChild(timbreDock);
    rail.appendChild(dock);

    const head = dock.querySelector('#vs-head');
    const themesWrap = dock.querySelector('#vs-themes');
    const globalWrap = dock.querySelector('#vs-global-sliders');
    const themeParamsWrap = dock.querySelector('#vs-theme-params');
    const qualityWrap = dock.querySelector('#vs-quality');

    function el(tag, cls, text) {
        const e = document.createElement(tag);
        if (cls) e.className = cls;
        if (text != null) e.textContent = text;
        return e;
    }

    // ---------- 展开/收起（与音色 dock 手风琴互斥，避免右栏过高） ----------
    function setOpen(open) {
        dock.classList.toggle('open', open);
        head.setAttribute('aria-expanded', String(open));
        M.setPanelOpen(open);
        if (open) {
            const tb = document.getElementById('timbre-body');
            const arrow = document.getElementById('timbre-head-arrow');
            if (tb && tb.classList.contains('open')) {
                tb.classList.remove('open');
                if (arrow) arrow.textContent = '▸';
            }
        }
    }

    head.addEventListener('click', () => setOpen(!dock.classList.contains('open')));
    head.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setOpen(!dock.classList.contains('open'));
        }
    });

    // 打开音色面板时收起视觉面板（不修改音色模块自身逻辑）。
    const timbreHead = document.getElementById('timbre-head');
    if (timbreHead) {
        timbreHead.addEventListener('click', () => {
            if (dock.classList.contains('open')) setOpen(false);
        });
    }

    // ---------- 主题按钮 ----------
    THEME_OPTIONS.forEach(opt => {
        const b = el('button', 'vs-theme-btn' + (opt.enabled ? '' : ' is-soon'), opt.name);
        b.type = 'button';
        b.dataset.theme = opt.id;
        if (!opt.enabled) {
            b.disabled = true;
            b.title = '该主题将在后续阶段开放';
        }
        b.addEventListener('click', () => {
            if (!opt.enabled) return;
            M.setTheme(opt.id);
            syncActiveTheme();
            renderThemeParams();
        });
        themesWrap.appendChild(b);
    });

    function syncActiveTheme() {
        const active = M.activeThemeId();
        themesWrap.querySelectorAll('.vs-theme-btn').forEach(b => {
            b.classList.toggle('active', b.dataset.theme === active);
        });
    }

    // ---------- 颜色 ----------
    dock.querySelectorAll('input[type="color"]').forEach(input => {
        input.addEventListener('input', () => {
            M.setGlobal(input.dataset.gkey, input.value);
        });
    });

    // ---------- 滑块工厂 ----------
    function buildSlider(container, opt, getVal, onInput) {
        const row = el('div', 'vs-row');
        const top = el('div', 'vs-row-top');
        const name = el('span', 'vs-row-label', opt.label);
        const val = el('span', 'vs-row-value', opt.fmt(getVal()));
        top.appendChild(name);
        top.appendChild(val);

        const range = document.createElement('input');
        range.type = 'range';
        range.className = 'vs-range';
        range.min = opt.min;
        range.max = opt.max;
        range.step = opt.step;
        range.value = getVal();
        range.addEventListener('input', () => {
            const n = Number(range.value);
            val.textContent = opt.fmt(n);
            onInput(n);
        });

        row.appendChild(top);
        row.appendChild(range);
        container.appendChild(row);
        return range;
    }

    GLOBAL_SLIDERS.forEach(opt => {
        buildSlider(
            globalWrap,
            opt,
            () => M.getSettings().global[opt.key],
            v => M.setGlobal(opt.key, v)
        );
    });

    // ---------- 主题专属参数（按当前主题 schema 自动生成） ----------
    let renderedTheme = null;
    function renderThemeParams() {
        themeParamsWrap.innerHTML = '';
        const id = M.activeThemeId();
        renderedTheme = id;
        const settings = M.getSettings();
        const schema = D.THEME_SCHEMAS && D.THEME_SCHEMAS[id];
        const group = settings.themes && settings.themes[id];

        if (schema && group) {
            themeParamsWrap.appendChild(
                el('span', 'vs-label', THEME_PARAM_LABEL[id] || '主题参数')
            );
            schema.forEach(f => {
                buildSlider(
                    themeParamsWrap,
                    f,
                    () => group[f.key],
                    v => M.setThemeParam(id, f.key, v)
                );
            });
        }
    }

    // ---------- 性能档位 ----------
    QUALITY_OPTIONS.forEach(opt => {
        const b = el('button', 'vs-seg-btn', opt.name);
        b.type = 'button';
        b.dataset.q = opt.id;
        b.addEventListener('click', () => {
            M.setQuality(opt.id);
            syncQuality();
        });
        qualityWrap.appendChild(b);
    });

    function syncQuality() {
        const q = M.getSettings().quality;
        qualityWrap.querySelectorAll('.vs-seg-btn').forEach(b => {
            b.classList.toggle('active', b.dataset.q === q);
        });
    }

    // ---------- 重置 ----------
    dock.querySelector('#vs-reset').addEventListener('click', () => {
        M.resetAll();
        syncAll();
    });

    // 面板内按数字键 1~7 不触发演奏（事件在捕获阶段截断，避免传到 document）。
    dock.addEventListener('keydown', (e) => {
        if (/^[1-7]$/.test(e.key)) e.stopPropagation();
    }, true);

    function syncAll() {
        const s = M.getSettings();
        dock.querySelectorAll('input[type="color"]').forEach(input => {
            input.value = s.global[input.dataset.gkey];
        });
        // 重建滑块以反映重置后的值（重置是低频操作，重建无拖拽风险）。
        globalWrap.innerHTML = '';
        GLOBAL_SLIDERS.forEach(opt => {
            buildSlider(globalWrap, opt, () => s.global[opt.key], v => M.setGlobal(opt.key, v));
        });
        syncActiveTheme();
        syncQuality();
        renderThemeParams();
        setOpen(!!s.panelOpen);
    }

    M.onChange(() => {
        // 同步主题选中态；专属滑块只在主题真正变化时重建，
        // 拖动参数触发的 onChange 不能重建正在操作的滑块（否则拖拽被打断）。
        syncActiveTheme();
        if (M.activeThemeId() !== renderedTheme) renderThemeParams();
    });

    syncAll();
})();
