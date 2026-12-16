// ============================================================
// Express 入口：API（/api）+ 同源静态托管（前端保持纯静态，不改代码）
// ============================================================
const express = require('express');
const rateLimit = require('express-rate-limit');
const cors = require('cors');

const config = require('./config');
const { notFound, errorHandler } = require('./middleware/error');

// 启动即连接数据库并自动建表
require('./db');

const app = express();
app.set('trust proxy', 1);

// 跨域：仅放行白名单来源；同源访问不触发
app.use(cors({
    origin(origin, cb) {
        if (!origin || config.CORS_ORIGINS.indexOf(origin) >= 0) cb(null, true);
        else cb(null, false);
    },
    allowedHeaders: ['Content-Type', 'Authorization']
}));

// 解析 JSON 请求体（含大小上限）
app.use(express.json({ limit: config.LIMITS.bodySize }));

// 全局限流：每 IP 每分钟 120 次
app.use('/api', rateLimit({
    windowMs: 60 * 1000,
    max: 120,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: '请求过于频繁，请稍后再试' }
}));

// 认证接口更严格：每 IP 10 分钟 10 次，防暴力破解与刷注册
const authLimiter = rateLimit({
    windowMs: 10 * 60 * 1000,
    max: 10,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: '尝试次数过多，请 10 分钟后再试' }
});

// 业务路由
app.use('/api/auth', authLimiter, require('./routes/auth'));
app.use('/api/works', require('./routes/works'));
app.use('/api/timbres', require('./routes/timbres'));

// API 404 与统一错误处理
app.use('/api', notFound);
app.use(errorHandler);

// 同源静态托管：只暴露 project 与 assets，不暴露 server 内部文件（.env/数据库等）
app.use('/project', express.static(config.PATHS.PROJECT_DIR, { extensions: ['html'] }));
app.use('/assets', express.static(config.PATHS.ASSETS_DIR));
app.get('/', (req, res) => res.redirect('/project/index.html'));

app.listen(config.PORT, config.HOST, () => {
    console.log('社区服务已启动：');
    console.log('  页面：http://' + config.HOST + ':' + config.PORT + '/project/index.html');
    console.log('  接口：http://' + config.HOST + ':' + config.PORT + '/api');
});
