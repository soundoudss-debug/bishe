// ========== 作品本地存储层（IndexedDB）与数据格式常量 ==========
// 纯事件 JSON 数据，不含音频 Blob，数据量小；用 IndexedDB 持久化，容量大、不阻塞主线程。
// 本文件在 12-create.js 之前加载，向全局暴露 WORK_FORMAT / WorksStore / 工具函数。
const WORK_FORMAT = {
    VERSION: 1,                          // 作品数据格式版本号（结构变更时递增）
    DEFAULT_TIMBRE: 'triangle-synth',    // 【已弃用】旧的字符串音色标识，现由 19-timbre 的 DEFAULT_PRESET 取代，仅留作历史参考
    DEFAULT_VISUAL_THEME: 'default',     // 当前固定视觉主题标识
    DB_NAME: 'gesture-music-db',
    DB_VERSION: 1,
    STORE: 'works'
};

const WorksStore = (function () {
    let dbPromise = null;

    function openDB() {
        if (dbPromise) return dbPromise;
        dbPromise = new Promise((resolve, reject) => {
            const req = indexedDB.open(WORK_FORMAT.DB_NAME, WORK_FORMAT.DB_VERSION);
            req.onupgradeneeded = () => {
                const db = req.result;
                if (!db.objectStoreNames.contains(WORK_FORMAT.STORE)) {
                    db.createObjectStore(WORK_FORMAT.STORE, { keyPath: 'id' });
                }
            };
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
        });
        return dbPromise;
    }

    function store(mode) {
        return openDB().then(db =>
            db.transaction(WORK_FORMAT.STORE, mode).objectStore(WORK_FORMAT.STORE));
    }

    function asPromise(request) {
        return new Promise((resolve, reject) => {
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    }

    return {
        // 全部作品，按更新时间倒序
        getAll() {
            return store('readonly')
                .then(s => asPromise(s.getAll()))
                .then(list => list.sort((a, b) => b.updatedAt - a.updatedAt));
        },
        get(id) {
            return store('readonly').then(s => asPromise(s.get(id)));
        },
        put(work) {
            return store('readwrite').then(s => asPromise(s.put(work)));
        },
        remove(id) {
            return store('readwrite').then(s => asPromise(s.delete(id)));
        }
    };
})();

// 生成唯一作品 ID
function genWorkId() {
    return 'w_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
}

// 创建一份新的空白作品对象（timbre 嵌入当前选中的完整预设）
function createEmptyWork(title) {
    const now = Date.now();
    return {
        formatVersion: WORK_FORMAT.VERSION,
        id: genWorkId(),
        title: title || ('未命名作品 ' + new Date(now).toLocaleString()),
        createdAt: now,
        updatedAt: now,
        timbre: (typeof getCurrentPreset === 'function')
            ? getCurrentPreset() : clonePreset(DEFAULT_PRESET),
        visualTheme: WORK_FORMAT.DEFAULT_VISUAL_THEME,
        durationMs: 0,
        notes: []
    };
}

// 解析作品里的 timbre：对象则清洗，旧的字符串/缺失/非法则回退默认预设
function resolveWorkTimbre(rawTimbre) {
    if (rawTimbre && typeof rawTimbre === 'object') {
        try { return sanitizePreset(rawTimbre); }
        catch (e) { return clonePreset(DEFAULT_PRESET); }
    }
    return clonePreset(DEFAULT_PRESET);
}

// 校验并规范化作品数据（导入/外部数据用），返回干净对象；不合法则抛错
function normalizeWork(raw) {
    if (!raw || typeof raw !== 'object') throw new Error('不是有效的作品对象');
    const src = Array.isArray(raw.notes) ? raw.notes : [];
    const cleanNotes = [];
    for (const n of src) {
        if (!n || !NOTE_STYLES[n.note]) continue;
        const start = Number(n.startMs);
        const end = Number(n.endMs);
        if (!isFinite(start) || !isFinite(end) || end < start) continue;
        cleanNotes.push({
            note: n.note,
            // 可选录制八度：只接受 0/1；旧作品缺省为 0。
            octave: Number(n.octave) === 1 ? 1 : 0,
            startMs: Math.max(0, Math.round(start)),
            endMs: Math.max(0, Math.round(end))
        });
    }
    cleanNotes.sort((a, b) => a.startMs - b.startMs);
    const now = Date.now();
    return {
        formatVersion: WORK_FORMAT.VERSION,
        id: typeof raw.id === 'string' && raw.id ? raw.id : genWorkId(),
        title: typeof raw.title === 'string' && raw.title ? raw.title : '导入的作品',
        createdAt: isFinite(Number(raw.createdAt)) ? Number(raw.createdAt) : now,
        updatedAt: now,
        timbre: resolveWorkTimbre(raw.timbre),
        visualTheme: typeof raw.visualTheme === 'string' ? raw.visualTheme : WORK_FORMAT.DEFAULT_VISUAL_THEME,
        durationMs: cleanNotes.length ? Math.max(...cleanNotes.map(n => n.endMs)) : 0,
        notes: cleanNotes
    };
}
