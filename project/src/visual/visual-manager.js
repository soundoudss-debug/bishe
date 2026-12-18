// ============================================================
// Visual Studio · 主题管理器
// - 复用 02-scene.js 创建的全局 renderer / camera，不新建第二个 WebGL 上下文；
// - 每个主题使用独立 THREE.Scene，切换时完整 dispose 旧主题资源；
// - 唯一渲染循环仍是 05-animate.js：自定义主题激活时由它调用 frame()，
//   经典粒子分支完全保留；
// - 设置读写 localStorage，面板通过 setGlobal/setThemeParam 实时更新。
// ============================================================
(function () {
    'use strict';

    const D = window.VisualDefaults;
    const SETTINGS_KEY = D.STORAGE_KEY;

    let settings = loadSettings();
    const themeDefs = {};

    let fxScene = null;
    let activeTheme = null;
    let activeId = 'classic';
    let lastFrameSec = 0;
    const changeListeners = new Set();

    function loadSettings() {
        try {
            const raw = JSON.parse(localStorage.getItem(SETTINGS_KEY));
            return D.sanitize(raw);
        } catch (e) {
            return D.sanitize(null);
        }
    }

    function saveSettings() {
        try {
            localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
        } catch (e) { /* 隐私模式/配额异常时仅本次会话生效 */ }
    }

    function autoQualityId() {
        // 简单自动档：高分屏限制到 mid，其余 high；核心数很少时降到 low。
        const cores = navigator.hardwareConcurrency || 8;
        if (cores <= 4) return 'low';
        const dpr = window.devicePixelRatio || 1;
        return dpr >= 2 ? 'mid' : 'high';
    }

    function qualityParams() {
        const id = settings.quality === 'auto' ? autoQualityId() : settings.quality;
        return { id: id, dpr: D.QUALITY[id].dpr, density: D.QUALITY[id].density, rings: D.QUALITY[id].rings };
    }

    function applyRendererQuality() {
        if (typeof renderer === 'undefined') return;
        const q = qualityParams();
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.dpr));
        renderer.setSize(window.innerWidth, window.innerHeight);
    }

    function ensureScene() {
        if (fxScene) return;
        fxScene = new THREE.Scene();
        fxScene.background = new THREE.Color(settings.global.background);
    }

    function currentThemeParams(id) {
        return settings.themes[id] ? JSON.parse(JSON.stringify(settings.themes[id])) : {};
    }

    function emitChange() {
        changeListeners.forEach(fn => { try { fn(settings); } catch (e) {} });
    }

    const VisualManager = {
        // 主题文件加载时注册自己：VisualManager.register({ id, label, create })
        register(def) {
            if (!def || !def.id || typeof def.create !== 'function') return;
            themeDefs[def.id] = def;
        },

        onChange(fn) {
            changeListeners.add(fn);
            return () => changeListeners.delete(fn);
        },

        getSettings() {
            return settings;
        },

        getQuality() {
            return qualityParams();
        },

        isActive() {
            return activeId !== 'classic' && !!activeTheme;
        },

        activeThemeId() {
            return activeId;
        },

        // 切换主题；'classic' 表示停用自定义场景，交回 05-animate 的原粒子循环。
        setTheme(id) {
            if (id === activeId && (id === 'classic' || activeTheme)) return;

            if (activeTheme) {
                try {
                    if (typeof activeTheme.dispose === 'function') activeTheme.dispose();
                } catch (err) {
                    console.error('[VisualManager] 主题释放异常：', err);
                }
                activeTheme = null;
            }

            activeId = id;
            document.body.classList.toggle('visual-fx-active', id !== 'classic');

            if (id === 'classic') {
                settings.theme = 'classic';
                saveSettings();
                emitChange();
                return;
            }

            const def = themeDefs[id];
            if (!def) {
                console.warn('[VisualManager] 未注册的主题：' + id);
                activeId = 'classic';
                document.body.classList.remove('visual-fx-active');
                settings.theme = 'classic';
                saveSettings();
                emitChange();
                return;
            }

            ensureScene();
            fxScene.background.set(settings.global.background);

            try {
                activeTheme = def.create({
                    THREE: THREE,
                    scene: fxScene,
                    camera: camera,
                    renderer: renderer,
                    global: JSON.parse(JSON.stringify(settings.global)),
                    params: currentThemeParams(id),
                    quality: qualityParams()
                });
                if (typeof activeTheme.resize === 'function') {
                    activeTheme.resize(window.innerWidth, window.innerHeight);
                }
            } catch (err) {
                console.error('[VisualManager] 主题初始化失败，已回退经典粒子：', err);
                activeTheme = null;
                activeId = 'classic';
                settings.theme = 'classic';
                document.body.classList.remove('visual-fx-active');
                saveSettings();
                emitChange();
            }

            settings.theme = activeId;
            saveSettings();
            emitChange();
        },

        // 每帧由 05-animate.js 在自定义主题激活时调用（timeSec 为 THREE.Clock 秒数）。
        frame(timeSec) {
            if (!activeTheme) return;
            const dt = lastFrameSec ? Math.min(0.05, timeSec - lastFrameSec) : 0.016;
            lastFrameSec = timeSec;

            if (window.VisualMusic) VisualMusic.update(dt);
            try {
                activeTheme.update(dt, window.VisualMusic ? VisualMusic.state : null, timeSec);
            } catch (err) {
                // 单帧异常不应打断整个渲染循环与演奏；打印一次后停用该主题。
                console.error('[VisualManager] 主题更新异常，已回退经典粒子：', err);
                this.setTheme('classic');
                return;
            }
            renderer.render(fxScene, camera);
        },

        setGlobal(key, value) {
            if (!Object.prototype.hasOwnProperty.call(settings.global, key)) return;
            settings.global[key] = value;
            saveSettings();
            if (fxScene && key === 'background') fxScene.background.set(value);
            if (activeTheme && typeof activeTheme.setParams === 'function') {
                activeTheme.setParams({ global: JSON.parse(JSON.stringify(settings.global)) });
            }
            emitChange();
        },

        setThemeParam(themeId, key, value) {
            if (!settings.themes[themeId]) settings.themes[themeId] = {};
            settings.themes[themeId][key] = value;
            saveSettings();
            if (activeId === themeId && activeTheme && typeof activeTheme.setParams === 'function') {
                activeTheme.setParams({
                    params: currentThemeParams(themeId),
                    quality: qualityParams()
                });
            }
            emitChange();
        },

        setQuality(q) {
            settings.quality = ['auto', 'low', 'mid', 'high'].indexOf(q) >= 0 ? q : 'auto';
            saveSettings();
            applyRendererQuality();
            if (activeTheme && typeof activeTheme.setParams === 'function') {
                activeTheme.setParams({ quality: qualityParams() });
            }
            emitChange();
        },

        setPanelOpen(open) {
            settings.panelOpen = !!open;
            saveSettings();
            emitChange();
        },

        // 恢复全部视觉默认值（不影响音色/作品/账号）。
        resetAll() {
            settings = D.sanitize(null);
            saveSettings();
            applyRendererQuality();
            if (activeId !== 'classic') this.setTheme('classic');
            emitChange();
        }
    };

    // 窗口尺寸：相机/渲染器由 15-resize.js 处理，这里只通知主题自身。
    window.addEventListener('resize', () => {
        if (activeTheme && typeof activeTheme.resize === 'function') {
            activeTheme.resize(window.innerWidth, window.innerHeight);
        }
    });

    applyRendererQuality();

    // 启动时恢复上次主题（默认 classic，因此首次使用与旧版完全一致）。
    // 主题文件在本文件之后加载，延迟到当前同步脚本全部执行完，注册表就绪后再激活。
    if (settings.theme && settings.theme !== 'classic') {
        const savedId = settings.theme;
        setTimeout(() => {
            if (themeDefs[savedId]) VisualManager.setTheme(savedId);
        }, 0);
    }

    window.VisualManager = VisualManager;
})();
