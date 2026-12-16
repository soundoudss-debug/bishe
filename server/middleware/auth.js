// ============================================================
// 鉴权中间件：解析 Authorization 头部的 Bearer JWT。
// ============================================================
const jwt = require('jsonwebtoken');
const config = require('../config');

function parseToken(req) {
    const header = req.headers.authorization || '';
    return header.startsWith('Bearer ') ? header.slice(7).trim() : null;
}

// 必须登录：无有效令牌直接 401
function authRequired(req, res, next) {
    const token = parseToken(req);
    if (!token) return res.status(401).json({ error: '请先登录' });
    try {
        const payload = jwt.verify(token, config.JWT_SECRET);
        req.user = {
            id: Number(payload.sub),
            nickname: payload.nickname,
            role: payload.role || 'member'
        };
        next();
    } catch (e) {
        return res.status(401).json({ error: '登录已过期，请重新登录' });
    }
}

// 可选登录：有令牌就解析，没有也放行（详情页用来判断是否已点赞）
function authOptional(req, res, next) {
    const token = parseToken(req);
    if (token) {
        try {
            const payload = jwt.verify(token, config.JWT_SECRET);
            req.user = {
            id: Number(payload.sub),
            nickname: payload.nickname,
            role: payload.role || 'member'
        };
        } catch (e) {}
    }
    next();
}

module.exports = { authRequired, authOptional };
