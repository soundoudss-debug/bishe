// ============================================================
// Visual Studio · 默认参数 / 常量 / 参数清洗
// 纯数据与工具，不依赖 THREE，也不操作 DOM。
// 所有视觉设置存 localStorage（小体积 JSON），不进 IndexedDB。
// ============================================================
(function () {
    'use strict';

    // 七音固定顺序：仅用于把音名映射成 0~6 的归一化索引。
    // 注意：这不是“七音=七色/七形”的永久绑定，各主题自行决定如何使用索引。
    const NOTE_ORDER = ['do', 're', 'mi', 'fa', 'sol', 'la', 'si'];

    const STORAGE_KEY = 'gesture-music-visual-v1';

    // 性能档位：dpr=像素比上限；density/rings 为主题数量系数（主题内部读取）
    const QUALITY = {
        low:  { dpr: 1.0, density: 0.5,  rings: 0.6 },
        mid:  { dpr: 1.5, density: 0.8,  rings: 0.85 },
        high: { dpr: 2.0, density: 1.0,  rings: 1.0 }
    };

    // 全局参数 + 各主题专属参数的出厂值。
    // 新增主题时在 themes 下追加自己的分组即可。
    const DEFAULTS = {
        version: 1,
        theme: 'classic',        // classic | geometry（后续主题重新加入时扩展）
        quality: 'auto',         // auto | low | mid | high
        panelOpen: false,        // 面板展开状态（仅 UI 偏好）
        global: {
            primary: '#8ab4ff',  // 主色
            secondary: '#d6b8ff',// 辅助色
            background: '#05060a',
            speed: 1.0,          // 运动速度倍率 0~2
            response: 1.0,       // 音乐响应强度 0~2
            glow: 0.9            // 发光强度 0~2（伪辉光透明度/叠加强度）
        },
        themes: {
            geometry: {
                rings: 4,        // 同心环数量 2~8
                density: 128,    // 放射刻度数量 32~256
                rotation: 0.6,   // 旋转速度 0~2
                distortion: 0.35 // 形态扭曲 0~1.5
            }
        }
    };

    function clampNum(v, min, max, fallback) {
        const n = Number(v);
        if (!isFinite(n)) return fallback;
        return Math.min(max, Math.max(min, n));
    }

    function isHexColor(v) {
        return typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v);
    }

    // 主题可声明参数 schema，供面板自动生成滑块并做精确 clamp。
    const GEOMETRY_SCHEMA = [
        { key: 'rings',      label: '环形数量', min: 2,   max: 8,   step: 1,   format: v => String(Math.round(v)) },
        { key: 'density',    label: '线条密度', min: 32,  max: 256, step: 8,   format: v => String(Math.round(v)) },
        { key: 'rotation',   label: '旋转速度', min: 0,   max: 2,   step: 0.01, format: v => v.toFixed(2) },
        { key: 'distortion', label: '形态扭曲', min: 0,   max: 1.5, step: 0.01, format: v => v.toFixed(2) }
    ];

    // 面板按当前主题 id 直接取 schema；后续主题重新加入时在此登记。
    const THEME_SCHEMAS = {
        geometry: GEOMETRY_SCHEMA
    };

    // 深度合并并清洗外部读入的设置；任何字段损坏都回退出厂值，保证不白屏。
    function sanitize(raw) {
        const out = JSON.parse(JSON.stringify(DEFAULTS));
        if (!raw || typeof raw !== 'object') return out;

        if (typeof raw.theme === 'string') out.theme = raw.theme;
        if (['auto', 'low', 'mid', 'high'].indexOf(raw.quality) >= 0) out.quality = raw.quality;
        if (typeof raw.panelOpen === 'boolean') out.panelOpen = raw.panelOpen;

        if (raw.global && typeof raw.global === 'object') {
            const g = raw.global;
            if (isHexColor(g.primary)) out.global.primary = g.primary;
            if (isHexColor(g.secondary)) out.global.secondary = g.secondary;
            if (isHexColor(g.background)) out.global.background = g.background;
            out.global.speed = clampNum(g.speed, 0, 2, out.global.speed);
            out.global.response = clampNum(g.response, 0, 2, out.global.response);
            out.global.glow = clampNum(g.glow, 0, 2, out.global.glow);
        }

        if (raw.themes && typeof raw.themes === 'object') {
            Object.keys(DEFAULTS.themes).forEach((tid) => {
                const src = raw.themes[tid];
                if (!src || typeof src !== 'object') return;
                const dst = out.themes[tid];
                const schema = THEME_SCHEMAS[tid] || [];
                Object.keys(dst).forEach((key) => {
                    const cur = dst[key];
                    if (typeof cur === 'number') {
                        // 优先使用主题 schema 的精确范围，未声明时使用统一宽范围；
                        // 主题 setParams 时还会再 clamp 一次。
                        const field = schema.find(f => f.key === key);
                        const min = field ? field.min : 0;
                        const max = field ? field.max : 999;
                        dst[key] = clampNum(src[key], min, max, cur);
                    }
                });
            });
        }
        return out;
    }

    window.VisualDefaults = {
        NOTE_ORDER,
        STORAGE_KEY,
        QUALITY,
        DEFAULTS,
        GEOMETRY_SCHEMA,
        THEME_SCHEMAS,
        clampNum,
        isHexColor,
        sanitize
    };
})();
