// ============================================================
// SQLite 连接（单例）。开启外键与 WAL，启动时自动建表。
// ============================================================
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const config = require('./config');

// 确保数据目录存在
const dataDir = path.dirname(config.PATHS.DB_FILE);
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });

const db = new Database(config.PATHS.DB_FILE);

db.pragma('journal_mode = WAL');    // 并发读写更稳
db.pragma('foreign_keys = ON');    // 让 ON DELETE CASCADE 生效

// 启动时执行建表脚本（IF NOT EXISTS，可重复执行）
const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
db.exec(schema);

// 轻量迁移：为旧库的 users 补充 role 列（新库建表时已带，会自动跳过）
function migrate() {
    const cols = db.prepare('PRAGMA table_info(users)').all().map(c => c.name);
    if (cols.indexOf('role') < 0) {
        db.exec("ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'member'");
    }
}
migrate();

module.exports = db;
