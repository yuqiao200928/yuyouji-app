/**
 * 瑜游记 (yuyouji.app) · 3D 东方山海地球与动态航线引擎
 *
 * 视觉美学：
 * - 东方纸媒哑光地球仪：日间为温润宣纸骨白球体 + 细铜色经纬格网 + 立体中国/东亚轮廓线 + 朱砂红动态航线与城市光柱；
 *   夜间模式自动同步为深曜石墨球体 + 暖金经纬线 + 发光朱砂航路。
 * - 真实 WebGL Three.js 驱动：360° 惯性拖拽旋转、滚轮平滑缩放、射线拾取悬停经纬度、点击城市平滑飞镜推近（Camera Fly-to）、
 *   贝塞尔 3D 曲线弧光与沿航路缓缓飞行的流光粒子。
 * - 离线与弱网零降级：若 Three.js CDN 未能加载或设备禁用了 WebGL，自动无缝启用内置零依赖 3D 正交球面 Canvas 引擎，同样支持拖拽与飞线！
 */

(function () {
  let threePromise = null;

  // Compact geographic outlines (lat, lng pairs) for China Mainland, Hainan, Taiwan, East Asia coastlines
  const LAND_POLYGONS = [
    // China Mainland simplified architectural silhouette
    [
      [53.3, 121.0], [50.2, 127.4], [48.4, 134.8], [45.0, 133.1], [42.6, 130.6],
      [40.0, 124.3], [38.9, 121.5], [40.7, 121.0], [39.0, 117.7], [37.5, 122.6],
      [35.4, 119.5], [31.2, 121.9], [28.0, 121.4], [24.5, 118.2], [22.3, 114.2],
      [21.5, 111.0], [21.6, 108.1], [22.8, 106.7], [21.3, 101.2], [24.0, 97.6],
      [28.3, 97.4], [27.8, 88.9], [30.2, 81.1], [35.4, 78.2], [39.5, 73.6],
      [42.2, 80.2], [45.2, 82.0], [49.1, 87.3], [44.8, 95.8], [41.8, 104.5],
      [43.8, 111.9], [46.6, 119.8], [49.8, 117.5], [53.3, 121.0],
    ],
    // Hainan Island
    [[20.0, 110.2], [19.4, 110.8], [18.2, 109.5], [18.8, 108.6], [19.8, 109.2], [20.0, 110.2]],
    // Taiwan Island
    [[25.2, 121.5], [24.0, 121.7], [22.0, 120.8], [23.0, 120.1], [24.6, 120.8], [25.2, 121.5]],
    // Korean Peninsula & Japan hints for spatial context
    [[39.8, 124.5], [37.5, 126.7], [34.8, 127.7], [35.2, 129.2], [38.5, 128.4], [41.5, 129.8]],
    [[31.5, 130.6], [33.5, 133.5], [35.6, 139.8], [38.2, 141.0], [41.2, 140.5], [37.0, 136.8], [34.0, 131.0], [31.5, 130.6]],
    // Indochina coast hint
    [[21.5, 108.0], [16.0, 108.2], [10.8, 106.8], [13.5, 100.5], [16.8, 96.2], [20.5, 92.5], [24.0, 97.6]],
  ];

  // Curated flight arc connections between major China + HK/Macau hubs
  const FLIGHT_PAIRS = [
    ["hong-kong", "xian"],
    ["hong-kong", "macau"],
    ["hong-kong", "beijing"],
    ["hong-kong", "shanghai"],
    ["hong-kong", "chengdu"],
    ["xian", "beijing"],
    ["xian", "chengdu"],
    ["xian", "dunhuang"],
    ["xian", "hangzhou"],
    ["beijing", "harbin"],
    ["shanghai", "hangzhou"],
    ["chengdu", "lhasa"],
    ["chengdu", "dali"],
    ["dunhuang", "kashgar"],
    ["guangzhou", "xiamen"],
    ["wuhan", "chongqing"],
  ];

  function loadThreeJs() {
    if (window.THREE) return Promise.resolve(window.THREE);
    if (threePromise) return threePromise;
    threePromise = new Promise((resolve) => {
      const s = document.createElement("script");
      s.src = "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.min.js";
      s.onload = () => resolve(window.THREE || null);
      s.onerror = () => resolve(null);
      document.head.appendChild(s);
    });
    return threePromise;
  }

  function latLngToVec3(lat, lng, radius, THREE) {
    const phi = (90 - lat) * (Math.PI / 180);
    const theta = (lng + 180) * (Math.PI / 180);
    const x = -radius * Math.sin(phi) * Math.cos(theta);
    const z = radius * Math.sin(phi) * Math.sin(theta);
    const y = radius * Math.cos(phi);
    return new THREE.Vector3(x, y, z);
  }

  function getThemePalette() {
    const dark = document.documentElement.getAttribute("data-theme") === "dark";
    if (dark) {
      return {
        dark: true,
        bg: 0x161412,
        sphere: 0x221e1a,
        graticule: 0x453e36,
        coast: 0x9b8f7e,
        stipple: 0x7c7265,
        halo: 0xb68a52,
        ring: 0x6b5c47,
        completed: 0x5ab8a7,
        inProgress: 0xe05a47,
        visited: 0xdfb15b,
        planned: 0x7a7369,
        arcActive: 0xe05a47,
        arcSecondary: 0xc9964e,
        arcPlanned: 0x595147,
        pulse: 0xffe4a8,
      };
    }
    return {
      dark: false,
      bg: 0xf1ede4,
      sphere: 0xfbf8f1,
      graticule: 0xd4cbb8,
      coast: 0x6c6358,
      stipple: 0x968c7d,
      halo: 0xbda988,
      ring: 0xc9baa0,
      completed: 0x245b52,
      inProgress: 0xb43222,
      visited: 0xb07a28,
      planned: 0x9a9184,
      arcActive: 0xb43222,
      arcSecondary: 0xb07a28,
      arcPlanned: 0xc7beae,
      pulse: 0xd13a27,
    };
  }

  /**
   * Mount interactive Three.js 3D Globe (with seamless Canvas 3D orthographic fallback)
   */
  async function mountGlobe(containerEl, options) {
    const { destinations = [], visitedIds = [], selectedId = "", onSelectCity } = options || {};
    const visitedSet = new Set(visitedIds);
    const THREE = await loadThreeJs();

    // Check WebGL availability
    let webglOk = false;
    if (THREE) {
      try {
        const testCanvas = document.createElement("canvas");
        webglOk = !!(testCanvas.getContext("webgl2") || testCanvas.getContext("webgl"));
      } catch {
        webglOk = false;
      }
    }

    if (!THREE || !webglOk) {
      return mountCanvasFallbackGlobe(containerEl, { destinations, visitedSet, selectedId, onSelectCity });
    }

    containerEl.innerHTML = "";
    const width = containerEl.clientWidth || 720;
    const height = containerEl.clientHeight || 480;
    const pal = getThemePalette();

    const scene = new THREE.Scene();
    const aspect = width / Math.max(height, 1);
    const baseZoom = aspect < 0.95 ? 6.7 / Math.max(aspect, 0.62) : 6.75;
    const camera = new THREE.PerspectiveCamera(36, aspect, 0.1, 100);
    camera.position.set(0, 0, baseZoom + 0.85);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.cursor = "grab";
    containerEl.appendChild(renderer.domElement);

    // Floating editorial tooltip
    const tooltip = document.createElement("div");
    tooltip.className = "globe-tooltip";
    tooltip.hidden = true;
    containerEl.appendChild(tooltip);

    // Balanced museum-grade lighting calibrated for Three.js r160 PBR workflow
    const hemiLight = new THREE.HemisphereLight(
      pal.dark ? 0x7a6f61 : 0xfffdf8,
      pal.dark ? 0x1a1714 : 0xd8cfc0,
      pal.dark ? 1.85 : 2.45
    );
    scene.add(hemiLight);
    const dirLight = new THREE.DirectionalLight(pal.dark ? 0xffe8cc : 0xfffaf0, pal.dark ? 1.85 : 1.55);
    dirLight.position.set(4, 5, 7);
    scene.add(dirLight);
    const rimLight = new THREE.DirectionalLight(pal.dark ? 0xc94938 : 0xe5d7bf, pal.dark ? 0.9 : 0.8);
    rimLight.position.set(-6, -2, -4);
    scene.add(rimLight);

    // Main rotating globe group
    const globeGroup = new THREE.Group();
    scene.add(globeGroup);

    const R = 1.65;

    // 1. Matte archival porcelain/stone sphere
    const sphereGeo = new THREE.SphereGeometry(R, 64, 64);
    const sphereMat = new THREE.MeshStandardMaterial({
      color: pal.sphere,
      roughness: pal.dark ? 0.78 : 0.84,
      metalness: pal.dark ? 0.08 : 0.02,
    });
    const sphereMesh = new THREE.Mesh(sphereGeo, sphereMat);
    globeGroup.add(sphereMesh);

    // Subtle outer atmosphere ring + sculptural tilted armillary meridian hairline
    const haloGeo = new THREE.RingGeometry(R * 1.032, R * 1.046, 96);
    const haloMat = new THREE.MeshBasicMaterial({
      color: pal.halo,
      transparent: true,
      opacity: pal.dark ? 0.34 : 0.45,
      side: THREE.DoubleSide,
    });
    const haloMesh = new THREE.Mesh(haloGeo, haloMat);
    scene.add(haloMesh);

    const armillaryGeo = new THREE.TorusGeometry(R * 1.11, 0.0045, 10, 120);
    const armillaryMat = new THREE.MeshBasicMaterial({
      color: pal.ring,
      transparent: true,
      opacity: pal.dark ? 0.36 : 0.48,
    });
    const armillaryRing = new THREE.Mesh(armillaryGeo, armillaryMat);
    armillaryRing.rotation.set(Math.PI * 0.38, Math.PI * 0.12, 0);
    scene.add(armillaryRing);

    // 2. Fine architectural latitude & longitude graticules
    const gratMat = new THREE.LineBasicMaterial({ color: pal.graticule, transparent: true, opacity: pal.dark ? 0.6 : 0.78 });
    for (let lat = -60; lat <= 60; lat += 20) {
      const pts = [];
      for (let lng = -180; lng <= 180; lng += 6) {
        pts.push(latLngToVec3(lat, lng, R + 0.003, THREE));
      }
      globeGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), gratMat));
    }
    for (let lng = -180; lng < 180; lng += 20) {
      const pts = [];
      for (let lat = -85; lat <= 85; lat += 5) {
        pts.push(latLngToVec3(lat, lng, R + 0.003, THREE));
      }
      globeGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), gratMat));
    }

    // 3. China Mainland & East Asia coastline outlines (crisp elevated architectural linework)
    const coastMat = new THREE.LineBasicMaterial({ color: pal.coast, transparent: true, opacity: 0.95 });
    LAND_POLYGONS.forEach((poly) => {
      const pts = poly.map(([lat, lng]) => latLngToVec3(lat, lng, R + 0.009, THREE));
      globeGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), coastMat));
    });

    // Subtle dot stippling inside China/East Asia region for archival cartographic depth
    const stipplePts = [];
    for (let lat = 20; lat <= 50; lat += 2.6) {
      for (let lng = 78; lng <= 132; lng += 3.0) {
        // Rough China bounding envelope
        if (lat > 46 && lng < 84) continue;
        if (lat < 24 && lng < 98) continue;
        if (lat < 27 && lng > 122) continue;
        if (lat > 43 && lng > 129) continue;
        if (lat < 35 && lng < 80) continue;
        const v = latLngToVec3(lat, lng, R + 0.007, THREE);
        stipplePts.push(v.x, v.y, v.z);
      }
    }
    const stippleGeo = new THREE.BufferGeometry();
    stippleGeo.setAttribute("position", new THREE.Float32BufferAttribute(stipplePts, 3));
    const stippleMat = new THREE.PointsMaterial({
      color: pal.stipple,
      size: 0.024,
      transparent: true,
      opacity: pal.dark ? 0.52 : 0.42,
    });
    globeGroup.add(new THREE.Points(stippleGeo, stippleMat));

    // 4. City 3D Beacons & Interactive Hit Targets
    const destById = new Map();
    const hitMeshes = [];
    const pulseRings = [];

    destinations.forEach((d) => {
      if (!d.geo?.lat || !d.geo?.lng) return;
      destById.set(d.id, d);

      const isUnlocked = d.status !== "planned";
      const isVisited = visitedSet.has(d.id);
      const isSelected = d.id === selectedId;
      const color =
        d.status === "completed"
          ? pal.completed
          : d.status === "in-progress"
          ? pal.inProgress
          : isVisited
          ? pal.visited
          : pal.planned;

      const surfacePos = latLngToVec3(d.geo.lat, d.geo.lng, R + 0.01, THREE);
      const normal = surfacePos.clone().normalize();

      // Pillar height scales with city state
      const pillarHeight = isSelected ? 0.24 : isUnlocked ? 0.19 : isVisited ? 0.13 : 0.05;
      const pillarRadius = isUnlocked || isSelected ? 0.016 : 0.011;
      const pillarGeo = new THREE.CylinderGeometry(pillarRadius * 0.65, pillarRadius, pillarHeight, 12);
      const pillarMat = new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: isUnlocked || isSelected ? 0.32 : 0.06,
        roughness: 0.4,
      });
      const pillar = new THREE.Mesh(pillarGeo, pillarMat);
      pillar.position.copy(surfacePos).addScaledVector(normal, pillarHeight / 2);
      pillar.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal);
      globeGroup.add(pillar);

      // Crown dot atop beacon
      const crown = new THREE.Mesh(
        new THREE.SphereGeometry(isUnlocked || isSelected ? 0.026 : 0.015, 14, 14),
        new THREE.MeshBasicMaterial({ color: isVisited ? pal.visited : color })
      );
      crown.position.copy(surfacePos).addScaledVector(normal, pillarHeight);
      globeGroup.add(crown);

      // Animated ripple ring on unlocked/selected cities
      if (isUnlocked || isSelected) {
        const ringGeo = new THREE.RingGeometry(0.025, 0.04, 24);
        const ringMat = new THREE.MeshBasicMaterial({
          color,
          transparent: true,
          opacity: 0.7,
          side: THREE.DoubleSide,
        });
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.position.copy(surfacePos).addScaledVector(normal, 0.005);
        ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
        globeGroup.add(ring);
        pulseRings.push({ mesh: ring, phase: Math.random() * Math.PI * 2 });
      }

      // Invisible enlarged hit target for effortless clicking/hovering
      const hitMesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.068, 10, 10),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      hitMesh.position.copy(surfacePos).addScaledVector(normal, Math.min(pillarHeight, 0.08));
      hitMesh.userData = { city: d };
      globeGroup.add(hitMesh);
      hitMeshes.push(hitMesh);
    });

    // 5. 3D Bezier Flight Arcs + Traveling Luminous Particles
    const arcTravelers = [];
    FLIGHT_PAIRS.forEach(([fromId, toId]) => {
      const a = destById.get(fromId);
      const b = destById.get(toId);
      if (!a || !b) return;

      const start = latLngToVec3(a.geo.lat, a.geo.lng, R + 0.012, THREE);
      const end = latLngToVec3(b.geo.lat, b.geo.lng, R + 0.012, THREE);
      const dist = start.distanceTo(end);
      const mid = start
        .clone()
        .add(end)
        .multiplyScalar(0.5)
        .normalize()
        .multiplyScalar(R + 0.12 + dist * 0.28);

      const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
      const isBothUnlocked = a.status !== "planned" && b.status !== "planned";
      const isOneUnlocked = a.status !== "planned" || b.status !== "planned";

      if (isOneUnlocked) {
        // Sculptural 3D tube arc for active China & HK/Macau corridors
        const tubeGeo = new THREE.TubeGeometry(curve, 40, isBothUnlocked ? 0.0115 : 0.0065, 8, false);
        const tubeMat = new THREE.MeshBasicMaterial({
          color: isBothUnlocked ? pal.arcActive : pal.arcSecondary,
          transparent: true,
          opacity: isBothUnlocked ? 0.92 : 0.52,
        });
        globeGroup.add(new THREE.Mesh(tubeGeo, tubeMat));

        const dot = new THREE.Mesh(
          new THREE.SphereGeometry(isBothUnlocked ? 0.026 : 0.017, 12, 12),
          new THREE.MeshBasicMaterial({ color: pal.pulse })
        );
        globeGroup.add(dot);
        arcTravelers.push({
          mesh: dot,
          curve,
          t: Math.random(),
          speed: isBothUnlocked ? 0.0042 : 0.0024,
        });
      } else {
        const pts = curve.getPoints(36);
        const lineMat = new THREE.LineBasicMaterial({
          color: pal.arcPlanned,
          transparent: true,
          opacity: 0.34,
        });
        globeGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), lineMat));
      }
    });

    // Compute rotation that faces (lat, lng) squarely toward camera +Z
    function targetRotationForLatLng(lat, lng) {
      const rotY = -((lng + 90) * Math.PI) / 180;
      const rotX = (lat * Math.PI) / 180;
      return { x: Math.max(-1.1, Math.min(1.1, rotX)), y: rotY };
    }

    // Focus initially on China Mainland + HK/Macau (~31.5°N, 107.5°E)
    const initDest = destById.get(selectedId);
    const startRot = initDest
      ? targetRotationForLatLng(initDest.geo.lat, initDest.geo.lng)
      : targetRotationForLatLng(31.5, 107.5);

    let rotX = startRot.x;
    let rotY = startRot.y;
    let targetRotX = startRot.x;
    let targetRotY = startRot.y;
    let targetZoom = baseZoom;
    let autoDrift = true;
    let isDragging = false;
    let dragMoved = false;
    let prevX = 0;
    let prevY = 0;

    globeGroup.rotation.set(rotX, rotY, 0);

    // Raycaster for hover & click
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2(-9, -9);

    function updatePointer(clientX, clientY) {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      return rect;
    }

    function onPointerDown(e) {
      isDragging = true;
      dragMoved = false;
      autoDrift = false;
      prevX = e.clientX;
      prevY = e.clientY;
      renderer.domElement.style.cursor = "grabbing";
    }

    function onPointerMove(e) {
      const rect = updatePointer(e.clientX, e.clientY);
      if (isDragging) {
        const dx = e.clientX - prevX;
        const dy = e.clientY - prevY;
        if (Math.abs(dx) > 2 || Math.abs(dy) > 2) dragMoved = true;
        targetRotY += dx * 0.0065;
        targetRotX = Math.max(-1.15, Math.min(1.15, targetRotX + dy * 0.0065));
        prevX = e.clientX;
        prevY = e.clientY;
        tooltip.hidden = true;
        return;
      }

      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(hitMeshes, false);
      if (hits.length) {
        const city = hits[0].object.userData.city;
        renderer.domElement.style.cursor = "pointer";
        tooltip.hidden = false;
        const statusTxt =
          city.status === "completed" ? "已完结" : city.status === "in-progress" ? `连载 ${city.currentStage}/${city.totalStages}` : "路线图";
        tooltip.innerHTML = `<span class="gt-no">NO.${String(city.order).padStart(2, "0")}</span><strong>${city.name}</strong><span class="gt-meta">${city.geo.lat.toFixed(2)}°N · ${city.geo.lng.toFixed(2)}°E · ${statusTxt}</span>`;
        tooltip.style.left = `${Math.min(rect.width - 210, Math.max(12, e.clientX - rect.left + 14))}px`;
        tooltip.style.top = `${Math.max(12, e.clientY - rect.top - 18)}px`;
      } else {
        renderer.domElement.style.cursor = "grab";
        tooltip.hidden = true;
      }
    }

    function onPointerUp(e) {
      if (!isDragging) return;
      isDragging = false;
      renderer.domElement.style.cursor = "grab";
      if (!dragMoved) {
        updatePointer(e.clientX, e.clientY);
        raycaster.setFromCamera(pointer, camera);
        const hits = raycaster.intersectObjects(hitMeshes, false);
        if (hits.length) {
          const city = hits[0].object.userData.city;
          flyToCity(city.id);
          if (onSelectCity) onSelectCity(city.id);
        }
      }
    }

    function onWheel(e) {
      e.preventDefault();
      targetZoom = Math.max(3.8, Math.min(9.2, targetZoom + e.deltaY * 0.0026));
    }

    renderer.domElement.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    renderer.domElement.addEventListener("wheel", onWheel, { passive: false });

    function flyToCity(cityId) {
      const d = destById.get(cityId);
      if (!d) return;
      autoDrift = false;
      const t = targetRotationForLatLng(d.geo.lat, d.geo.lng);
      targetRotX = t.x;
      // Keep shortest angular path
      const diff = ((t.y - targetRotY + Math.PI) % (Math.PI * 2)) - Math.PI;
      targetRotY += diff < -Math.PI ? diff + Math.PI * 2 : diff;
      targetZoom = Math.max(4.9, baseZoom - 1.25);
    }

    function resetView() {
      autoDrift = true;
      const t = targetRotationForLatLng(31.5, 107.5);
      targetRotX = t.x;
      targetRotY = t.y;
      targetZoom = baseZoom;
    }

    let rafId = 0;
    let resizeRaf = 0;
    let alive = true;
    const resizeObs = new ResizeObserver(() => {
      if (!alive || resizeRaf) return;
      resizeRaf = requestAnimationFrame(() => {
        resizeRaf = 0;
        if (!alive) return;
        const w = containerEl.clientWidth || 720;
        const h = containerEl.clientHeight || 480;
        camera.aspect = w / Math.max(h, 1);
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      });
    });
    resizeObs.observe(containerEl);

    function animate() {
      if (!alive) return;
      rafId = requestAnimationFrame(animate);

      if (autoDrift && !isDragging) {
        targetRotY += 0.00075;
      }
      rotX += (targetRotX - rotX) * 0.08;
      rotY += (targetRotY - rotY) * 0.08;
      globeGroup.rotation.x = rotX;
      globeGroup.rotation.y = rotY;
      armillaryRing.rotation.z += 0.0009;
      camera.position.z += (targetZoom - camera.position.z) * 0.08;
      haloMesh.lookAt(camera.position);

      const now = performance.now() * 0.002;
      for (const p of pulseRings) {
        const s = 1 + ((now + p.phase) % 2.2) * 0.65;
        p.mesh.scale.set(s, s, 1);
        p.mesh.material.opacity = Math.max(0, 0.75 - ((now + p.phase) % 2.2) * 0.34);
      }
      for (const tr of arcTravelers) {
        tr.t = (tr.t + tr.speed) % 1;
        tr.mesh.position.copy(tr.curve.getPoint(tr.t));
      }

      renderer.render(scene, camera);
    }
    animate();

    return {
      flyToCity,
      resetView,
      destroy() {
        alive = false;
        cancelAnimationFrame(rafId);
        if (resizeRaf) cancelAnimationFrame(resizeRaf);
        resizeObs.disconnect();
        renderer.domElement.removeEventListener("pointerdown", onPointerDown);
        window.removeEventListener("pointermove", onPointerMove);
        window.removeEventListener("pointerup", onPointerUp);
        renderer.domElement.removeEventListener("wheel", onWheel);
        renderer.dispose();
      },
    };
  }

  /**
   * Zero-dependency 3D Orthographic Spherical Canvas Fallback (works 100% offline / no WebGL)
   */
  function mountCanvasFallbackGlobe(containerEl, { destinations, visitedSet, selectedId, onSelectCity }) {
    containerEl.innerHTML = "";
    const canvas = document.createElement("canvas");
    canvas.style.width = "100%";
    canvas.style.height = "100%";
    canvas.style.cursor = "grab";
    containerEl.appendChild(canvas);
    const ctx = canvas.getContext("2d");

    let rotLng = 107.5;
    let rotLat = 31.5;
    let dragging = false;
    let lx = 0, ly = 0;
    let alive = true;
    let projectedCities = [];

    function project(lat, lng, r, cx, cy) {
      const la = (lat * Math.PI) / 180;
      const lo = ((lng - rotLng) * Math.PI) / 180;
      const rl = (rotLat * Math.PI) / 180;
      const x = Math.cos(la) * Math.sin(lo);
      const y = Math.cos(rl) * Math.sin(la) - Math.sin(rl) * Math.cos(la) * Math.cos(lo);
      const z = Math.sin(rl) * Math.sin(la) + Math.cos(rl) * Math.cos(la) * Math.cos(lo);
      return { x: cx + x * r, y: cy - y * r, z };
    }

    function draw() {
      if (!alive) return;
      const dpr = window.devicePixelRatio || 1;
      const w = containerEl.clientWidth || 680;
      const h = containerEl.clientHeight || 460;
      if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
        canvas.width = w * dpr;
        canvas.height = h * dpr;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      const dark = document.documentElement.getAttribute("data-theme") === "dark";
      const cx = w / 2, cy = h / 2;
      const r = Math.min(w, h) * 0.42;

      // Sphere body
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = dark ? "#1f1c18" : "#faf7f0";
      ctx.fill();
      ctx.strokeStyle = dark ? "#3a342d" : "#d8d0c0";
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Coastlines
      ctx.strokeStyle = dark ? "#72685c" : "#9c9384";
      ctx.lineWidth = 1.2;
      LAND_POLYGONS.forEach((poly) => {
        ctx.beginPath();
        let started = false;
        poly.forEach(([la, lo]) => {
          const p = project(la, lo, r, cx, cy);
          if (p.z > 0) {
            if (!started) {
              ctx.moveTo(p.x, p.y);
              started = true;
            } else ctx.lineTo(p.x, p.y);
          } else started = false;
        });
        ctx.stroke();
      });

      // Cities
      projectedCities = [];
      destinations.forEach((d) => {
        if (!d.geo?.lat) return;
        const p = project(d.geo.lat, d.geo.lng, r, cx, cy);
        if (p.z <= 0) return;
        projectedCities.push({ ...p, d });
        const unlocked = d.status !== "planned";
        const isV = visitedSet.has(d.id);
        ctx.beginPath();
        ctx.arc(p.x, p.y, unlocked ? 5.5 : 3.2, 0, Math.PI * 2);
        ctx.fillStyle = d.status === "completed" ? "#245b52" : unlocked ? "#a63426" : isV ? "#b07a28" : "#9c9284";
        ctx.fill();
        if (unlocked || d.id === selectedId) {
          ctx.fillStyle = dark ? "#f3ede2" : "#161412";
          ctx.font = '600 11px "PingFang SC", sans-serif';
          ctx.fillText(d.name, p.x + 8, p.y + 4);
        }
      });

      if (!dragging) rotLng += 0.06;
      requestAnimationFrame(draw);
    }

    canvas.addEventListener("pointerdown", (e) => {
      dragging = true;
      lx = e.clientX;
      ly = e.clientY;
    });
    window.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      rotLng -= (e.clientX - lx) * 0.35;
      rotLat = Math.max(-60, Math.min(60, rotLat + (e.clientY - ly) * 0.35));
      lx = e.clientX;
      ly = e.clientY;
    });
    window.addEventListener("pointerup", () => (dragging = false));
    canvas.addEventListener("click", (e) => {
      const rect = canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const hit = projectedCities.find((c) => Math.hypot(c.x - mx, c.y - my) < 14);
      if (hit && onSelectCity) onSelectCity(hit.d.id);
    });
    draw();

    return {
      flyToCity(id) {
        const d = destinations.find((x) => x.id === id);
        if (d?.geo) {
          rotLat = d.geo.lat;
          rotLng = d.geo.lng;
        }
      },
      resetView() {
        rotLat = 31.5;
        rotLng = 107.5;
      },
      destroy() {
        alive = false;
      },
    };
  }

  window.TravelGlobe3D = { mountGlobe };
})();
