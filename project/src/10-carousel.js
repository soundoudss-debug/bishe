// ========== 左下角七手势指导图轮播（图片与文字条同步） ==========
const GD_CAPTIONS = ['Do-五指','Re-拇指','Mi-食指','Fa-中指','Sol-无名指','La-小指','Si-拇指+食指'];
const gdImgs = document.querySelectorAll('#gesture-demo img');
const gdCaptionEl = document.getElementById('gd-caption');
let gdIndex = 0;
setInterval(() => {
    gdImgs[gdIndex].classList.remove('show');
    gdIndex = (gdIndex + 1) % gdImgs.length;
    gdImgs[gdIndex].classList.add('show');
    gdCaptionEl.textContent = GD_CAPTIONS[gdIndex];
}, 1600);

