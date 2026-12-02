// ========== START BUTTON (instrumented) ==========
window.__boot = [];
const bootLog = (m) => { window.__boot.push(String(m)); };

// 可靠打开摄像头：先枚举设备、优先选物理摄像头（排除虚拟摄像头），用 ideal 而非 exact
// 约束——多虚拟摄像头共存时，裸调用会卡在默认设备解析、exact 会报 OverconstrainedError。
async function openCamera() {
    const timeout = (ms) => new Promise((_, rej) =>
        setTimeout(() => rej(new Error('摄像头打开超时（' + ms + 'ms）')), ms));
    const task = (async () => {
        const devices = await navigator.mediaDevices.enumerateDevices();
        const cams = devices.filter(d => d.kind === 'videoinput');
        if (cams.length) {
            // 优先物理摄像头：标签含 Virtual/OBS/Idol/Webcast/虚拟 的都是虚拟设备，排到后面
            const physical = cams.find(d => !/virtual|obs|idol|webcast|虚拟/i.test(d.label)) || cams[0];
            try {
                return await navigator.mediaDevices.getUserMedia({
                    video: { deviceId: physical.deviceId, width: { ideal: 640 }, height: { ideal: 480 } },
                    audio: false
                });
            } catch (e) {
                console.warn('首选摄像头打开失败，回退默认设备：', e.name, e.message);
            }
        }
        return navigator.mediaDevices.getUserMedia({ video: true, audio: false });
    })();
    return Promise.race([task, timeout(15000)]);
}

document.getElementById('start-btn').addEventListener('click', async () => {
    bootLog('click fired');
    Tone.start().then(() => bootLog('tone ok')).catch(e => bootLog('tone err ' + e.message));
    try {
        bootLog('before getUserMedia');
        const stream = await openCamera();
        bootLog('got stream');
        videoEl.srcObject = stream;
        await videoEl.play();
        bootLog('video playing');

        synth = new Tone.Synth({
            oscillator: { type: 'triangle' },
            envelope: { attack: 0.08, decay: 0.3, sustain: 0.6, release: CONFIG.gesture.noteFadeOutMs / 1000 }
        });
        synth.volume.value = -14;
        const freeverb = new Tone.Freeverb({ roomSize: 0.5, wet: 0.2 }).toDestination();
        synth.connect(freeverb);
        synth.toDestination();

        // 内录目标：合成器的干声与混响并行送入 MediaStream（与扬声器听到的完全一致）
        // 录制的是应用内部生成的音乐，无需麦克风权限
        mediaDest = Tone.getContext().rawContext.createMediaStreamDestination();
        synth.connect(mediaDest);
        freeverb.connect(mediaDest);
        initRecorder();

        const hands = new Hands({
            locateFile: (file) => `https://unpkg.com/@mediapipe/hands/${file}`
        });
        hands.setOptions({
            maxNumHands: 1,
            modelComplexity: 1,
            minDetectionConfidence: CONFIG.gesture.detectionConfidence,
            minTrackingConfidence: CONFIG.gesture.trackingConfidence
        });
        hands.onResults(onResults);

        const sendFrame = async () => {
            if (videoEl.readyState >= 2) {
                try { await hands.send({ image: videoEl }); } catch (e) {}
            }
            requestAnimationFrame(sendFrame);
        };
        sendFrame();

        const startScreen = document.getElementById('start-screen');
        startScreen.style.opacity = '0';
        setTimeout(() => startScreen.style.display = 'none', 500);
        document.getElementById('video-container').classList.add('active');
        document.getElementById('hint').classList.add('active');
        document.getElementById('mode-tabs').classList.add('active');
        document.getElementById('gesture-demo').classList.add('active');
        document.getElementById('gesture-demo-label').classList.add('active');
        bootLog('ui shown');
    } catch (err) {
        bootLog('CATCH ' + err.name + ' ' + err.message);
        const s = document.getElementById('status');
        if (s) s.textContent = 'Boot error: ' + err.message;
    }
});

