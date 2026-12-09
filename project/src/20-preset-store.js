// ========== 我的音色本地存储层（独立 IndexedDB） ==========
// 只存用户自定义音色（builtIn=false）。与作品库 gesture-music-db 完全独立、互不影响，
// 因此这里的升级/读写不会改动作品数据。内置预设写死在 19-timbre.js，不进这个库。
const PRESET_STORE_FORMAT = {
    DB_NAME: 'gesture-music-timbre-db',
    DB_VERSION: 1,
    STORE: 'timbre-presets'
};
const MAX_USER_PRESETS = 50;   // 我的音色数量硬上限

const PresetStore = (function () {
    let dbPromise = null;

    function openDB() {
        if (dbPromise) return dbPromise;
        dbPromise = new Promise((resolve, reject) => {
            const req = indexedDB.open(PRESET_STORE_FORMAT.DB_NAME, PRESET_STORE_FORMAT.DB_VERSION);
            req.onupgradeneeded = () => {
                const db = req.result;
                if (!db.objectStoreNames.contains(PRESET_STORE_FORMAT.STORE)) {
                    db.createObjectStore(PRESET_STORE_FORMAT.STORE, { keyPath: 'id' });
                }
            };
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
        });
        return dbPromise;
    }

    function txStore(mode) {
        return openDB().then(db =>
            db.transaction(PRESET_STORE_FORMAT.STORE, mode).objectStore(PRESET_STORE_FORMAT.STORE));
    }

    function asPromise(request) {
        return new Promise((resolve, reject) => {
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    }

    return {
        // 全部我的音色（数组，顺序由存储返回；面板会把内置排在前面）
        getAll() {
            return txStore('readonly').then(s => asPromise(s.getAll()));
        },
        get(id) {
            return txStore('readonly').then(s => asPromise(s.get(id)));
        },
        put(preset) {
            return txStore('readwrite').then(s => asPromise(s.put(preset)));
        },
        remove(id) {
            return txStore('readwrite').then(s => asPromise(s.delete(id)));
        },
        count() {
            return txStore('readonly').then(s => asPromise(s.count()));
        }
    };
})();
