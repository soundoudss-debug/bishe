// ========== 左下角七手势指导图轮播（图片与文字条同步） ==========
const GD_ITEMS = [
    { note: 'do', text: '五指' },
    { note: 're', text: '拇指' },
    { note: 'mi', text: '食指' },
    { note: 'fa', text: '中指' },
    { note: 'sol', text: '无名指' },
    { note: 'la', text: '小指' },
    { note: 'si', text: '拇指+食指' }
];
const gdImgs = document.querySelectorAll('#gesture-demo img');
const gdCaptionEl = document.getElementById('gd-caption');
let gdIndex = 0;

function renderGdCaption() {
    const item = GD_ITEMS[gdIndex];
    const octave = window.PitchState ? PitchState.octave : 0;
    gdCaptionEl.innerHTML = jianpuHTML(item.note, octave, true) +
        '<span class="gd-text">' + item.text + '</span>';
}

setInterval(() => {
    gdImgs[gdIndex].classList.remove('show');
    gdIndex = (gdIndex + 1) % gdImgs.length;
    gdImgs[gdIndex].classList.add('show');
    renderGdCaption();
}, 1600);

if (window.PitchState) PitchState.onChange(renderGdCaption);
renderGdCaption();

