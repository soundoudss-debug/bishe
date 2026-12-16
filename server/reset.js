// ============================================================
// reset.js  数据库重置：删除 SQLite 文件（含 WAL 临时文件）后重建空表。
// 用法：npm run reset            仅重置为空库
//      npm run reset -- --seed  重置后自动灌入种子数据
// 注意：服务正在运行时文件会被占用，请先停掉服务再执行。
// ============================================================
const fs = require('fs');
const config = require('./config');

const dbPath = config.PATHS.DB_FILE;
const sideFiles = [dbPath + '-shm', dbPath + '-wal'];

function removeFile(f) {
    try {
        fs.unlinkSync(f);
        return true;
    } catch (e) {
        if (e.code === 'ENOENT') return false;   // 文件本就不存在，忽略
        throw e;
    }
}

function run() {
    // 关闭本进程持有的连接，解除对文件的占用
    const db = require('./db');
    db.close();
    delete require.cache[require.resolve('./db')];

    try {
        removeFile(dbPath);
        sideFiles.forEach(removeFile);
    } catch (e) {
        console.error('删除数据库失败：' + e.message);
        console.error('文件可能被正在运行的社区服务占用，请先停止服务（关闭 node 窗口或按 Ctrl+C）后重试。');
        process.exit(1);
    }

    console.log('旧数据库已删除，正在建立空表…');
    require('./db');    // 重新连接并自动建表

    const args = process.argv.slice(2);
    if (args.indexOf('--seed') >= 0 || args.indexOf('seed') >= 0) {
        delete require.cache[require.resolve('./seed')];
        require('./seed');
    } else {
        console.log('重置完成，当前为空库。需要演示数据可运行：npm run seed');
    }
}

run();
