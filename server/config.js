// ============================================================
// 集中配置：本地给安全默认值，部署到服务器时用环境变量覆盖。
// ============================================================
const path = require('path');

const ROOT = path.join(__dirname, '..');

module.exports = {
    PORT: Number(process.env.PORT) || 3000,
    HOST: process.env.HOST || '127.0.0.1',

    // 本地默认密钥仅用于开发；上线必须通过环境变量 JWT_SECRET 换成强密钥
    JWT_SECRET: process.env.JWT_SECRET || 'dev-only-seal-change-in-production',
    JWT_EXPIRES_IN: '7d',

    // 分离调试时允许的前端来源；同源访问（3000 端口）不触发跨域
    CORS_ORIGINS: [
        'http://127.0.0.1:8000',
        'http://localhost:8000',
        'http://127.0.0.1:3000',
        'http://localhost:3000'
    ],

    LIMITS: {
        bodySize: '1mb',
        maxNotes: 2000,          // 单作品音符数上限
        maxDurationMs: 300000,   // 时长上限 5 分钟
        titleMax: 40,
        commentMax: 200,
        nicknameMin: 2,
        nicknameMax: 16,
        passwordMin: 6,
        passwordMax: 32
    },

    PATHS: {
        ROOT,
        DB_FILE: path.join(__dirname, 'data', 'app.db'),
        PROJECT_DIR: path.join(ROOT, 'project'),
        ASSETS_DIR: path.join(ROOT, 'assets')
    }
};
