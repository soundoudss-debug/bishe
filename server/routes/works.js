// ============================================================
// 作品路由：发布 / 列表（最新、最热，分页）/ 详情 / 删除 / 点赞 / 评论
// 所有 SQL 均为预编译占位符，不拼接字符串。
// ============================================================
const express = require('express');

const db = require('../db');
const config = require('../config');
const { authRequired, authOptional } = require('../middleware/auth');
const { sanitizeWork } = require('../lib/sanitize-work');

const router = express.Router();

function summarize(row) {
    return {
        id: row.id,
        title: row.title,
        authorId: row.author_id,
        authorName: row.author_name,
        durationMs: row.duration_ms,
        noteCount: row.note_count,
        likeCount: row.like_count,
        commentCount: row.comment_count,
        visualTheme: row.visual_theme,
        createdAt: row.created_at
    };
}

// 发布作品（需登录）
router.post('/', authRequired, (req, res) => {
    let clean;
    try {
        clean = sanitizeWork(req.body);
    } catch (e) {
        return res.status(400).json({ error: e.message });
    }

    db.prepare(`INSERT INTO works
        (id, author_id, title, duration_ms, note_count, notes_json, timbre_json,
         visual_theme, format_version, like_count, comment_count, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?)`).run(
        clean.id, req.user.id, clean.title, clean.durationMs, clean.notes.length,
        JSON.stringify(clean.notes), JSON.stringify(clean.timbre),
        clean.visualTheme, clean.formatVersion, clean.createdAt
    );
    res.status(201).json({ work: clean });
});

// 作品列表（最新 / 最热，分页；列表只返回摘要，不含音符与音色大字段）
router.get('/', (req, res) => {
    const sort = req.query.sort === 'hot' ? 'hot' : 'latest';
    const orderBy = sort === 'hot'
        ? 'w.like_count DESC, w.created_at DESC'
        : 'w.created_at DESC';

    let page = parseInt(req.query.page, 10);
    let pageSize = parseInt(req.query.pageSize, 10);
    if (!isFinite(page) || page < 1) page = 1;
    if (!isFinite(pageSize) || pageSize < 1) pageSize = 10;
    pageSize = Math.min(50, pageSize);

    const total = db.prepare('SELECT COUNT(*) AS c FROM works').get().c;
    const rows = db.prepare(`
        SELECT w.id, w.title, w.author_id, u.nickname AS author_name,
               w.duration_ms, w.note_count, w.like_count, w.comment_count,
               w.visual_theme, w.created_at
        FROM works w JOIN users u ON u.id = w.author_id
        ORDER BY ${orderBy}
        LIMIT ? OFFSET ?`).all(pageSize, (page - 1) * pageSize);

    res.json({
        sort, page, pageSize, total,
        hasMore: page * pageSize < total,
        items: rows.map(summarize)
    });
});

// 作品详情（登录可选：附带当前用户是否已点赞）
router.get('/:id', authOptional, (req, res) => {
    const row = db.prepare(`
        SELECT w.*, u.nickname AS author_name
        FROM works w JOIN users u ON u.id = w.author_id
        WHERE w.id = ?`).get(req.params.id);
    if (!row) return res.status(404).json({ error: '作品不存在或已被删除' });

    let liked = false;
    if (req.user) {
        liked = !!db.prepare(
            'SELECT 1 FROM likes WHERE user_id = ? AND work_id = ?'
        ).get(req.user.id, row.id);
    }

    res.json({
        work: {
            formatVersion: row.format_version,
            id: row.id,
            title: row.title,
            createdAt: row.created_at,
            updatedAt: row.created_at,
            timbre: JSON.parse(row.timbre_json),
            visualTheme: row.visual_theme,
            durationMs: row.duration_ms,
            notes: JSON.parse(row.notes_json)
        },
        author: { id: row.author_id, nickname: row.author_name },
        likeCount: row.like_count,
        commentCount: row.comment_count,
        liked
    });
});

// 删除作品（仅作者；外键级联删除点赞与评论）
router.delete('/:id', authRequired, (req, res) => {
    const row = db.prepare('SELECT author_id FROM works WHERE id = ?').get(req.params.id);
    if (!row) return res.status(404).json({ error: '作品不存在' });
    const isOwner = row.author_id === req.user.id;
    const isAdmin = req.user.role === 'admin';
    if (!isOwner && !isAdmin) {
        return res.status(403).json({ error: '只能删除自己的作品' });
    }
    db.prepare('DELETE FROM works WHERE id = ?').run(req.params.id);
    res.json({ ok: true });
});

