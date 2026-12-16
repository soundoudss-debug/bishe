// ============================================================
// 统一错误处理：返回友好 JSON，不向客户端泄露堆栈等内部细节。
// ============================================================
function notFound(req, res, next) {
    res.status(404).json({ error: '接口不存在' });
}

function errorHandler(err, req, res, next) {
    if (err && err.type === 'entity.too.large') {
        return res.status(413).json({ error: '提交内容过大' });
    }
    if (err && err.type === 'entity.parse.failed') {
        return res.status(400).json({ error: '请求数据格式不正确' });
    }
    console.error('[server error]', err);
    res.status(err.status || 500).json({
        error: err.clientMessage || '服务器开小差了，请稍后再试'
    });
}

module.exports = { notFound, errorHandler };
