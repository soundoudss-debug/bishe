// ============================================================
// 22-theme.js  主题色切换
// 纯 CSS 变量切换：只改 :root 上的 --accent / --accent-rgb，
// 不重建任何节点，不触碰手势识别与音频，对发声延迟零影响。
// 选择写入 localStorage，刷新后保持。
// ============================================================
(function () {
    'use strict';

    // 主题色清单（id 仅用于内部匹配；名称用 textContent 渲染，防注入）
    const THEMES = [
        { id: 'red',    name: '红',   hex: '#e8283a', rgb: '232, 40, 58' },
        { id: 'ice',    name: '冰蓝', hex: '#63c7ff', rgb: '99, 199, 255' },
        { id: 'pink',   name: '粉',   hex: '#f19cbb', rgb: '241, 156, 187' },
        { id: 'green',  name: '翠绿', hex: '#34e08a', rgb: '52, 224, 138' },
        { id: 'violet', name: '蓝紫', hex: '#808bff', rgb: '128, 139, 255' }
    ];
    const DEFAULT_ID = 'ice';
    const STORAGE_KEY = 'gesture-music-theme';

    const root = document.documentElement;
    const wrap = document.getElementById('theme-switch-wrap');
    const switchBtn = document.getElementById('theme-switch');
    const dot = document.getElementById('theme-dot');
    const popover = document.getElementById('theme-popover');

    function findTheme(id) {
        return THEMES.find(t => t.id === id) ||
               THEMES.find(t => t.id === DEFAULT_ID);
    }

    // 应用主题：只写两个 CSS 变量，并更新图标圆点与选中态
    function applyTheme(id, persist) {
        const theme = findTheme(id);
        root.style.setProperty('--accent', theme.hex);
        root.style.setProperty('--accent-rgb', theme.rgb);
        dot.style.background = theme.hex;
        popover.querySelectorAll('.theme-opt').forEach(btn => {
            btn.classList.toggle('selected', btn.dataset.theme === theme.id);
        });
        if (persist) {
            try { localStorage.setItem(STORAGE_KEY, theme.id); } catch (e) {}
        }
    }

    function openPopover() {
        wrap.classList.add('open');
        switchBtn.setAttribute('aria-expanded', 'true');
    }
    function closePopover() {
        wrap.classList.remove('open');
        switchBtn.setAttribute('aria-expanded', 'false');
    }

    // 构建选项（固定清单，名称走 textContent）
    THEMES.forEach(theme => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'theme-opt';
        btn.dataset.theme = theme.id;
        btn.setAttribute('role', 'option');

        const swatch = document.createElement('span');
        swatch.className = 'swatch';
        swatch.style.background = theme.hex;

        const label = document.createElement('span');
        label.className = 'sw-name';
        label.textContent = theme.name;

        btn.appendChild(swatch);
        btn.appendChild(label);
        btn.addEventListener('click', () => {
            applyTheme(theme.id, true);
            closePopover();
        });
        popover.appendChild(btn);
    });

    switchBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (wrap.classList.contains('open')) closePopover(); else openPopover();
    });

    // 点击页面其它区域关闭；Esc 关闭
    document.addEventListener('click', (e) => {
        if (wrap.classList.contains('open') && !wrap.contains(e.target)) closePopover();
    });
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') closePopover();
    });

    // 初始化：读取上次选择；无记录则用默认冰蓝（与 tokens.css 初始值一致）
    let savedId = DEFAULT_ID;
    try { savedId = localStorage.getItem(STORAGE_KEY) || DEFAULT_ID; } catch (e) {}
    applyTheme(savedId, false);
})();
