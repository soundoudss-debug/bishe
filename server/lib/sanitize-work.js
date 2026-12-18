// ============================================================
// 作品清洗与校验：规则对齐前端 normalizeWork，并加上服务端上限。
// 非法音符丢弃；音符数/时长超限拒绝；标题截断；ID 由服务端重新生成。
// ============================================================
const sanitizePreset = require('./sanitize-preset');
const { makeDefaultPreset } = require('./limits');
const config = require('../config');

const VALID_NOTES = ['do', 're', 'mi', 'fa', 'sol', 'la', 'si'];

function genWorkId() {
    return 'w_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
}

function resolveTimbre(raw) {
    if (raw && typeof raw === 'object') {
        try { return sanitizePreset(raw); }
        catch (e) { return makeDefaultPreset(); }
    }
    return makeDefaultPreset();
}

function sanitizeWork(raw) {
    if (!raw || typeof raw !== 'object') throw new Error('不是有效的作品对象');

    const src = Array.isArray(raw.notes) ? raw.notes : [];
    const notes = [];
    for (const n of src) {
        if (!n || VALID_NOTES.indexOf(n.note) < 0) continue;
        const start = Number(n.startMs);
        const end = Number(n.endMs);
        if (!isFinite(start) || !isFinite(end) || end < start) continue;
        notes.push({
            note: n.note,
            // 可选录制八度：仅允许 0/1，缺省或非法值按 0，避免被当成未知字段丢弃。
            octave: Number(n.octave) === 1 ? 1 : 0,
            startMs: Math.max(0, Math.round(start)),
            endMs: Math.max(0, Math.round(end))
        });
    }
    notes.sort((a, b) => a.startMs - b.startMs);

    if (!notes.length) throw new Error('作品中没有有效音符');
    if (notes.length > config.LIMITS.maxNotes) {
        throw new Error('音符数量超过上限（' + config.LIMITS.maxNotes + '）');
    }

    const durationMs = Math.max(...notes.map(n => n.endMs));
    if (durationMs > config.LIMITS.maxDurationMs) {
        throw new Error('作品时长超过上限（5 分钟）');
    }

    let title = (typeof raw.title === 'string' && raw.title.trim())
        ? raw.title.trim() : '未命名作品';
    title = title.slice(0, config.LIMITS.titleMax);

    const timbre = resolveTimbre(raw.timbre);
    timbre.builtIn = false;   // 社区作品里的音色一律视为非内置

    const now = Date.now();
    return {
        formatVersion: 1,
        id: genWorkId(),
        title,
        createdAt: now,
        updatedAt: now,
        timbre,
        visualTheme: (typeof raw.visualTheme === 'string' && raw.visualTheme)
            ? raw.visualTheme : 'default',
        durationMs,
        notes
    };
}

module.exports = { sanitizeWork, genWorkId, VALID_NOTES };
