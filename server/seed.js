// ============================================================
// seed.js  种子数据：一键灌入演示用的用户 / 作品 / 点赞 / 评论 / 音色分享。
// 幂等：检测到已存在种子（demo 用户）则跳过，避免重复；要重建请先 npm run reset。
// 所有作品音符与音色均为合法格式，可直接在前端播放与导入。
// ============================================================
const db = require('./db');
const bcrypt = require('bcryptjs');
const { makeDefaultPreset, genPresetId } = require('./lib/limits');

const SEED_MARK = 'demo';      // 用该账号是否存在判断是否已种子化
const STEP_MS = 500;           // 每个音符的起始间隔
const HOLD_MS = 420;           // 每个音符的持续时长（留 80ms 间隙）

// 由音符序列生成事件化音符
function buildNotes(seq) {
    return seq.map((note, i) => ({
        note,
        startMs: i * STEP_MS,
        endMs: i * STEP_MS + HOLD_MS
    }));
}

// 基于默认预设派生一个合法音色，tweak 只改明确字段
function buildTimbre(name, tweak) {
    const p = makeDefaultPreset();
    p.id = genPresetId();
    p.name = name;
    p.builtIn = false;
    if (tweak) tweak(p);
    return p;
}

function run() {
    if (db.prepare('SELECT id FROM users WHERE nickname = ?').get(SEED_MARK)) {
        console.log('检测到已存在种子数据，本次跳过。如需重建请先运行：npm run reset');
        return;
    }

    const base = Date.now();

    db.transaction(() => {
        // ---------- 用户 ----------
        const userDefs = [
            { nickname: 'admin', password: 'admin123', role: 'admin' },
            { nickname: 'demo', password: 'demo123', role: 'member' },
            { nickname: '小林', password: '123456', role: 'member' },
            { nickname: '阿星', password: '123456', role: 'member' },
            { nickname: '音音', password: '123456', role: 'member' }
        ];
        const uid = {};
        const insertUser = db.prepare(
            'INSERT INTO users (nickname, password_hash, role, created_at) VALUES (?, ?, ?, ?)'
        );
        userDefs.forEach((u, i) => {
            const info = insertUser.run(
                u.nickname, bcrypt.hashSync(u.password, 10),
                u.role || 'member', base - 400000 + i * 1000
            );
            uid[u.nickname] = info.lastInsertRowid;
        });

        // ---------- 音色（作品内嵌） ----------
        const timbres = {
            warm: buildTimbre('温暖三角', p => { p.fx.reverbWet = 0.3; }),
            airy: buildTimbre('空灵铺底', p => {
                p.osc.wave = 'sine';
                p.fx.chorusWet = 0.4;
                p.fx.reverbSize = 0.8;
                p.fx.reverbWet = 0.5;
            }),
            bright: buildTimbre('明亮方波', p => {
                p.osc.wave = 'square';
                p.volume = -18;
            }),
            soft: buildTimbre('柔和锯齿', p => {
                p.osc.wave = 'sawtooth';
                p.fx.reverbWet = 0.4;
            }),
            plain: buildTimbre('默认三角波')
        };

        // ---------- 作品 ----------
        const workDefs = [
            {
                id: 'seed-work-1', author: 'demo', title: '七音音阶',
                seq: ['do', 're', 'mi', 'fa', 'sol', 'la', 'si'], timbre: timbres.warm
            },
            {
                id: 'seed-work-2', author: '小林', title: '小星星',
                seq: ['do', 'do', 'sol', 'sol', 'la', 'la', 'sol'], timbre: timbres.airy
            },
            {
                id: 'seed-work-3', author: '阿星', title: '上行琶音',
                seq: ['do', 'mi', 'sol', 'mi', 'do'], timbre: timbres.bright
            },
            {
                id: 'seed-work-4', author: '音音', title: '回声练习',
                seq: ['sol', 'mi', 'do', 'mi', 'sol'], timbre: timbres.soft
            },
            {
                id: 'seed-work-5', author: 'demo', title: '欢乐片段',
                seq: ['mi', 'mi', 'fa', 'sol', 'sol', 'fa', 'mi', 're'], timbre: timbres.plain
            }
        ];

        const insertWork = db.prepare(`
            INSERT INTO works
                (id, author_id, title, duration_ms, note_count, notes_json, timbre_json,
                 visual_theme, format_version, like_count, comment_count, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, 'default', 1, 0, 0, ?)`);

        workDefs.forEach((w, i) => {
            const notes = buildNotes(w.seq);
            const durationMs = notes[notes.length - 1].endMs;
            insertWork.run(
                w.id, uid[w.author], w.title, durationMs, notes.length,
                JSON.stringify(notes), JSON.stringify(w.timbre),
                base - i * 90000
            );
        });

        // ---------- 点赞（制造热度差异） ----------
        const insertLike = db.prepare(
            'INSERT OR IGNORE INTO likes (user_id, work_id, created_at) VALUES (?, ?, ?)'
        );
        const likeDefs = [
            ['seed-work-1', ['小林', '阿星', '音音']],
            ['seed-work-2', ['demo', '阿星', '音音']],
            ['seed-work-3', ['demo', '小林']],
            ['seed-work-4', ['阿星']]
        ];
        likeDefs.forEach(([workId, names], k) => {
            names.forEach((name, j) => insertLike.run(uid[name], workId, base + j * 1000 + k));
        });

        // ---------- 评论（纯文本） ----------
        const insertComment = db.prepare(
            'INSERT INTO comments (work_id, user_id, content, created_at) VALUES (?, ?, ?, ?)'
        );
        const commentDefs = [
            ['seed-work-1', '小林', '音阶很标准，适合新手练手'],
            ['seed-work-2', '音音', '像小时候的音乐盒，很治愈'],
            ['seed-work-2', '阿星', '最后一个 sol 收得很稳'],
            ['seed-work-3', 'demo', '琶音颗粒感不错，干净利落'],
            ['seed-work-5', '小林', '节奏轻快，听着就开心']
        ];
        commentDefs.forEach(([workId, name, content], j) => {
            insertComment.run(workId, uid[name], content, base + j * 2000);
        });

        // ---------- 音色分享（为第④步预热） ----------
        const insertShare = db.prepare(
            'INSERT INTO timbre_shares (id, author_id, name, preset_json, created_at) VALUES (?, ?, ?, ?, ?)'
        );
        insertShare.run('seed-timbre-1', uid['阿星'], '空灵铺底', JSON.stringify(timbres.airy), base);
        insertShare.run('seed-timbre-2', uid['小林'], '温暖三角', JSON.stringify(timbres.warm), base + 1000);

        // ---------- 重算冗余计数，保证与点赞/评论表严格一致 ----------
        db.exec(`
            UPDATE works SET
                like_count = (SELECT COUNT(*) FROM likes WHERE likes.work_id = works.id),
                comment_count = (SELECT COUNT(*) FROM comments WHERE comments.work_id = works.id);
        `);
    })();

    const userCount = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
    const workCount = db.prepare('SELECT COUNT(*) AS c FROM works').get().c;
    console.log('种子数据写入完成：用户 ' + userCount + ' 个，作品 ' + workCount + ' 件。');
    console.log('管理员：admin / admin123；演示账号：demo / demo123；其余账号密码均为 123456');
}

run();
