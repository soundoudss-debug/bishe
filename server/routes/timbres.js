// ============================================================
// timbres 路由：发布音色 / 音色列表 / 音色详情（复制到我的音色）。
// 发布时复用 sanitize-preset 校验，越界自动夹取，sampler 拒绝。
// ============================================================
const express = require('express');

const db = require('../db');
const { authRequired } = require('../middleware/auth');
const sanitizePreset = require('../lib/sanitize-preset');
const { genPresetId } = require('../lib/limits');

const router = express.Router();

// 发布音色（需登录）
router.post('/', authRequired, (req, res) => {
    let preset;
    try {
        preset = sanitizePreset(req.body);
    } catch (e) {
        return res.status(400).json({ error: e.message });
    }

    // 作为社区分享的新副本：重新生成 id，强制非内置，避免与本地预设冲突
    preset.id = genPresetId();
    preset.builtIn = false;
    const name = preset.name || '分享音色';
    const now = Date.now();

    db.prepare(
        'INSERT INTO timbre_shares (id, author_id, name, preset_json, created_at) VALUES (?, ?, ?, ?, ?)'
    ).run(preset.id, req.user.id, name, JSON.stringify(preset), now);

    res.status(201).json({ share: { id: preset.id, name, createdAt: now } });
});

// 音色列表（分页摘要，不含完整预设大字段）
router.get('/', (req, res) => {
    let page = parseInt(req.query.page, 10);
    let pageSize = parseInt(req.query.pageSize, 10);
    if (!isFinite(page) || page < 1) page = 1;
    if (!isFinite(pageSize) || pageSize < 1) pageSize = 10;
    pageSize = Math.min(50, pageSize);

    const total = db.prepare('SELECT COUNT(*) AS c FROM timbre_shares').get().c;
    const rows = db.prepare(`
        SELECT t.id, t.name, t.created_at, t.author_id, u.nickname AS author_name
        FROM timbre_shares t JOIN users u ON u.id = t.author_id
        ORDER BY t.created_at DESC
        LIMIT ? OFFSET ?`).all(pageSize, (page - 1) * pageSize);

    res.json({
        page, pageSize, total,
        hasMore: page * pageSize < total,
        items: rows.map(r => ({
            id: r.id,
            name: r.name,
            authorId: r.author_id,
            authorName: r.author_name,
            createdAt: r.created_at
        }))
    });
});

// 音色详情（返回完整预设，前端据此复制到我的音色）
router.get('/:id', (req, res) => {
    const row = db.prepare('SELECT * FROM timbre_shares WHERE id = ?').get(req.params.id);
    if (!row) return res.status(404).json({ error: '音色不存在或已被删除' });
    res.json({
        id: row.id,
        name: row.name,
        createdAt: row.created_at,
        preset: JSON.parse(row.preset_json)
    });
});

module.exports = router;
