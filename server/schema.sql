-- ============================================================
-- 社区数据库表结构（SQLite）。全部用 IF NOT EXISTS，可重复执行。
-- 时间统一存 Unix 毫秒；作品/音色 ID 沿用前端字符串 ID。
-- ============================================================

-- 用户：昵称唯一，密码存 bcrypt 哈希
CREATE TABLE IF NOT EXISTS users (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    nickname      TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role          TEXT NOT NULL DEFAULT 'member',
    created_at    INTEGER NOT NULL
);

-- 作品：音符与音色各存一份 JSON 文本
CREATE TABLE IF NOT EXISTS works (
    id             TEXT PRIMARY KEY,
    author_id      INTEGER NOT NULL,
    title          TEXT NOT NULL,
    duration_ms    INTEGER NOT NULL,
    note_count     INTEGER NOT NULL,
    notes_json     TEXT NOT NULL,
    timbre_json    TEXT NOT NULL,
    visual_theme   TEXT NOT NULL DEFAULT 'default',
    format_version INTEGER NOT NULL DEFAULT 1,
    like_count     INTEGER NOT NULL DEFAULT 0,
    comment_count  INTEGER NOT NULL DEFAULT 0,
    created_at     INTEGER NOT NULL,
    FOREIGN KEY (author_id) REFERENCES users(id)
);
CREATE INDEX IF NOT EXISTS idx_works_author  ON works(author_id);
CREATE INDEX IF NOT EXISTS idx_works_created ON works(created_at);
CREATE INDEX IF NOT EXISTS idx_works_likes   ON works(like_count);

-- 点赞：同一用户对同一作品唯一，防重复
CREATE TABLE IF NOT EXISTS likes (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id    INTEGER NOT NULL,
    work_id    TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    UNIQUE (user_id, work_id),
    FOREIGN KEY (user_id) REFERENCES users(id),
    FOREIGN KEY (work_id) REFERENCES works(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_likes_work ON likes(work_id);

-- 评论：纯文本，关联用户取昵称
CREATE TABLE IF NOT EXISTS comments (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    work_id    TEXT NOT NULL,
    user_id    INTEGER NOT NULL,
    content    TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id),
    FOREIGN KEY (work_id) REFERENCES works(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_comments_work ON comments(work_id);

-- 音色分享：存完整预设 JSON
CREATE TABLE IF NOT EXISTS timbre_shares (
    id          TEXT PRIMARY KEY,
    author_id   INTEGER NOT NULL,
    name        TEXT NOT NULL,
    preset_json TEXT NOT NULL,
    created_at  INTEGER NOT NULL,
    FOREIGN KEY (author_id) REFERENCES users(id)
);
CREATE INDEX IF NOT EXISTS idx_timbres_created ON timbre_shares(created_at);