// 点赞 / 取消（切换，事务保证计数一致）
router.post('/:id/like', authRequired, (req, res) => {
    const workId = req.params.id;
    if (!db.prepare('SELECT id FROM works WHERE id = ?').get(workId)) {
        return res.status(404).json({ error: '作品不存在' });
    }

    const liked = db.transaction(() => {
        const existing = db.prepare(
            'SELECT id FROM likes WHERE user_id = ? AND work_id = ?'
        ).get(req.user.id, workId);
        if (existing) {
            db.prepare('DELETE FROM likes WHERE id = ?').run(existing.id);
            db.prepare(
                'UPDATE works SET like_count = MAX(0, like_count - 1) WHERE id = ?'
            ).run(workId);
            return false;
        }
        db.prepare(
            'INSERT INTO likes (user_id, work_id, created_at) VALUES (?, ?, ?)'
        ).run(req.user.id, workId, Date.now());
        db.prepare(
            'UPDATE works SET like_count = like_count + 1 WHERE id = ?'
        ).run(workId);
        return true;
    })();

    const likeCount = db.prepare(
        'SELECT like_count FROM works WHERE id = ?'
    ).get(workId).like_count;
    res.json({ liked, likeCount });
});

// 评论列表
router.get('/:id/comments', (req, res) => {
    if (!db.prepare('SELECT id FROM works WHERE id = ?').get(req.params.id)) {
        return res.status(404).json({ error: '作品不存在' });
    }
    const rows = db.prepare(`
        SELECT c.id, c.content, c.created_at, c.user_id, u.nickname AS author_name
        FROM comments c JOIN users u ON u.id = c.user_id
        WHERE c.work_id = ?
        ORDER BY c.created_at ASC, c.id ASC`).all(req.params.id);

    res.json({
        comments: rows.map(r => ({
            id: r.id, content: r.content, createdAt: r.created_at,
            userId: r.user_id, authorName: r.author_name
        }))
    });
});

// 发表评论（需登录，纯文本）
router.post('/:id/comments', authRequired, (req, res) => {
    const workId = req.params.id;
    if (!db.prepare('SELECT id FROM works WHERE id = ?').get(workId)) {
        return res.status(404).json({ error: '作品不存在' });
    }

    const content = typeof req.body.content === 'string' ? req.body.content.trim() : '';
    if (!content) return res.status(400).json({ error: '评论内容不能为空' });
    if (Array.from(content).length > config.LIMITS.commentMax) {
        return res.status(400).json({
            error: '评论不能超过 ' + config.LIMITS.commentMax + ' 字'
        });
    }

    const now = Date.now();
    const id = db.transaction(() => {
        const info = db.prepare(
            'INSERT INTO comments (work_id, user_id, content, created_at) VALUES (?, ?, ?, ?)'
        ).run(workId, req.user.id, content, now);
        db.prepare(
            'UPDATE works SET comment_count = comment_count + 1 WHERE id = ?'
        ).run(workId);
        return info.lastInsertRowid;
    })();

    res.status(201).json({
        comment: {
            id, content, createdAt: now,
            userId: req.user.id, authorName: req.user.nickname
        }
    });
});

// 删除评论（管理员或评论作者；事务内删除并回维护评论计数）
router.delete('/:id/comments/:commentId', authRequired, (req, res) => {
    const comment = db.prepare(
        'SELECT user_id FROM comments WHERE id = ? AND work_id = ?'
    ).get(req.params.commentId, req.params.id);
    if (!comment) return res.status(404).json({ error: '评论不存在' });

    const isOwner = comment.user_id === req.user.id;
    const isAdmin = req.user.role === 'admin';
    if (!isOwner && !isAdmin) {
        return res.status(403).json({ error: '只能删除自己的评论' });
    }

    db.transaction(() => {
        db.prepare('DELETE FROM comments WHERE id = ?').run(req.params.commentId);
        db.prepare(
            'UPDATE works SET comment_count = MAX(0, comment_count - 1) WHERE id = ?'
        ).run(req.params.id);
    })();
    res.json({ ok: true });
});

module.exports = router;
