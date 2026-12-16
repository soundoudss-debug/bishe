// ============================================================
// 认证路由：注册 / 登录 / 当前用户。昵称+密码，密码 bcrypt 存储。
// ============================================================
const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const db = require('../db');
const config = require('../config');
const { authRequired } = require('../middleware/auth');

const router = express.Router();

function signToken(user) {
    return jwt.sign(
        {
            sub: String(user.id),
            nickname: user.nickname,
            role: user.role || 'member'
        },
        config.JWT_SECRET,
        { expiresIn: config.JWT_EXPIRES_IN }
    );
}

// 注册
router.post('/register', (req, res) => {
    const nickname = typeof req.body.nickname === 'string' ? req.body.nickname.trim() : '';
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    const L = config.LIMITS;

    if (Array.from(nickname).length < L.nicknameMin ||
        Array.from(nickname).length > L.nicknameMax) {
        return res.status(400).json({ error: '昵称需 2～16 个字符' });
    }
    if (!/^[一-龥a-zA-Z0-9_]+$/.test(nickname)) {
        return res.status(400).json({ error: '昵称只能含中英文、数字、下划线' });
    }
    if (password.length < L.passwordMin || password.length > L.passwordMax) {
        return res.status(400).json({ error: '密码需 6～32 位' });
    }

    const existing = db.prepare('SELECT id FROM users WHERE nickname = ?').get(nickname);
    if (existing) return res.status(409).json({ error: '该昵称已被使用' });

    const hash = bcrypt.hashSync(password, 10);
    const info = db.prepare(
        'INSERT INTO users (nickname, password_hash, created_at) VALUES (?, ?, ?)'
    ).run(nickname, hash, Date.now());

    // 注册入口一律为普通成员，管理员只能由种子/内部创建，不能自行注册
    const user = { id: info.lastInsertRowid, nickname, role: 'member' };
    res.status(201).json({
        token: signToken(user),
        user: { id: user.id, nickname: user.nickname, role: user.role }
    });
});

// 登录
router.post('/login', (req, res) => {
    const nickname = typeof req.body.nickname === 'string' ? req.body.nickname.trim() : '';
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    if (!nickname || !password) {
        return res.status(400).json({ error: '请输入昵称和密码' });
    }

    const row = db.prepare(
        'SELECT id, nickname, password_hash, role FROM users WHERE nickname = ?'
    ).get(nickname);
    if (!row || !bcrypt.compareSync(password, row.password_hash)) {
        return res.status(401).json({ error: '昵称或密码不正确' });
    }

    const user = { id: row.id, nickname: row.nickname, role: row.role };
    res.json({
        token: signToken(user),
        user: { id: user.id, nickname: user.nickname, role: user.role }
    });
});

// 当前登录用户（刷新页面恢复登录态）
router.get('/me', authRequired, (req, res) => {
    res.json({
        user: { id: req.user.id, nickname: req.user.nickname, role: req.user.role }
    });
});

module.exports = router;
