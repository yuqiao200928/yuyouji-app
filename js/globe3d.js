/**
 * 瑜游记 (yuyouji.app) · 高清 NASA 卫星写实 3D 地球与动态航线引擎 (3.0)
 *
 * 核心升级：
 * 1. 全量本地同源极速加载：优先从本站 Cloudflare CDN 加载 `./vendor/three.min.js` 与压缩后的
 *    NASA Blue Marble 日间卫星贴图、NASA Black Marble 夜间万家灯火贴图与地形凹凸浮雕贴图（零外链卡顿）。
 * 2. 写实太空级 3D 表现：
 *    - 真实海洋与青藏高原/秦岭/东南丘陵凹凸地形光影
 *    - 自定义 GLSL Fresnel 大气层蓝色边缘辉光 Shader
 *    - 远景微光星空背景与柔和环绕轨道圈
 *    - 32 城立体光柱 + 表面扩散涟漪 + 实时 3D 追踪城市标签（自动淡隐背面城市）
 *    - 3D 贝塞尔立体流光管状航线 + 沿航路高速滑行的发光彗星粒子
 * 3. 内置一键切换「日间卫星地形 / 夜间万家灯火」与「聚焦中国」按钮。
 */

(function () {
  let threePromise = null;

  const LAND_POLYGONS = [
    [
      [53.3, 121.0], [50.2, 127.4], [48.4, 134.8], [45.0, 133.1], [42.6, 130.6],
      [40.0, 124.3], [38.9, 121.5], [40.7, 121.0], [39.0, 117.7], [37.5, 122.6],
      [35.4, 119.5], [31.2, 121.9], [28.0, 121.4], [24.5, 118.2], [22.3, 114.2],
      [21.5, 111.0], [21.6, 108.1], [22.8, 106.7], [21.3, 101.2], [24.0, 97.6],
      [28.3, 97.4], [27.8, 88.9], [30.2, 81.1], [35.4, 78.2], [39.5, 73.6],
      [42.2, 80.2], [45.2, 82.0], [49.1, 87.3], [44.8, 95.8], [41.8, 104.5],
      [43.8, 111.9], [46.6, 119.8], [49.8, 117.5], [53.3, 121.0],
    ],
    [[20.0, 110.2], [19.4, 110.8], [18.2, 109.5], [18.8, 108.6], [19.8, 109.2], [20.0, 110.2]],
    [[25.2, 121.5], [24.0, 121.7], [22.0, 120.8], [23.0, 120.1], [24.6, 120.8], [25.2, 121.5]],
  ];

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

  const KEY_LABEL_IDS = new Set([
    "hong-kong",
    "xian",
    "beijing",
    "shanghai",
    "chengdu",
    "lhasa",
    "dunhuang",
    "harbin",
    "kashgar",
    "dali",
    "hangzhou",
  ]);

  function loadScript(src) {
    return new Promise((resolve) => {
      const s = document.createElement("script");
      s.src = src;
      s.async = true;
      s.onload = () => resolve(true);
      s.onerror = () => resolve(false);
      document.head.appendChild(s);
    });
  }

  function loadThreeJs() {
    if (window.THREE) return Promise.resolve(window.THREE);
    if (threePromise) return threePromise;
    threePromise = (async () => {
      // Load self-hosted Three.js from our own Cloudflare CDN first (instant, zero third-party lag!)
      const localOk = await loadScript("./vendor/three.min.js");
      if (localOk && window.THREE) return window.THREE;
      // Fallback CDN if local vendor is unavailable
      const cdnOk = await loadScript("https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.min.js");
      return cdnOk && window.THREE ? window.THREE : null;
    })();
    return threePromise;
  }

  /**
   * Exact geographic (lat, lng) -> 3D Vector matching Three.js SphereGeometry equirectangular UV mapping
   */
  function latLngToVec3(lat, lng, radius, THREE) {
    const phi = (90 - lat) * (Math.PI / 180);
    const theta = (lng + 180) * (Math.PI / 180);
    const x = -radius * Math.sin(phi) * Math.cos(theta);
    const z = radius * Math.sin(phi) * Math.sin(theta);
    const y = radius * Math.cos(phi);
    return new THREE.Vector3(x, y, z);
  }

  /**
   * Mount interactive Photorealistic NASA 3D Earth Globe
   */
  async function mountGlobe(containerEl, options) {
    const { destinations = [], visitedIds = [], selectedId = "", onSelectCity } = options || {};
    const visitedSet = new Set(visitedIds);

    // Show clean lightweight loading state while self-hosted Three.js initializes (~100ms)
    containerEl.innerHTML = `<div class="globe-boot-loader"><span>正在加载 3D 卫星地球仪...</span></div>`;

    const THREE = await loadThreeJs();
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
    let earthMode = document.documentElement.getAttribute("data-theme") === "dark" ? "night" : "day";

    const scene = new THREE.Scene();
    const aspect = width / Math.max(height, 1);
    const baseZoom = aspect < 0.95 ? 5.65 / Math.max(aspect, 0.64) : 5.55;
    const camera = new THREE.PerspectiveCamera(36, aspect, 0.1, 120);
    camera.position.set(0, 0, baseZoom + 0.7);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.cursor = "grab";
    containerEl.appendChild(renderer.domElement);

    // Floating 3D-projected label layer
    const labelLayer = document.createElement("div");
    labelLayer.className = "globe-label-layer";
    containerEl.appendChild(labelLayer);

    // Floating hover tooltip
    const tooltip = document.createElement("div");
    tooltip.className = "globe-tooltip";
    tooltip.hidden = true;
    containerEl.appendChild(tooltip);

    // Floating in-canvas glass controls (Day Satellite / Night City Lights + Focus China)
    const hudControls = document.createElement("div");
    hudControls.className = "globe-hud-controls";
    hudControls.innerHTML = `
      <div class="globe-mode-switch" role="group" aria-label="地球昼夜视图">
        <button type="button" class="globe-hud-btn ${earthMode === "day" ? "active" : ""}" data-earth-mode="day">卫星地形</button>
        <button type="button" class="globe-hud-btn ${earthMode === "night" ? "active" : ""}" data-earth-mode="night">万家灯火</button>
      </div>
      <button type="button" class="globe-hud-btn" data-globe-reset>聚焦中国</button>
    `;
    containerEl.appendChild(hudControls);

    // Subtle Starfield backdrop
    const starCount = 460;
    const starPositions = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const r = 18 + Math.random() * 24;
      const u = Math.random();
      const v = Math.random();
      const theta = 2 * Math.PI * u;
      const phi = Math.acos(2 * v - 1);
      starPositions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPositions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
      starPositions[i * 3 + 2] = r * Math.cos(phi);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute("position", new THREE.BufferAttribute(starPositions, 3));
    const starMat = new THREE.PointsMaterial({
      color: 0xdce9ff,
      size: 0.085,
      transparent: true,
      opacity: 0.7,
    });
    const stars = new THREE.Points(starGeo, starMat);
    scene.add(stars);

    // Studio orbital lighting calibrated for Three.js r160
    const ambientLight = new THREE.AmbientLight(0xd9e8ff, earthMode === "night" ? 2.4 : 1.35);
    scene.add(ambientLight);
    const sunLight = new THREE.DirectionalLight(0xfff6e5, earthMode === "night" ? 0.55 : 2.55);
    sunLight.position.set(5.5, 3.5, 6.5);
    scene.add(sunLight);
    const rimLight = new THREE.DirectionalLight(0x4ea8de, earthMode === "night" ? 0.75 : 0.95);
    rimLight.position.set(-6, -2, -4);
    scene.add(rimLight);

    // Main rotating globe group
    const globeGroup = new THREE.Group();
    scene.add(globeGroup);

    const R = 1.65;

    // Load local self-hosted NASA Blue Marble, Black Marble & Topography textures
    const texLoader = new THREE.TextureLoader();
    const dayTex = texLoader.load("./assets/textures/earth-day.jpg");
    const nightTex = texLoader.load("./assets/textures/earth-night.jpg");
    const bumpTex = texLoader.load("./assets/textures/earth-bump.jpg");
    dayTex.colorSpace = THREE.SRGBColorSpace;
    nightTex.colorSpace = THREE.SRGBColorSpace;

    // 1. Photorealistic 3D Earth Sphere
    const sphereGeo = new THREE.SphereGeometry(R, 72, 72);
    const sphereMat = new THREE.MeshPhongMaterial({
      map: earthMode === "night" ? nightTex : dayTex,
      bumpMap: bumpTex,
      bumpScale: earthMode === "night" ? 0.015 : 0.048,
      specular: new THREE.Color(earthMode === "night" ? 0x223344 : 0x3b6380),
      shininess: earthMode === "night" ? 12 : 24,
      emissive: new THREE.Color(earthMode === "night" ? 0x1a150f : 0x050d18),
      emissiveMap: earthMode === "night" ? nightTex : null,
      emissiveIntensity: earthMode === "night" ? 0.65 : 0.15,
    });
    const sphereMesh = new THREE.Mesh(sphereGeo, sphereMat);
    globeGroup.add(sphereMesh);

    function applyEarthMode(mode) {
      earthMode = mode;
      if (mode === "night") {
        sphereMat.map = nightTex;
        sphereMat.emissiveMap = nightTex;
        sphereMat.emissive.setHex(0xffd28a);
        sphereMat.emissiveIntensity = 0.52;
        sphereMat.bumpScale = 0.014;
        sphereMat.specular.setHex(0x1b2b3d);
        sphereMat.shininess = 10;
        ambientLight.intensity = 1.85;
        sunLight.intensity = 0.55;
        atmoMat.uniforms.uColor.value.setHex(0x4c8dff);
        atmoMat.uniforms.uIntensity.value = 0.92;
      } else {
        sphereMat.map = dayTex;
        sphereMat.emissiveMap = null;
        sphereMat.emissive.setHex(0x06101c);
        sphereMat.emissiveIntensity = 0.22;
        sphereMat.bumpScale = 0.048;
        sphereMat.specular.setHex(0x3a6484);
        sphereMat.shininess = 24;
        ambientLight.intensity = 1.45;
        sunLight.intensity = 2.5;
        atmoMat.uniforms.uColor.value.setHex(0x5eb8ff);
        atmoMat.uniforms.uIntensity.value = 0.78;
      }
      sphereMat.needsUpdate = true;
      hudControls.querySelectorAll("[data-earth-mode]").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.earthMode === mode);
      });
    }

    // 2. Custom GLSL Fresnel Atmospheric Glow Halo Shader (Iconic Orbital Blue Rim!)
    const atmoGeo = new THREE.SphereGeometry(R * 1.075, 64, 64);
    const atmoMat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(earthMode === "night" ? 0x4c8dff : 0x5eb8ff) },
        uIntensity: { value: earthMode === "night" ? 0.92 : 0.78 },
      },
      vertexShader: `
        varying vec3 vNormal;
        varying vec3 vPositionNormal;
        void main() {
          vNormal = normalize(normalMatrix * normal);
          vPositionNormal = normalize((modelViewMatrix * vec4(position, 1.0)).xyz);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uIntensity;
        varying vec3 vNormal;
        varying vec3 vPositionNormal;
        void main() {
          float rim = pow(0.66 - dot(vNormal, -vPositionNormal), 3.2);
          gl_FragColor = vec4(uColor, clamp(rim * uIntensity, 0.0, 0.85));
        }
      `,
      side: THREE.BackSide,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
    });
    const atmoMesh = new THREE.Mesh(atmoGeo, atmoMat);
    scene.add(atmoMesh);

    // Subtle thin orbital latitude/longitude whisper lines
    const gratMat = new THREE.LineBasicMaterial({ color: 0x9ec5e8, transparent: true, opacity: 0.11 });
    for (let lat = -60; lat <= 60; lat += 30) {
      const pts = [];
      for (let lng = -180; lng <= 180; lng += 6) {
        pts.push(latLngToVec3(lat, lng, R + 0.005, THREE));
      }
      globeGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), gratMat));
    }
    for (let lng = -180; lng < 180; lng += 30) {
      const pts = [];
      for (let lat = -85; lat <= 85; lat += 6) {
        pts.push(latLngToVec3(lat, lng, R + 0.005, THREE));
      }
      globeGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), gratMat));
    }

    // 3. 32 City 3D Luminous Beacons + Floating 3D-Projected Labels
    const destById = new Map();
    const hitMeshes = [];
    const pulseRings = [];
    const floatingLabels = [];

    destinations.forEach((d) => {
      if (!d.geo?.lat || !d.geo?.lng) return;
      destById.set(d.id, d);

      const isUnlocked = d.status !== "planned";
      const isVisited = visitedSet.has(d.id);
      const isSelected = d.id === selectedId;
      const color =
        d.status === "completed"
          ? 0x34d399 // luminous jade emerald
          : d.status === "in-progress"
          ? 0xff5a3c // bright cinnabar coral
          : isVisited
          ? 0xf6c453 // warm champagne gold
          : 0x93c5fd; // cool ice blue dot

      const surfacePos = latLngToVec3(d.geo.lat, d.geo.lng, R + 0.008, THREE);
      const normal = surfacePos.clone().normalize();

      const pillarHeight = isSelected ? 0.22 : isUnlocked ? 0.17 : isVisited ? 0.12 : 0.04;
      const pillarRadius = isUnlocked || isSelected ? 0.015 : 0.01;
      const pillarGeo = new THREE.CylinderGeometry(pillarRadius * 0.55, pillarRadius, pillarHeight, 12);
      const pillarMat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: isUnlocked || isSelected ? 0.96 : 0.72,
      });
      const pillar = new THREE.Mesh(pillarGeo, pillarMat);
      pillar.position.copy(surfacePos).addScaledVector(normal, pillarHeight / 2);
      pillar.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal);
      globeGroup.add(pillar);

      // Luminous top beacon orb
      const crown = new THREE.Mesh(
        new THREE.SphereGeometry(isUnlocked || isSelected ? 0.028 : 0.016, 14, 14),
        new THREE.MeshBasicMaterial({ color: isUnlocked || isSelected ? 0xffffff : color })
      );
      crown.position.copy(surfacePos).addScaledVector(normal, pillarHeight);
      globeGroup.add(crown);

      // Animated pulse ring for active/unlocked/selected cities
      if (isUnlocked || isSelected || isVisited) {
        const ringGeo = new THREE.RingGeometry(0.024, 0.042, 28);
        const ringMat = new THREE.MeshBasicMaterial({
          color,
          transparent: true,
          opacity: 0.85,
          side: THREE.DoubleSide,
        });
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.position.copy(surfacePos).addScaledVector(normal, 0.006);
        ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
        globeGroup.add(ring);
        pulseRings.push({ mesh: ring, phase: Math.random() * Math.PI * 2 });
      }

      // Floating HTML city badge for key hubs & unlocked cities
      if (isUnlocked || isSelected || isVisited || KEY_LABEL_IDS.has(d.id)) {
        const lbl = document.createElement("button");
        lbl.type = "button";
        lbl.className = `globe-city-tag ${isUnlocked ? "unlocked" : ""} ${isSelected ? "selected" : ""}`;
        lbl.textContent = d.name;
        lbl.addEventListener("click", (ev) => {
          ev.stopPropagation();
          flyToCity(d.id);
          if (onSelectCity) onSelectCity(d.id);
        });
        labelLayer.appendChild(lbl);
        const anchorPos = surfacePos.clone().addScaledVector(normal, pillarHeight + 0.04);
        floatingLabels.push({ el: lbl, localPos: anchorPos, localNormal: normal.clone(), priority: isUnlocked || isSelected ? 2 : 1 });
      }

      // Enlarged invisible hit target
      const hitMesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.072, 10, 10),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      hitMesh.position.copy(surfacePos).addScaledVector(normal, Math.min(pillarHeight, 0.09));
      hitMesh.userData = { city: d };
      globeGroup.add(hitMesh);
      hitMeshes.push(hitMesh);
    });

    // 4. 3D Curved Luminous Bezier Flight Arcs + Traveling Comets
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
        .multiplyScalar(R + 0.14 + dist * 0.3);

      const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
      const isBothUnlocked = a.status !== "planned" && b.status !== "planned";
      const isOneUnlocked = a.status !== "planned" || b.status !== "planned";

      if (isOneUnlocked) {
        const tubeGeo = new THREE.TubeGeometry(curve, 44, isBothUnlocked ? 0.011 : 0.0062, 8, false);
        const tubeMat = new THREE.MeshBasicMaterial({
          color: isBothUnlocked ? 0xff6b4a : 0xf6c453,
          transparent: true,
          opacity: isBothUnlocked ? 0.95 : 0.58,
        });
        globeGroup.add(new THREE.Mesh(tubeGeo, tubeMat));

        const comet = new THREE.Mesh(
          new THREE.SphereGeometry(isBothUnlocked ? 0.025 : 0.016, 12, 12),
          new THREE.MeshBasicMaterial({ color: 0xfff5d6 })
        );
        globeGroup.add(comet);
        arcTravelers.push({
          mesh: comet,
          curve,
          t: Math.random(),
          speed: isBothUnlocked ? 0.0046 : 0.0026,
        });
      } else {
        const pts = curve.getPoints(36);
        const lineMat = new THREE.LineBasicMaterial({
          color: 0x7dd3fc,
          transparent: true,
          opacity: 0.28,
        });
        globeGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), lineMat));
      }
    });

    function targetRotationForLatLng(lat, lng) {
      const rotY = -((lng + 90) * Math.PI) / 180;
      const rotX = (lat * Math.PI) / 180;
      return { x: Math.max(-1.1, Math.min(1.1, rotX)), y: rotY };
    }

    // Focus initially on China Mainland + HK/Macau (~32°N, 108°E)
    const initDest = destById.get(selectedId);
    const startRot = initDest
      ? targetRotationForLatLng(initDest.geo.lat, initDest.geo.lng)
      : targetRotationForLatLng(32.0, 108.0);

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

    // Bind HUD Day/Night Earth toggle + Reset China button
    hudControls.querySelectorAll("[data-earth-mode]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        applyEarthMode(btn.dataset.earthMode);
      });
    });
    hudControls.querySelector("[data-globe-reset]")?.addEventListener("click", (e) => {
      e.stopPropagation();
      resetView();
    });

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
        targetRotY += dx * 0.0062;
        targetRotX = Math.max(-1.15, Math.min(1.15, targetRotX + dy * 0.0062));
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
      targetZoom = Math.max(3.3, Math.min(8.5, targetZoom + e.deltaY * 0.0025));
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
      const diff = ((t.y - targetRotY + Math.PI) % (Math.PI * 2)) - Math.PI;
      targetRotY += diff < -Math.PI ? diff + Math.PI * 2 : diff;
      targetZoom = Math.max(4.15, baseZoom - 1.25);
    }

    function resetView() {
      autoDrift = true;
      const t = targetRotationForLatLng(32.0, 108.0);
      targetRotX = t.x;
      const diff = ((t.y - targetRotY + Math.PI) % (Math.PI * 2)) - Math.PI;
      targetRotY += diff < -Math.PI ? diff + Math.PI * 2 : diff;
      targetZoom = baseZoom;
    }

    let rafId = 0;
    let resizeRaf = 0;
    let alive = true;
    let curW = width;
    let curH = height;

    const resizeObs = new ResizeObserver(() => {
      if (!alive || resizeRaf) return;
      resizeRaf = requestAnimationFrame(() => {
        resizeRaf = 0;
        if (!alive) return;
        curW = containerEl.clientWidth || 720;
        curH = containerEl.clientHeight || 480;
        camera.aspect = curW / Math.max(curH, 1);
        camera.updateProjectionMatrix();
        renderer.setSize(curW, curH);
      });
    });
    resizeObs.observe(containerEl);

    const worldVec = new THREE.Vector3();
    const worldNorm = new THREE.Vector3();
    const camDir = new THREE.Vector3();
    const normalMat = new THREE.Matrix3();

    function animate() {
      if (!alive) return;
      rafId = requestAnimationFrame(animate);

      if (autoDrift && !isDragging) {
        targetRotY += 0.00025;
      }
      rotX += (targetRotX - rotX) * 0.085;
      rotY += (targetRotY - rotY) * 0.085;
      globeGroup.rotation.x = rotX;
      globeGroup.rotation.y = rotY;
      stars.rotation.y += 0.00012;
      camera.position.z += (targetZoom - camera.position.z) * 0.085;

      const now = performance.now() * 0.0022;
      for (const p of pulseRings) {
        const s = 1 + ((now + p.phase) % 2.2) * 0.72;
        p.mesh.scale.set(s, s, 1);
        p.mesh.material.opacity = Math.max(0, 0.85 - ((now + p.phase) % 2.2) * 0.39);
      }
      for (const tr of arcTravelers) {
        tr.t = (tr.t + tr.speed) % 1;
        tr.mesh.position.copy(tr.curve.getPoint(tr.t));
      }

      // Project floating 3D city labels cleanly & hide back-facing ones
      globeGroup.updateMatrixWorld();
      normalMat.getNormalMatrix(globeGroup.matrixWorld);
      for (const item of floatingLabels) {
        worldVec.copy(item.localPos).applyMatrix4(globeGroup.matrixWorld);
        worldNorm.copy(item.localNormal).applyMatrix3(normalMat).normalize();
        camDir.copy(camera.position).sub(worldVec).normalize();
        const facing = worldNorm.dot(camDir);
        if (facing > 0.22) {
          worldVec.project(camera);
          const sx = (worldVec.x * 0.5 + 0.5) * curW;
          const sy = (-worldVec.y * 0.5 + 0.5) * curH;
          item.el.style.opacity = String(Math.min(1, (facing - 0.22) * 2.6));
          item.el.style.transform = `translate(-50%, -100%) translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0)`;
          item.el.style.pointerEvents = "auto";
        } else {
          item.el.style.opacity = "0";
          item.el.style.pointerEvents = "none";
        }
      }

      renderer.render(scene, camera);
    }
    animate();

    return {
      flyToCity,
      resetView,
      setEarthMode: applyEarthMode,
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
   * Zero-dependency 3D Orthographic Spherical Canvas Fallback (if WebGL disabled)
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

      const cx = w / 2, cy = h / 2;
      const r = Math.min(w, h) * 0.4;
      const grad = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.3, r * 0.1, cx, cy, r);
      grad.addColorStop(0, "#1d4e78");
      grad.addColorStop(1, "#0b223a");

      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.strokeStyle = "rgba(125, 211, 252, 0.5)";
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.strokeStyle = "rgba(147, 197, 253, 0.7)";
      ctx.lineWidth = 1.4;
      LAND_POLYGONS.forEach((poly) => {
        ctx.beginPath();
        let started = false;
        poly.forEach(([la, lo]) => {
          const p = project(la, lo, r, cx, cy);
          if (p.z > 0) {
            if (!started) { ctx.moveTo(p.x, p.y); started = true; }
            else ctx.lineTo(p.x, p.y);
          } else started = false;
        });
        ctx.stroke();
      });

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
        ctx.fillStyle = d.status === "completed" ? "#34d399" : unlocked ? "#ff5a3c" : isV ? "#f6c453" : "#93c5fd";
        ctx.fill();
        if (unlocked || d.id === selectedId) {
          ctx.fillStyle = "#f8fafc";
          ctx.font = '600 11px "PingFang SC", sans-serif';
          ctx.fillText(d.name, p.x + 8, p.y + 4);
        }
      });

      if (!dragging) rotLng += 0.06;
      requestAnimationFrame(draw);
    }

    canvas.addEventListener("pointerdown", (e) => { dragging = true; lx = e.clientX; ly = e.clientY; });
    window.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      rotLng -= (e.clientX - lx) * 0.35;
      rotLat = Math.max(-60, Math.min(60, rotLat + (e.clientY - ly) * 0.35));
      lx = e.clientX; ly = e.clientY;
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
        if (d?.geo) { rotLat = d.geo.lat; rotLng = d.geo.lng; }
      },
      resetView() { rotLat = 32.0; rotLng = 108.0; },
      destroy() { alive = false; },
    };
  }

  window.TravelGlobe3D = { mountGlobe };
})();
