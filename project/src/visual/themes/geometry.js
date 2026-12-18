// ============================================================
// Geometry 几何韵律主题（阶段二）
// 形态语言：同心环 + 放射刻度 + 旋转弧段 + 线框核心 + 触发扩散环/光束。
// 全部使用 Three 原生几何与基础材质，无后处理依赖；辉光靠加法混合与
// 多层透明线条模拟。每帧只更新变换/uniform/少量环顶点，不新建对象。
// ============================================================
(function () {
    'use strict';

    const D = window.VisualDefaults;
    const SCHEMA = D.GEOMETRY_SCHEMA;
    const TAU = Math.PI * 2;

    function clampParams(p) {
        const out = {};
        SCHEMA.forEach(f => {
            out[f.key] = D.clampNum(p ? p[f.key] : undefined, f.min, f.max,
                D.DEFAULTS.themes.geometry[f.key]);
        });
        return out;
    }

    window.VisualManager.register({
        id: 'geometry',
        label: 'Geometry',

        create(ctx) {
            const THREE = ctx.THREE;
            const scene = ctx.scene;
            const quality = ctx.quality || { density: 1, rings: 1 };

            let g = Object.assign({}, ctx.global);
            let p = clampParams(ctx.params);

            const root = new THREE.Group();
            scene.add(root);

            // 统一收集 GPU 资源，dispose 时不遗漏。
            const geos = new Set();
            const mats = new Set();
            const trackGeo = (x) => { geos.add(x); return x; };
            const trackMat = (x) => { mats.add(x); return x; };

            // 参数变化导致结构性重建时，立即释放旧组的 GPU 资源并移出追踪集合。
            function disposeGroup(group) {
                if (!group) return;
                group.traverse(o => {
                    if (o.geometry) { try { o.geometry.dispose(); } catch (e) {} geos.delete(o.geometry); }
                    if (o.material) { try { o.material.dispose(); } catch (e) {} mats.delete(o.material); }
                });
                if (group.parent) group.parent.remove(group);
            }

            const cPrimary = new THREE.Color(g.primary);
            const cSecondary = new THREE.Color(g.secondary);
            const cTmp = new THREE.Color();
            const cError = new THREE.Color(0xff5a5a);

            const ringSeg = 160;
            const baseRadius = 0.82;
            const ringGap = 0.30;

            let ringsGroup = null;
            let ticksGroup = null;
            let arcsGroup = null;
            let core = null;
            let ringItems = [];
            let rebuildTimer = 0;

            // ---------- 同心环（带轻微噪声形变，形变在 CPU 端按角度重算） ----------
            function buildRings() {
                disposeGroup(ringsGroup);
                ringsGroup = new THREE.Group();
                root.add(ringsGroup);
                ringItems = [];

                const count = Math.max(2, Math.round(p.rings * quality.rings));
                for (let i = 0; i < count; i++) {
                    const radius = baseRadius + i * ringGap;
                    const arr = new Float32Array(ringSeg * 3);
                    for (let j = 0; j < ringSeg; j++) {
                        const a = (j / ringSeg) * TAU;
                        arr[j * 3] = Math.cos(a) * radius;
                        arr[j * 3 + 1] = Math.sin(a) * radius;
                        arr[j * 3 + 2] = 0;
                    }
                    const geo = trackGeo(new THREE.BufferGeometry());
                    geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
                    const mat = trackMat(new THREE.LineBasicMaterial({
                        color: g.primary,
                        transparent: true,
                        opacity: 0.4,
                        blending: THREE.AdditiveBlending,
                        depthWrite: false
                    }));
                    const line = new THREE.LineLoop(geo, mat);
                    ringsGroup.add(line);
                    ringItems.push({
                        line, geo, radius,
                        phase: Math.random() * TAU,
                        wobbleK: 2 + (i % 4),
                        spin: (i % 2 === 0 ? 1 : -1) * (0.05 + i * 0.012)
                    });
                }
            }

            // ---------- 放射刻度（静态 LineSegments，密度由参数决定） ----------
            function buildTicks() {
                disposeGroup(ticksGroup);
                ticksGroup = new THREE.Group();
                root.add(ticksGroup);

                const count = Math.max(24, Math.round(p.density * quality.density));
                const rOuter = baseRadius + p.rings * ringGap + 0.22;
                const positions = [];
                for (let i = 0; i < count; i++) {
                    const a = (i / count) * TAU;
                    const long = (i % 4 === 0);
                    const r1 = rOuter - (long ? 0.16 : 0.08);
                    const r2 = rOuter;
                    positions.push(
                        Math.cos(a) * r1, Math.sin(a) * r1, 0,
                        Math.cos(a) * r2, Math.sin(a) * r2, 0
                    );
                }
                const geo = trackGeo(new THREE.BufferGeometry());
                geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
                const mat = trackMat(new THREE.LineBasicMaterial({
                    color: g.secondary,
                    transparent: true,
                    opacity: 0.22,
                    blending: THREE.AdditiveBlending,
                    depthWrite: false
                }));
                const lines = new THREE.LineSegments(geo, mat);
                ticksGroup.add(lines);
            }

            // ---------- 旋转弧段（细 Torus，提供环与环之间的速度层次） ----------
            function buildArcs() {
                disposeGroup(arcsGroup);
                arcsGroup = new THREE.Group();
                root.add(arcsGroup);

                const count = 3;
                for (let i = 0; i < count; i++) {
                    const radius = baseRadius + 0.15 + i * ringGap * 1.35;
                    const geo = trackGeo(new THREE.TorusGeometry(
                        radius, 0.006, 6, 120, Math.PI * (0.55 + 0.2 * i)
                    ));
                    const mat = trackMat(new THREE.MeshBasicMaterial({
                        color: i % 2 ? g.secondary : g.primary,
                        transparent: true,
                        opacity: 0.32,
                        blending: THREE.AdditiveBlending,
                        depthWrite: false
                    }));
                    const mesh = new THREE.Mesh(geo, mat);
                    mesh.rotation.z = Math.random() * TAU;
                    arcsGroup.add(mesh);
                }
            }

            // ---------- 中央线框核心 ----------
            function buildCore() {
                const geo = trackGeo(new THREE.IcosahedronGeometry(0.52, 1));
                const mat = trackMat(new THREE.MeshBasicMaterial({
                    color: g.primary,
                    wireframe: true,
                    transparent: true,
                    opacity: 0.5,
                    blending: THREE.AdditiveBlending,
                    depthWrite: false
                }));
                core = new THREE.Mesh(geo, mat);
                root.add(core);
            }

            // ---------- 触发脉冲对象池：扩散环 + 定向光束 ----------
            const POOL = 12;
            const pulseRings = [];
            const beams = [];
            const pulseMeshes = []; // 合并遍历，避免每帧 concat 分配新数组

            function buildPools() {
                const ringGeo = trackGeo(new THREE.RingGeometry(0.965, 1.0, 96));
                const beamGeo = trackGeo(new THREE.PlaneGeometry(0.018, 1));
                beamGeo.translate(0, 0.5, 0); // 光束从中心向外生长

                for (let i = 0; i < POOL; i++) {
                    const rm = trackMat(new THREE.MeshBasicMaterial({
                        color: g.primary, transparent: true, opacity: 0,
                        side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
                        depthWrite: false
                    }));
                    const ring = new THREE.Mesh(ringGeo, rm);
                    ring.visible = false;
                    ring.userData.life = -1;
                    root.add(ring);
                    pulseRings.push(ring);
                    pulseMeshes.push(ring);

                    const bm = trackMat(new THREE.MeshBasicMaterial({
                        color: g.secondary, transparent: true, opacity: 0,
                        side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
                        depthWrite: false
                    }));
                    const beam = new THREE.Mesh(beamGeo, bm);
                    beam.visible = false;
                    beam.userData.life = -1;
                    root.add(beam);
                    beams.push(beam);
                    pulseMeshes.push(beam);
                }
            }

            function noteColor(index, isError, target) {
                if (isError) return target.copy(cError);
                const t = index / (D.NOTE_ORDER.length - 1);
                return target.copy(cPrimary).lerp(cSecondary, t);
            }

            function spawnPulse(pl) {
                const isError = pl.kind === 'error';
                const angle = isError ? Math.random() * TAU
                    : (pl.index / D.NOTE_ORDER.length) * TAU - Math.PI / 2;

                const ring = pulseRings.find(r => !r.visible) || pulseRings[0];
                const beam = beams.find(b => !b.visible) || beams[0];
                const dur = (pl.dur || 420) / 1000;

                [ring, beam].forEach(m => {
                    m.visible = true;
                    m.userData.life = 0;
                    m.userData.dur = dur;
                    m.userData.strength = pl.strength || 1;
                    noteColor(pl.index, isError, m.material.color);
                });

                ring.scale.setScalar(0.45);
                ring.material.opacity = 0.55 * g.glow;

                beam.rotation.z = angle - Math.PI / 2;
                beam.scale.set(1, 0.35, 1);
                beam.material.opacity = 0.5 * g.glow;
            }

            buildRings();
            buildTicks();
            buildArcs();
            buildCore();
            buildPools();

            // 八度平滑高度、触发冲击衰减
            let octaveMix = 0;
            let kick = 0;
            let lastPulseId = 0;
            // 切换主题重建时，不把桥接层里尚未过期的旧脉冲当成新事件重播一遍。
            try {
                const existed = window.VisualMusic && VisualMusic.state.pulses;
                if (existed && existed.length) lastPulseId = existed[existed.length - 1].id;
            } catch (e) {}

            function scheduleRebuild() {
                clearTimeout(rebuildTimer);
                rebuildTimer = setTimeout(() => {
                    buildRings();
                    buildTicks();
                    buildArcs();
                }, 60);
            }

            return {
                update(dt, s, timeSec) {
                    if (!s) return;
                    const speed = g.speed;
                    const react = g.response;
                    const level = s.level || 0;
                    const t = timeSec || 0;

                    cPrimary.set(g.primary);
                    cSecondary.set(g.secondary);

                    // 新脉冲（bridge 给每个脉冲递增 id）
                    if (s.pulses) {
                        for (const pl of s.pulses) {
                            if (pl.id > lastPulseId) {
                                lastPulseId = pl.id;
                                spawnPulse(pl);
                                kick = Math.min(1, kick + 0.5 * (pl.strength || 1));
                            }
                        }
                    }
                    kick = Math.max(0, kick - dt * 3.2);

                    // 八度 → 纵向层级（平滑过渡）
                    const octTarget = s.octave === 1 ? 1 : 0;
                    octaveMix += (octTarget - octaveMix) * (1 - Math.exp(-dt * 8));
                    root.position.y = octaveMix * 0.55;

                    const breathe = 1 + level * 0.07 * react + kick * 0.05;
                    if (ringsGroup) {
                        ringsGroup.rotation.z += dt * 0.12 * speed * (1 + level * 0.8 * react);
                        ringsGroup.scale.setScalar(breathe);

                        const distort = p.distortion;
                        for (const item of ringItems) {
                            const attr = item.geo.attributes.position;
                            const arr = attr.array;
                            const flow = t * (0.5 + speed * 0.8);
                            for (let j = 0; j < ringSeg; j++) {
                                const a = (j / ringSeg) * TAU;
                                const wob = 1 + distort * 0.055 *
                                    Math.sin(a * item.wobbleK + flow + item.phase) *
                                    (0.4 + level * react);
                                arr[j * 3] = Math.cos(a) * item.radius * wob;
                                arr[j * 3 + 1] = Math.sin(a) * item.radius * wob;
                            }
                            attr.needsUpdate = true;

                            const ci = ringItems.length <= 1 ? 0 :
                                ringItems.indexOf(item) / (ringItems.length - 1);
                            item.line.material.color.copy(cPrimary).lerp(cSecondary, ci);
                            item.line.material.opacity =
                                (0.22 + ci * 0.14 + level * 0.22 * react) * g.glow;
                            item.line.rotation.z += dt * item.spin * speed;
                        }
                    }

                    if (ticksGroup) {
                        ticksGroup.rotation.z -= dt * 0.05 * speed;
                        ticksGroup.scale.setScalar(breathe);
                        ticksGroup.children[0].material.opacity =
                            (0.14 + level * 0.3 * react + s.errorFlash * 0.3) * g.glow;
                        if (s.errorFlash > 0.01) {
                            ticksGroup.children[0].material.color.copy(cError);
                        } else {
                            ticksGroup.children[0].material.color.copy(cSecondary);
                        }
                    }

                    if (arcsGroup) {
                        arcsGroup.rotation.z += dt * 0.22 * p.rotation * speed *
                            (1 + level * 0.6 * react);
                        arcsGroup.children.forEach((m, i) => {
                            m.rotation.z += dt * (0.1 + i * 0.05) * p.rotation * speed;
                            m.material.opacity =
                                (0.2 + level * 0.22 * react) * g.glow;
                        });
                    }

                    if (core) {
                        core.rotation.x += dt * 0.25 * speed;
                        core.rotation.y += dt * 0.35 * speed * (1 + level * react);
                        const cs = 1 + level * 0.22 * react + kick * 0.14;
                        core.scale.setScalar(cs);
                        if (s.errorFlash > 0.01) {
                            core.material.color.copy(cError);
                        } else if (s.noteIndex != null && (level > 0.02 || kick > 0.01)) {
                            noteColor(s.noteIndex, false, cTmp);
                            core.material.color.copy(cTmp);
                        } else {
                            core.material.color.copy(cPrimary);
                        }
                        core.material.opacity = (0.32 + level * 0.35 * react) * g.glow;
                    }

                    // 脉冲生命周期
                    for (const m of pulseMeshes) {
                        if (!m.visible) continue;
                        m.userData.life += dt;
                        const k = m.userData.life / m.userData.dur;
                        if (k >= 1) {
                            m.visible = false;
                            m.material.opacity = 0;
                            continue;
                        }
                        if (m.geometry.type === 'RingGeometry') {
                            m.scale.setScalar(0.45 + k * 2.5);
                            m.material.opacity = (1 - k) * 0.5 * m.userData.strength * g.glow;
                        } else {
                            m.scale.y = 0.35 + k * 1.9;
                            m.material.opacity = (1 - k) * 0.45 * m.userData.strength * g.glow;
                        }
                    }
                },

                setParams(next) {
                    next = next || {};
                    let structural = false;
                    if (next.global) g = Object.assign({}, next.global);
                    if (next.quality) quality = next.quality;
                    if (next.params) {
                        const np = clampParams(next.params);
                        if (np.rings !== p.rings || np.density !== p.density) structural = true;
                        p = np;
                    }
                    if (structural) scheduleRebuild();
                },

                resize(w, h) {
                    if (!w || !h) return;
                    const aspect = w / h;
                    // 窄屏（竖屏/小窗）整体缩小，避免环被裁切。
                    const s = aspect < 0.75 ? 0.62 : aspect < 1 ? 0.8 : 1;
                    root.scale.setScalar(s);
                },

                dispose() {
                    clearTimeout(rebuildTimer);
                    if (root.parent) root.parent.remove(root);
                    geos.forEach(x => { try { x.dispose(); } catch (e) {} });
                    mats.forEach(x => { try { x.dispose(); } catch (e) {} });
                    geos.clear();
                    mats.clear();
                }
            };
        }
    });
})();
