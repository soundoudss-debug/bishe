// ========== 节奏游戏·谱面数据（第一阶段：单音旋律） ==========
// 与 11-learn.js 的分步练习 SONGS 完全独立：
//   - 练习模式仍使用 SONGS（只有音名/八度，没有节奏）；
//   - 节奏模式使用 RHYTHM_CHARTS，每个音都有明确的开始拍与持续拍。
// 拍数均以“歌曲自身的拍”为单位（4/4 拍每小节 4 拍），第 0 拍是预备小节结束后的第一个强拍。
// octave 为相对中音的曲谱八度偏移（与练习模式一致）；空格全局偏移在发声时再叠加，
// 手势判定只看音名，不受八度影响。
//
// 新增曲目：在 RHYTHM_CHARTS 中追加一个对象即可，字段说明：
//   id            唯一标识
//   title         曲目名
//   bpm           速度（每分钟拍数）
//   timeSignature 拍号 [每小节拍数, 分母]，第一阶段固定支持 [4, 4]
//   countInBeats  正式演奏前的预备拍数（建议等于一小节拍数）
//   approachBeats 音符提前多少拍进入时间轴可视区（M3 界面使用）
//   totalBeats    全曲总拍数（用于结束判定与进度条）
//   notes[]       { pitch, octave, startBeat, durationBeats }
const RHYTHM_CHARTS = [
    {
        id: 'jasmine-rhythm',
        title: '茉莉花（节奏示范·简化版）',
        // 新手宽松版：66 BPM，且把原八分密集音型全部展开为“每音一拍”，
        // 给“奏音 → 握拳复位 → 重新摆手势 → 确认帧”留出约 0.9 秒。
        // 若实测仍来不及，可继续下调 bpm，或把 startBeat 间隔改为 2 拍。
        bpm: 66,
        timeSignature: [4, 4],
        countInBeats: 4,
        approachBeats: 4,       // 提前 4 拍出现（66 BPM 下约 3.6 秒），横向移动更慢
        totalBeats: 12,
        // 旋律沿用 11-learn.js《茉莉花》前 11 个音（音高/八度不变），仅拉宽节奏：
        // mi mi sol la | 高音do 高音do la sol | sol la sol(长音)
        // 每个音占 1 拍，最后一个 sol 占 2 拍；后续想恢复原曲节奏可改回更密的 startBeat。
        notes: [
            { pitch: 'mi',  octave: 0, startBeat: 0,  durationBeats: 1 },
            { pitch: 'mi',  octave: 0, startBeat: 1,  durationBeats: 1 },
            { pitch: 'sol', octave: 0, startBeat: 2,  durationBeats: 1 },
            { pitch: 'la',  octave: 0, startBeat: 3,  durationBeats: 1 },

            { pitch: 'do',  octave: 1, startBeat: 4,  durationBeats: 1 },
            { pitch: 'do',  octave: 1, startBeat: 5,  durationBeats: 1 },
            { pitch: 'la',  octave: 0, startBeat: 6,  durationBeats: 1 },
            { pitch: 'sol', octave: 0, startBeat: 7,  durationBeats: 1 },

            { pitch: 'sol', octave: 0, startBeat: 8,  durationBeats: 1 },
            { pitch: 'la',  octave: 0, startBeat: 9,  durationBeats: 1 },
            { pitch: 'sol', octave: 0, startBeat: 10, durationBeats: 2 }
        ]
    }
];

const RhythmCharts = {
    all() {
        return RHYTHM_CHARTS.slice();
    },
    getById(id) {
        return RHYTHM_CHARTS.find(c => c.id === id) || RHYTHM_CHARTS[0] || null;
    }
};

window.RhythmCharts = RhythmCharts;
