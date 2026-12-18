// ============================================================
// 24-community.js  社区页：登录注册 / 作品流 / 详情 / 点赞 / 评论 / 发布
// 复用 ApiClient（网络）、WorksStore（本地库）、normalizeWork（清洗）。
// 所有用户文本用 textContent 渲染，不使用 innerHTML 拼接。
// ============================================================
(function () {
    const authEl = document.getElementById('cm-auth');
    const contentEl = document.getElementById('cm-content');
    const msgEl = document.getElementById('cm-message');

    // 局部状态
    let view = 'list';                 // list | detail | publish
    let sort = 'latest';              // latest | hot
    let items = [];
    let page = 1;
    let total = 0;
    let hasMore = false;
    let loading = false;
    let detail = null;
    let msgTimer = null;

    // 音色广场状态
    let feed = 'works';                 // works | timbres
    let timbreItems = [];
    let timbrePage = 1;
    let timbreTotal = 0;
    let timbreHasMore = false;
    let timbreLoaded = false;

    // 试听：独立链路，不碰主音色；规格化的 1-7 音（Do-Si）
    const PREVIEW_NOTES = ['do', 're', 'mi', 'fa', 'sol', 'la', 'si'];
    const PREVIEW_DUR = 0.4;          // 每个音固定时长（秒），所有音色统一规格
    const PREVIEW_FADE = 0.1;         // 拨弦停音的增益淡出（秒）
    let preview = null;               // 独立试听链对象
    let previewCache = {};            // timbreId -> 已清洗的完整 preset

    // ---------- 工具 ----------
    function el(tag, cls, text) {
        const e = document.createElement(tag);
        if (cls) e.className = cls;
        if (text !== undefined) e.textContent = text;
        return e;
    }
    function fmtDuration(ms) {
        const t = Math.max(0, ms / 1000);
        const m = Math.floor(t / 60);
        const s = Math.floor(t % 60);
        return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
    }
    function toast(text, isError) {
        msgEl.textContent = text;
        msgEl.classList.toggle('error', !!isError);
        msgEl.classList.add('show');
        clearTimeout(msgTimer);
        msgTimer = setTimeout(() => msgEl.classList.remove('show'), 2600);
    }

    // ---------- 顶部：登录 / 用户信息 ----------
    function renderAuth() {
        authEl.innerHTML = '';
        const user = ApiClient.getUser();

        if (user) {
            const info = el('div', 'cm-user');
            info.appendChild(el('span', 'cm-user-name', user.nickname));
            const pubBtn = el('button', 'cm-mini primary', '发布作品');
            pubBtn.addEventListener('click', openPublish);
            const logoutBtn = el('button', 'cm-mini', '退出');
            logoutBtn.addEventListener('click', () => {
                ApiClient.clearSession();
                toast('已退出登录');
                if (view === 'publish') {
                    showList();
                } else if (view === 'detail' && detail) {
                    openDetail(detail.work.id);   // 未登录重新渲染，移除删除按钮
                }
                renderAuth();
            });
            authEl.appendChild(info);
            authEl.appendChild(pubBtn);
            authEl.appendChild(logoutBtn);
            return;
        }

        const wrap = el('div', 'cm-login');
        const tabs = el('div', 'cm-login-tabs');
        const loginTab = el('button', 'cm-ltab active', '登录');
        const regTab = el('button', 'cm-ltab', '注册');
        tabs.appendChild(loginTab);
        tabs.appendChild(regTab);

        const nickInput = el('input', 'cm-input');
        nickInput.placeholder = '昵称';
        nickInput.maxLength = 16;
        const passInput = el('input', 'cm-input');
        passInput.type = 'password';
        passInput.placeholder = '密码';
        const formMsg = el('div', 'cm-form-msg');
        const submitBtn = el('button', 'cm-mini primary', '登录');

        let authMode = 'login';
        function setAuthMode(m) {
            authMode = m;
            loginTab.classList.toggle('active', m === 'login');
            regTab.classList.toggle('active', m === 'register');
            submitBtn.textContent = m === 'login' ? '登录' : '注册';
            formMsg.textContent = '';
        }
        loginTab.addEventListener('click', () => setAuthMode('login'));
        regTab.addEventListener('click', () => setAuthMode('register'));

        async function submit() {
            const nickname = nickInput.value.trim();
            const password = passInput.value;
            if (!nickname || !password) {
                formMsg.textContent = '请填写昵称和密码';
                return;
            }
            submitBtn.disabled = true;
            try {
                const path = authMode === 'login' ? '/auth/login' : '/auth/register';
                const data = await ApiClient.post(path, { nickname, password });
                ApiClient.setSession(data.token, data.user);
                toast(authMode === 'login' ? '登录成功' : '注册成功，已自动登录');
                renderAuth();
            } catch (e) {
                formMsg.textContent = e.message;
            } finally {
                submitBtn.disabled = false;
            }
        }
        submitBtn.addEventListener('click', submit);
        passInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') submit();
        });

        wrap.appendChild(tabs);
        wrap.appendChild(nickInput);
        wrap.appendChild(passInput);
        wrap.appendChild(formMsg);
        wrap.appendChild(submitBtn);
        authEl.appendChild(wrap);
    }

    // ---------- 作品列表 ----------
    async function loadList(reset) {
        if (reset) { page = 1; items = []; }
        loading = true;
        try {
            const data = await ApiClient.get(
                '/works?sort=' + sort + '&page=' + page + '&pageSize=8'
            );
            total = data.total;
            hasMore = data.hasMore;
            items = reset ? data.items : items.concat(data.items);
            renderList();
        } catch (e) {
            toast(e.message, true);
        }
        loading = false;
    }

    function renderList() {
        contentEl.innerHTML = '';

        // 顶层切换：作品流 / 音色广场
        const feedBar = el('div', 'cm-feed');
        const worksFeedBtn = el('button', 'cm-feed-btn', '作品');
        const timbreFeedBtn = el('button', 'cm-feed-btn', '音色广场');
        worksFeedBtn.classList.toggle('active', feed === 'works');
        timbreFeedBtn.classList.toggle('active', feed === 'timbres');
        worksFeedBtn.addEventListener('click', () => { feed = 'works'; renderList(); });
        timbreFeedBtn.addEventListener('click', switchTimbreFeed);
        feedBar.appendChild(worksFeedBtn);
        feedBar.appendChild(timbreFeedBtn);
        contentEl.appendChild(feedBar);

        if (feed === 'timbres') { renderTimbreList(); return; }

        const sortBar = el('div', 'cm-sort');
        const latest = el('button', 'cm-sort-btn', '最新');
        const hot = el('button', 'cm-sort-btn', '最热');
        latest.classList.toggle('active', sort === 'latest');
        hot.classList.toggle('active', sort === 'hot');
        latest.addEventListener('click', () => { sort = 'latest'; loadList(true); });
        hot.addEventListener('click', () => { sort = 'hot'; loadList(true); });
        sortBar.appendChild(latest);
        sortBar.appendChild(hot);
        contentEl.appendChild(sortBar);

        if (!items.length) {
            contentEl.appendChild(el('div', 'cm-empty', '还没有作品，成为第一个发布的人'));
            return;
        }

        const list = el('div', 'cm-list');
        items.forEach(item => list.appendChild(mkListItem(item)));
        contentEl.appendChild(list);

        if (hasMore) {
            const more = el('button', 'cm-more', '加载更多');
            more.addEventListener('click', () => { page++; loadList(false); });
            contentEl.appendChild(more);
        }
    }

    function mkListItem(item) {
        const row = el('div', 'cm-item');
        const main = el('div', 'cm-item-main');
        const title = el('div', 'cm-item-title', item.title);
        title.addEventListener('click', () => openDetail(item.id));
        main.appendChild(title);
        main.appendChild(el('div', 'cm-item-meta',
            item.authorName + ' · ' + fmtDuration(item.durationMs) + ' · ' + item.noteCount + ' 音'));

        const stats = el('div', 'cm-item-stats');
        const like = el('span', 'cm-stat', '赞 ' + item.likeCount);
        const comment = el('span', 'cm-stat', '评 ' + item.commentCount);
        like.addEventListener('click', () => openDetail(item.id));
        comment.addEventListener('click', () => openDetail(item.id));
        stats.appendChild(like);
        stats.appendChild(comment);

        row.appendChild(main);
        row.appendChild(stats);
        return row;
    }

    // ---------- 音色广场 ----------
    function switchTimbreFeed() {
        feed = 'timbres';
        renderList();
        if (!timbreLoaded) loadTimbreList(true);
    }

    async function loadTimbreList(reset) {
        if (reset) { timbrePage = 1; timbreItems = []; }
        try {
            const d = await ApiClient.get('/timbres?page=' + timbrePage + '&pageSize=8');
            timbreTotal = d.total;
            timbreHasMore = d.hasMore;
            timbreItems = reset ? d.items : timbreItems.concat(d.items);
            timbreLoaded = true;
            if (feed === 'timbres') renderList();
        } catch (e) {
            toast(e.message, true);
        }
    }

    function renderTimbreList() {
        if (!timbreLoaded) {
            contentEl.appendChild(el('div', 'cm-loading', '加载中…'));
            loadTimbreList(true);
            return;
        }
        if (!timbreItems.length) {
            contentEl.appendChild(el('div', 'cm-empty',
                '还没有分享的音色，去音色调参面板点「分享到社区」'));
            return;
        }
        const list = el('div', 'cm-list');
        timbreItems.forEach(t => {
            const row = el('div', 'cm-item');
            const main = el('div', 'cm-item-main');
            main.appendChild(el('div', 'cm-item-title', t.name));
            main.appendChild(el('div', 'cm-item-meta',
                t.authorName + ' 分享 · ' + new Date(t.createdAt).toLocaleDateString()));
            const stats = el('div', 'cm-item-stats');
            const copyBtn = el('button', 'cm-mini primary', '复制到我的音色');
            copyBtn.addEventListener('click', () => copyTimbre(t.id, copyBtn));
            stats.appendChild(copyBtn);
            row.appendChild(main);
            row.appendChild(stats);

            // 规格化试听：7 个等宽按钮，1-7 对应 Do-Re-Mi-Fa-Sol-La-Si
            const previewRow = el('div', 'cm-preview');
            PREVIEW_NOTES.forEach((noteKey, i) => {
                const keyBtn = el('button', 'cm-preview-key', String(i + 1));
                keyBtn.title = NOTE_STYLES[noteKey].text + ' · ' + NOTE_STYLES[noteKey].pitch;
                keyBtn.addEventListener('click', () => previewNote(t.id, noteKey, keyBtn));
                previewRow.appendChild(keyBtn);
            });
            row.appendChild(previewRow);

            list.appendChild(row);
        });
        contentEl.appendChild(list);

        if (timbreHasMore) {
            const more = el('button', 'cm-more', '加载更多');
            more.addEventListener('click', () => { timbrePage++; loadTimbreList(false); });
            contentEl.appendChild(more);
        }
    }

    async function copyTimbre(id, btn) {
        btn.disabled = true;
        try {
            const count = await PresetStore.count();
            if (count >= MAX_USER_PRESETS) {
                toast('我的音色已达上限（' + MAX_USER_PRESETS + '），请先删除一些', true);
                btn.disabled = false;
                return;
            }
            const d = await ApiClient.get('/timbres/' + id);
            const preset = d.preset;
            preset.id = genPresetId();      // 生成独立本地副本，可重复复制
            preset.builtIn = false;
            await PresetStore.put(preset);
            toast('已复制到我的音色，可在调参面板查看');
        } catch (e) {
            toast(e.message, true);
            btn.disabled = false;
        }
    }

    // ---------- 独立试听引擎（与主音色完全隔离，不修改全局 synth/audioChain） ----------
    // 结构与主链一致：limiter + voiceGain + filter + 四个并行效果 + 可重建 engine。
    function createPreviewEngine(p, dest) {
        const adsr = {
            attack: p.env.attack, decay: p.env.decay,
            sustain: p.env.sustain, release: p.env.release
        };
        let eng;
        if (p.engine === 'wave') {
            eng = window.WaveSynth.create(p);
        } else if (p.engine === 'mono') {
            eng = new Tone.MonoSynth({
                oscillator: { type: 'fat' + p.osc.wave, count: p.osc.layers, spread: p.osc.spread },
                envelope: adsr,
                filter: { type: p.filt.type, Q: p.filt.q },
                filterEnvelope: {
                    attack: p.filt.fAttack, decay: p.filt.fDecay,
                    sustain: p.filt.fSustain, release: p.filt.fRelease,
                    baseFrequency: p.filt.fBase, octaves: p.filt.fOctaves
                }
            });
        } else if (p.engine === 'fm') {
            eng = new Tone.FMSynth({
                harmonicity: p.osc.harmonicity,
                modulationIndex: p.osc.modIndex,
                envelope: adsr
            });
        } else if (p.engine === 'pluck') {
            eng = new Tone.PluckSynth({
                attackNoise: p.osc.attackNoise,
                dampening: p.osc.dampening,
                resonance: p.osc.resonance
            });
        } else {
            eng = new Tone.Synth({
                oscillator: { type: p.osc.wave },
                envelope: adsr
            });
        }
        eng.connect(dest);
        return eng;
    }

    function buildPreviewChain() {
        const limiter = new Tone.Limiter(-1).toDestination();
        const voiceGain = new Tone.Gain(1);
        const filter = new Tone.Filter();

        const delay = new Tone.FeedbackDelay(0.25, 0.3);
        const delaySend = new Tone.Gain(0);
        const chorus = new Tone.Chorus(1.5, 3.5, 0.7);
        const chorusSend = new Tone.Gain(0);
        const distortion = new Tone.Distortion(0);
        const distSend = new Tone.Gain(0);
        const reverb = new Tone.Freeverb();
        const reverbSend = new Tone.Gain(0);

        voiceGain.connect(filter);
        filter.connect(limiter);                          // 干声
        filter.connect(delaySend); delaySend.connect(delay); delay.wet = 1; delay.connect(limiter);
        filter.connect(chorusSend); chorusSend.connect(chorus); chorus.wet = 1; chorus.start(); chorus.connect(limiter);
        filter.connect(distSend); distSend.connect(distortion); distortion.wet = 1; distortion.connect(limiter);
        filter.connect(reverbSend); reverbSend.connect(reverb); reverb.wet = 1; reverb.connect(limiter);

        preview = {
            limiter, voiceGain, filter,
            delay, delaySend, chorus, chorusSend,
            distortion, distSend, reverb, reverbSend,
            engine: null, engineName: null
        };
    }

    // 把 preset 应用到独立链；引擎类型变化才重建，其余只改参数。
    function applyPreviewPreset(p) {
        if (!preview) buildPreviewChain();

        if (preview.engine && preview.engineName !== p.engine) {
            try { preview.engine.dispose(); } catch (e) {}
            preview.engine = null;
        }
        if (!preview.engine) {
            preview.engineName = p.engine;
            preview.engine = createPreviewEngine(p, preview.voiceGain);
        }

        const eng = preview.engine;
        const adsr = {
            attack: p.env.attack, decay: p.env.decay,
            sustain: p.env.sustain, release: p.env.release
        };
        if (p.engine === 'wave') {
            eng.set(p);
        } else if (p.engine === 'mono') {
            eng.set({
                oscillator: { type: 'fat' + p.osc.wave, count: p.osc.layers, spread: p.osc.spread },
                envelope: adsr,
                filter: { type: p.filt.type, Q: p.filt.q },
                filterEnvelope: {
                    attack: p.filt.fAttack, decay: p.filt.fDecay,
                    sustain: p.filt.fSustain, release: p.filt.fRelease,
                    baseFrequency: p.filt.fBase, octaves: p.filt.fOctaves
                }
            });
        } else if (p.engine === 'fm') {
            eng.set({
                harmonicity: p.osc.harmonicity,
                modulationIndex: p.osc.modIndex,
                envelope: adsr
            });
        } else if (p.engine === 'pluck') {
            eng.set({
                attackNoise: p.osc.attackNoise,
                dampening: p.osc.dampening,
                resonance: p.osc.resonance
            });
        } else {
            eng.set({ oscillator: { type: p.osc.wave }, envelope: adsr });
        }
        eng.volume.value = p.volume;

        if (p.engine === 'wave') {
            // wave 自带滤波，外部共用滤波打开，避免双重滤波
            preview.filter.set({ type: 'lowpass', frequency: 18000, Q: 0.7 });
        } else {
            preview.filter.set({ type: p.filt.type, frequency: p.filt.cutoff, Q: p.filt.q });
        }
        preview.delay.set({ delayTime: p.fx.delayTime, feedback: p.fx.delayFeedback });
        preview.delaySend.gain.value = p.fx.delayWet;
        preview.chorus.set({ frequency: p.fx.chorusFreq, depth: p.fx.chorusDepth });
        preview.chorusSend.gain.value = p.fx.chorusWet;
        preview.distortion.set({ distortion: p.fx.distortion });
        preview.distSend.gain.value = p.fx.distortionWet;
        preview.reverb.set({ roomSize: p.fx.reverbSize });
        preview.reverbSend.gain.value = p.fx.reverbWet;
    }

    // 规格化发一个音；拨弦无可靠 release，用 voiceGain 淡出停音。
    function previewTrigger(p, noteKey, when) {
        let pitch = NOTE_STYLES[noteKey].pitch;
        // 与主链 shiftNoteName 一致：贝斯等预设的整体八度偏移也要在试听生效
        if (p.octaveShift) {
            pitch = Tone.Frequency(pitch).transpose(12 * p.octaveShift).toNote();
        }
        // 每次试听先恢复共享增益，避免上一个 pluck 淡出到 0 后后续音色无声。
        const vg = preview.voiceGain.gain;
        vg.cancelScheduledValues(when);
        vg.setValueAtTime(1, when);
        if (p.engine === 'pluck') {
            preview.engine.triggerAttack(pitch, when);
            vg.setValueAtTime(1, when + PREVIEW_DUR);
            vg.linearRampToValueAtTime(0, when + PREVIEW_DUR + PREVIEW_FADE);
        } else {
            preview.engine.triggerAttackRelease(pitch, PREVIEW_DUR, when);
        }
    }

    // 点击试听按钮：确保音频上下文运行，懒加载完整 preset 后发声。
    async function previewNote(timbreId, noteKey, btn) {
        try {
            await Tone.start();                       // 点击是用户手势，可恢复 AudioContext
            if (!previewCache[timbreId]) {
                const d = await ApiClient.get('/timbres/' + timbreId);
                previewCache[timbreId] = sanitizePreset(d.preset);
            }
            const p = previewCache[timbreId];
            applyPreviewPreset(p);
            previewTrigger(p, noteKey, Tone.now() + 0.03);

            btn.classList.add('sounding');
            setTimeout(() => btn.classList.remove('sounding'), 220);
        } catch (e) {
            toast(e.message, true);
        }
    }

    // ---------- 详情 ----------
    async function openDetail(id) {
        view = 'detail';
        contentEl.innerHTML = '';
        contentEl.appendChild(el('div', 'cm-loading', '加载中…'));
        try {
            detail = await ApiClient.get('/works/' + id);
            renderDetail();
        } catch (e) {
            toast(e.message, true);
            showList();
        }
    }

    function renderDetail() {
        contentEl.innerHTML = '';
        const back = el('button', 'cm-back', '‹ 返回列表');
        back.addEventListener('click', showList);
        contentEl.appendChild(back);

        const w = detail.work;
        const head = el('div', 'cm-detail-head');
        head.appendChild(el('div', 'cm-detail-title', w.title));
        head.appendChild(el('div', 'cm-detail-meta',
            detail.author.nickname + ' · ' + fmtDuration(w.durationMs) + ' · ' +
            w.notes.length + ' 音 · ' + new Date(w.createdAt).toLocaleString()));
        contentEl.appendChild(head);

        const ops = el('div', 'cm-detail-ops');
        const likeBtn = el('button', 'cm-mini',
            (detail.liked ? '已赞 ' : '点赞 ') + detail.likeCount);
        likeBtn.classList.toggle('primary', detail.liked);
        likeBtn.addEventListener('click', toggleLike);
        const importBtn = el('button', 'cm-mini', '导入到我的作品');
        importBtn.addEventListener('click', importToMine);
        ops.appendChild(likeBtn);
        ops.appendChild(importBtn);

        const me = ApiClient.getUser();
        if (me && (me.role === 'admin' || me.id === detail.author.id)) {
            const delBtn = el('button', 'cm-mini danger', '删除作品');
            delBtn.addEventListener('click', deleteWork);
            ops.appendChild(delBtn);
        }
        contentEl.appendChild(ops);

        renderComments();
    }

    async function deleteWork() {
        if (!window.confirm('确定删除这件作品吗？删除后无法恢复。')) return;
        try {
            await ApiClient.del('/works/' + detail.work.id);
            toast('作品已删除');
            detail = null;
            view = 'list';
            loadList(true);
        } catch (e) {
            toast(e.message, true);
        }
    }

    async function deleteComment(commentId, btn) {
        if (!window.confirm('确定删除这条评论吗？')) return;
        btn.disabled = true;
        try {
            await ApiClient.del('/works/' + detail.work.id + '/comments/' + commentId);
            openDetail(detail.work.id);
        } catch (e) {
            toast(e.message, true);
            btn.disabled = false;
        }
    }

    async function toggleLike() {
        if (!ApiClient.isLoggedIn()) {
            toast('请先登录再点赞', true);
            return;
        }
        try {
            const r = await ApiClient.post('/works/' + detail.work.id + '/like');
            detail.liked = r.liked;
            detail.likeCount = r.likeCount;
            renderDetail();
        } catch (e) {
            toast(e.message, true);
        }
    }

    async function importToMine() {
        try {
            const clean = normalizeWork(detail.work);
            await WorksStore.put(clean);
            toast('已导入本地作品库，可在创作模式查看');
        } catch (e) {
            toast('导入失败：' + e.message, true);
        }
    }

    // ---------- 评论 ----------
    async function renderComments() {
        const box = el('div', 'cm-comments');
        box.appendChild(el('div', 'cm-comments-title', '评论 ' + detail.commentCount));

        let comments = [];
        try {
            const d = await ApiClient.get('/works/' + detail.work.id + '/comments');
            comments = d.comments;
        } catch (e) {}

        if (!comments.length) {
            box.appendChild(el('div', 'cm-empty small', '还没有评论，来说点什么'));
        }
        const me = ApiClient.getUser();
        comments.forEach(c => {
            const cw = el('div', 'cm-comment');
            const cwHead = el('div', 'cm-comment-head');
            cwHead.appendChild(el('span', 'cm-comment-name', c.authorName));
            cwHead.appendChild(el('span', 'cm-comment-time',
                new Date(c.createdAt).toLocaleString()));
            if (me && (me.role === 'admin' || c.userId === me.id)) {
                const cdBtn = el('button', 'cm-comment-del', '删除');
                cdBtn.addEventListener('click', () => deleteComment(c.id, cdBtn));
                cwHead.appendChild(cdBtn);
            }
            cw.appendChild(cwHead);
            cw.appendChild(el('div', 'cm-comment-text', c.content));
            box.appendChild(cw);
        });

        if (ApiClient.isLoggedIn()) {
            const input = el('input', 'cm-input');
            input.placeholder = '写下评论…';
            input.maxLength = 200;
            const send = el('button', 'cm-mini primary', '发送');

            async function submitComment() {
                const content = input.value.trim();
                if (!content) return;
                send.disabled = true;
                try {
                    await ApiClient.post(
                        '/works/' + detail.work.id + '/comments',
                        { content }
                    );
                    openDetail(detail.work.id);
                } catch (e) {
                    toast(e.message, true);
                    send.disabled = false;
                }
            }
            send.addEventListener('click', submitComment);
            input.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') submitComment();
            });
            const row = el('div', 'cm-comment-form');
            row.appendChild(input);
            row.appendChild(send);
            box.appendChild(row);
        } else {
            box.appendChild(el('div', 'cm-empty small', '登录后可发表评论'));
        }
        contentEl.appendChild(box);
    }

    // ---------- 发布 ----------
    async function openPublish() {
        if (!ApiClient.isLoggedIn()) {
            toast('请先登录再发布', true);
            return;
        }
        view = 'publish';
        contentEl.innerHTML = '';
        const back = el('button', 'cm-back', '‹ 返回');
        back.addEventListener('click', showList);
        contentEl.appendChild(back);
        contentEl.appendChild(el('div', 'cm-publish-title', '选择本地作品发布'));

        let locals = [];
        try { locals = await WorksStore.getAll(); } catch (e) {}
        if (!locals.length) {
            contentEl.appendChild(el('div', 'cm-empty',
                '本地还没有作品，先去创作模式录制'));
            return;
        }

        const list = el('div', 'cm-list');
        locals.forEach(w => {
            const row = el('div', 'cm-item');
            const main = el('div', 'cm-item-main');
            main.appendChild(el('div', 'cm-item-title', w.title));
            main.appendChild(el('div', 'cm-item-meta',
                fmtDuration(w.durationMs) + ' · ' + w.notes.length + ' 音'));
            const btn = el('button', 'cm-mini primary', '发布');
            btn.addEventListener('click', () => doPublish(w, btn));
            const stats = el('div', 'cm-item-stats');
            stats.appendChild(btn);
            row.appendChild(main);
            row.appendChild(stats);
            list.appendChild(row);
        });
        contentEl.appendChild(list);
    }

    async function doPublish(work, btn) {
        btn.disabled = true;
        try {
            await ApiClient.post('/works', work);
            toast('已发布「' + work.title + '」');
            sort = 'latest';
            showList();
            loadList(true);
        } catch (e) {
            toast(e.message, true);
            btn.disabled = false;
        }
    }

    // ---------- 对外 ----------
    function showList() {
        view = 'list';
        renderList();
    }
    function initCommunity() {
        renderAuth();
        loadList(true);
    }
    function enterCommunity() {
        renderAuth();
        if (view !== 'detail') loadList(true);
    }

    window.Community = {
        init: initCommunity,
        enter: enterCommunity,
        openPublish
    };
})();
