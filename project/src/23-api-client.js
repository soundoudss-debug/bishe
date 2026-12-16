// ============================================================
// 23-api-client.js  社区接口客户端
// 同源（3000）走相对路径 /api；其它端口（如 8000 静态服务器）走绝对地址。
// 令牌与用户信息存 localStorage；只做网络封装，不碰任何音频/手势逻辑。
// ============================================================
const ApiClient = (function () {
    const TOKEN_KEY = 'gesture-music-token';
    const USER_KEY = 'gesture-music-user';

    function getApiBase() {
        // 由后端同源托管时端口为 3000，用相对路径；否则指向本地后端
        return (location.port === '3000') ? '/api' : 'http://127.0.0.1:3000/api';
    }
    const BASE = getApiBase();

    function getToken() {
        try { return localStorage.getItem(TOKEN_KEY); } catch (e) { return null; }
    }
    function setSession(token, user) {
        localStorage.setItem(TOKEN_KEY, token);
        localStorage.setItem(USER_KEY, JSON.stringify(user));
    }
    function clearSession() {
        localStorage.removeItem(TOKEN_KEY);
        localStorage.removeItem(USER_KEY);
    }
    function getUser() {
        try { return JSON.parse(localStorage.getItem(USER_KEY)); } catch (e) { return null; }
    }

    async function request(method, path, body) {
        const headers = { 'Content-Type': 'application/json' };
        const token = getToken();
        if (token) headers.Authorization = 'Bearer ' + token;

        let resp;
        try {
            resp = await fetch(BASE + path, {
                method,
                headers,
                body: body === undefined ? undefined : JSON.stringify(body)
            });
        } catch (e) {
            throw new Error('无法连接服务器，请确认后端已启动');
        }

        let data = null;
        try { data = await resp.json(); } catch (e) {}

        if (!resp.ok) {
            const err = new Error((data && data.error) || '请求失败');
            err.status = resp.status;
            throw err;
        }
        return data;
    }

    return {
        get: (p) => request('GET', p),
        post: (p, b) => request('POST', p, b),
        del: (p) => request('DELETE', p),
        getToken, setSession, clearSession, getUser,
        isLoggedIn: () => !!getToken()
    };
})();
