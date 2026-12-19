// ========== 全局参数配置 ==========
// 所有可调参数集中在这里，注释里写明"调大/调小会怎样"，改参数不用翻业务代码。
// 调试开关：默认关闭，仅当网址带 ?debug=1 时打开。
const DEBUG_ON = new URLSearchParams(location.search).get('debug') === '1';

const CONFIG = {
    // ----- 调试开关 -----
    debug: DEBUG_ON,         // true 时控制台打印每次停音原因和持续时间；通过 ?debug=1 开启
    // ----- 粒子球 / 画面参数 -----
    particleCount: 3000,      // 粒子数量：调大更密集但更吃性能，调小更流畅
    sphereRadius: 2,          // 粒子球初始半径
    shellThickness: 0.1,      // 粒子在球壳上的厚度分布
    floatAmplitude: 0.1,      // 粒子漂浮幅度：调大晃动更明显
    rotationSpeed: 0.001,     // 球的自转速度：调大转得更快
    particleSize: 0.02,       // 单颗粒子大小
    spreadAmount: 0.35,       // 奏音时球张开的幅度：调大张开更夸张
    smoothSpeed: 0.04,        // 画面平滑强度：调大变化更快更利落，调小更缓慢柔和

    // ----- 手势识别参数（新规则：Do五指 / Re拇指 / Mi食指 / Fa中指 / Sol无名指 / La小指 / Si拇指+食指，握拳复位）-----
    gesture: {
        // Do 五指张开
        openPalmFingerRatio: 1.05, // Do 四指距离比：指尖到腕需 > 指根×此值；调大要求手指更直更严格，调小更容易判 Do
        openPalmThumbRatio: 0.95,  // Do 拇指张开阈值（倍掌宽）：调大要求拇指张得更开
        // Re 单拇指、Si 拇指+食指共用的拇指外展阈值
        thumbOutWristRatio: 1.1,   // 拇指外展：拇指尖到腕需 > 拇指根×此值；调大 Re/Si 更严格
        thumbOutPalmRatio: 0.55,   // 拇指离掌宽比例：调大要求拇指离手掌更远
        thumbSeparateRatio: 0.6,   // 拇指与食指分离（倍掌宽）：调大更能区分握拳，调小握拳更易误判成 Re
        // Si（食指+拇指）专用拇指分离迟滞：进入 Si 要更外展，已判成 Si 后允许略收回，
        // 两阈值之间保持上一状态，避免 Mi 保持时拇指在临界区抖动被来回判成 Si/none。
        // 仅用于 Si，不影响 Do/Re 与握拳阈值。
        siThumbSepOn: 0.66,        // 进入 Si 的拇指-食指分离门槛（倍掌宽）：调大 Mi 越不易误判 Si
        siThumbSepOff: 0.52,       // 维持 Si 的分离门槛（低于 On 形成迟滞带）：调小 Si 越不易跳回 Mi
        // 食指独立阈值（Mi 单食指、Si 中的食指）+ 迟滞双门槛：On=收起→伸出，Off=伸出→收回，两值之间不翻转
        index: {
            wristOn: 1.02,         // 进入伸出的距离比门槛：调小更容易判伸出
            wristOff: 0.97,        // 收回的距离比门槛（低于 On 形成缓冲带）：调大更容易收回
            straightRatio: 1.15,   // 拉直度门槛：调小微弯也算伸出
            angleOn: 150,          // 进入伸出的关节角门槛
            angleOff: 135          // 收回的关节角门槛
        },
        // 中指独立阈值（Fa 单中指）
        middle: {
            wristOn: 1.02,
            wristOff: 0.97,
            straightRatio: 1.15,
            angleOn: 150,
            angleOff: 135
        },
        // 无名指独立阈值（Sol 单无名指，天生较弱，阈值更宽松）
        ring: {
            wristOn: 1.0,          // 进入伸出的距离比门槛：调小更容易判伸出
            wristOff: 0.95,        // 收回的距离比门槛（低于 On 形成缓冲带）：调大更容易收回
            straightRatio: 1.1,    // 拉直度门槛（比食指中指的 1.15 宽松）
            angleOn: 145,          // 进入伸出的关节角门槛
            angleOff: 130          // 收回的关节角门槛
        },
        // 小指独立阈值（La 单小指，最短最弱，最宽松）
        pinky: {
            wristOn: 0.98,
            wristOff: 0.92,
            straightRatio: 1.08,
            angleOn: 140,
            angleOff: 125
        },
        // 防抖确认帧数
        confirmFrames: 2,          // 音符/拳头需连续确认的帧数：调小反应更快（原3帧），若抖动可调回3
        invalidFrames: 5,          // 非法组合需连续确认的帧数：期间保持上一个音，调大更不易误停、但真正出错时停得慢
        // 音频看门狗：仅在"识别彻底失联"（onResults 不再回调）时兜底。正常按住时每帧心跳都会刷新它，不会触发
        holdTimeoutMs: 2200,       // 看门狗超时（2秒以上）：调大更宽容，调小失联时更快切断
        // 手离开画面宽限：手短暂丢失先不停，宽限内手回来则保持原音
        handLostGraceMs: 180,      // 宽限毫秒（150~200）：调大更容忍手短暂丢失，调小停得更快
        // 停音淡出：仅作为"默认预设"的 release 初始值来源。合成器由音色预设驱动后，
        // 实际释音以预设 envelope.release 为唯一来源，改这里不会影响已保存的预设
        noteFadeOutMs: 100,        // 毫秒（80~120），仅用于生成默认预设
        // MediaPipe 自身置信度
        detectionConfidence: 0.7,  // 检测置信度：调大更严格（可能漏检），调小更容易找到手
        trackingConfidence: 0.6,   // 跟踪置信度：调大跟踪更稳但可能丢手，调小更不容易丢
        // 警告红字延迟
        warningDelayMs: 700        // 无效姿势持续多少毫秒才弹红字：调大更不容易在弹奏过渡时闪红字
    },

    // ----- 节奏游戏判定/计分参数（节奏挑战子模式使用，不影响分步练习） -----
    rhythm: {
        // 新手宽松值（初版曾为 80/150ms）：摄像头确认帧 + 握拳复位链路延迟较大，
        // 实测偏难后放宽；后续若识别延迟改善或增加难度，可再调小。
        perfectMs: 120,            // |输入与目标时间差| ≤ 此值且音高正确 = Perfect
        goodMs: 220,               // ≤ 此值 = Good；超过该晚窗口仍未击中由系统判 Miss
        inputOffsetMs: 0,          // 输入时间校准（毫秒）：整体判定偏晚时调大做固定提前补偿；默认 0
        scorePerfect: 1000,        // 单个 Perfect 分数
        scoreGood: 600,            // 单个 Good 分数
        accuracyGoodWeight: 0.5,   // 准确率中 Good 的权重（Perfect=1，Miss=0）
        octaveCheck: true          // 是否校验空格音区与谱面八度（高音需切高音、中音需切回）
    }
};
