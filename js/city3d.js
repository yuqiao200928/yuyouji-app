/**
 * 瑜游记 (yuyouji.app) · 单城 3D 标志地标建筑微缩馆引擎
 *
 * - 本地同源 Three.js r160 驱动（./vendor/three.min.js），零大文件卡顿，60fps 丝滑渲染
 * - 支持三种展陈质感实时切换：「实景光影」·「蓝调夜景」·「建筑白模」
 * - 支持 360° 惯性拖拽旋转、滚轮缩放、视角一键切换、点击 3D 地标浮空标签平滑推近
 * - 内置精细建筑雕塑模型：
 *   1) 香港：维多利亚港动态水波 + 中银大厦（几何斜撑）+ IFC 二期 + 中环广场 + 旋转摩天轮 + 太平山等高线浮雕 + 绕港动态天星小轮
 *   2) 西安：七层楼阁式大雁塔（须弥座/券门/叠涩出檐/宝刹）+ 明代永宁门城墙（垛口/券洞）与重檐箭楼 + 夜景红灯笼矩阵
 *   3) 通用东方山水亭台微缩沙盘：自动适配未来 5 小时迭代新增的所有城市
 */

(function () {
  let threePromise = null;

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
      const ok = await loadScript("./vendor/three.min.js");
      if (ok && window.THREE) return window.THREE;
      const cdnOk = await loadScript("https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.min.js");
      return cdnOk && window.THREE ? window.THREE : null;
    })();
    return threePromise;
  }

  function getCityDioramaMeta(cityId, cityName) {
    if (cityId === "hong-kong") {
      return {
        title: "香港 · 维港立体天际线与天星小轮微缩馆",
        subtitle: "中银大厦 · 国际金融中心 IFC · 旋转摩天轮 · 太平山等高线 · 动态航行天星小轮",
        presets: [
          { id: "overview", label: "维港全景", theta: 0.56, phi: 1.0, dist: 15.8, target: [0, 1.55, -0.15] },
          { id: "skyline", label: "中银与 IFC", theta: 0.18, phi: 1.08, dist: 11.4, target: [0.15, 2.35, -0.75] },
          { id: "ferry", label: "天星小轮特写", theta: -0.45, phi: 1.14, dist: 8.6, target: [0.2, 0.55, 1.5] },
        ],
      };
    }
    if (cityId === "xian") {
      return {
        title: "西安 · 大雁塔与永宁门明城墙微缩馆",
        subtitle: "七层楼阁式大雁塔 · 须弥座与叠涩出檐 · 永宁门重檐箭楼 · 明代垛口城墙与暮色灯笼",
        presets: [
          { id: "overview", label: "古都全景", theta: 0.62, phi: 1.0, dist: 15.5, target: [-0.15, 1.7, 0.1] },
          { id: "pagoda", label: "大雁塔近景", theta: 0.32, phi: 1.06, dist: 10.6, target: [-2.0, 2.55, -0.5] },
          { id: "gate", label: "永宁门箭楼", theta: -0.35, phi: 1.1, dist: 9.8, target: [1.65, 1.6, 0.9] },
        ],
      };
    }
    if (cityId === "hongcun") {
      return {
        title: "宏村 · 月沼南湖与粉墙黛瓦微缩馆",
        subtitle: "半月形月沼倒影 · 阶梯马头墙徽派老宅 · 乐叙堂红灯笼 · 南湖画桥石拱与雷岗远山",
        presets: [
          { id: "overview", label: "水墨全村", theta: 0.54, phi: 1.0, dist: 14.8, target: [0, 1.1, 0.15] },
          { id: "yuezhao", label: "月沼马头墙", theta: 0.08, phi: 1.08, dist: 9.2, target: [-0.2, 1.05, -0.75] },
          { id: "bridge", label: "南湖画桥", theta: -0.52, phi: 1.12, dist: 8.8, target: [0.35, 0.65, 1.9] },
        ],
      };
    }
    if (cityId === "macau") {
      return {
        title: "澳门 · 大三巴牌坊与东望洋灯塔微缩馆",
        subtitle: "五层巴洛克花岗岩立面与石阶 · 葡式波浪碎石广场 · 恋爱巷粉彩骑楼 · 东望洋灯塔旋转光束",
        presets: [
          { id: "overview", label: "世遗全景", theta: 0.52, phi: 1.0, dist: 15.2, target: [0, 1.6, 0.1] },
          { id: "stpauls", label: "大三巴牌坊", theta: 0.12, phi: 1.06, dist: 9.6, target: [-1.15, 2.25, -0.55] },
          { id: "guia", label: "东望洋灯塔", theta: -0.42, phi: 1.04, dist: 9.8, target: [2.25, 2.15, -0.75] },
        ],
      };
    }
    return {
      title: `${cityName || "山海"} · 东方山水亭台等高线微缩沙盘`,
      subtitle: "层叠山水地形浮雕 · 溪流水脉 · 八角重檐观景亭 · 石拱桥建筑白模",
      presets: [
        { id: "overview", label: "山水全景", theta: 0.65, phi: 0.98, dist: 11.8, target: [0, 0.9, 0] },
        { id: "pavilion", label: "山顶亭台", theta: 0.15, phi: 1.1, dist: 7.8, target: [-0.8, 1.7, -0.6] },
        { id: "bridge", label: "溪桥近景", theta: -0.55, phi: 1.12, dist: 8.0, target: [1.1, 0.6, 1.1] },
      ],
    };
  }

  // Helper: register material with 3 visual mode presets (editorial / night / plaster)
  function createMaterialRegistry(THREE) {
    const entries = [];
    function reg(cfg) {
      const mat = new THREE.MeshStandardMaterial({
        color: cfg.editorial.color,
        roughness: cfg.editorial.roughness ?? 0.65,
        metalness: cfg.editorial.metalness ?? 0.08,
        emissive: new THREE.Color(cfg.editorial.emissive ?? 0x000000),
        emissiveIntensity: cfg.editorial.emissiveIntensity ?? 0,
        transparent: Boolean(cfg.transparent),
        opacity: cfg.opacity ?? 1,
      });
      entries.push({ mat, cfg });
      return mat;
    }
    function applyMode(mode) {
      for (const { mat, cfg } of entries) {
        const s = cfg[mode] || cfg.editorial;
        mat.color.setHex(s.color);
        mat.roughness = s.roughness ?? 0.65;
        mat.metalness = s.metalness ?? 0.08;
        mat.emissive.setHex(s.emissive ?? 0x000000);
        mat.emissiveIntensity = s.emissiveIntensity ?? 0;
        if (s.opacity != null) mat.opacity = s.opacity;
      }
    }
    return { reg, applyMode };
  }

  function addBox(parent, THREE, w, h, d, mat, x, y, z, castShadow = true) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow = castShadow;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  function addEdges(mesh, THREE, color, opacity = 0.35) {
    const edges = new THREE.EdgesGeometry(mesh.geometry, 18);
    const line = new THREE.LineSegments(
      edges,
      new THREE.LineBasicMaterial({ color, transparent: true, opacity })
    );
    mesh.add(line);
    return line;
  }

  // =========================================================================
  // MODEL 1: HONG KONG — VICTORIA HARBOUR SKYLINE + ROTATING WHEEL + STAR FERRY
  // =========================================================================
  function buildHongKongDiorama(root, THREE, matReg) {
    const animators = [];
    const labels = [];

    const plinthMat = matReg.reg({
      editorial: { color: 0x3b312a, roughness: 0.78, metalness: 0.08 },
      night: { color: 0x1a1c22, roughness: 0.8, metalness: 0.12 },
      plaster: { color: 0xd8d1c5, roughness: 0.9, metalness: 0.02 },
    });
    const landMat = matReg.reg({
      editorial: { color: 0xebe4d6, roughness: 0.88 },
      night: { color: 0x262b36, roughness: 0.86 },
      plaster: { color: 0xf4efe6, roughness: 0.92 },
    });
    const hillMat = matReg.reg({
      editorial: { color: 0x5c7c66, roughness: 0.9 },
      night: { color: 0x1e302c, roughness: 0.9 },
      plaster: { color: 0xe9e2d6, roughness: 0.94 },
    });
    const waterMat = matReg.reg({
      editorial: { color: 0x2a6f74, roughness: 0.22, metalness: 0.35, opacity: 0.92 },
      night: { color: 0x0c243a, roughness: 0.16, metalness: 0.5, emissive: 0x071828, emissiveIntensity: 0.5, opacity: 0.95 },
      plaster: { color: 0xdbe2e3, roughness: 0.35, metalness: 0.12, opacity: 0.88 },
      transparent: true,
    });
    const glassTallMat = matReg.reg({
      editorial: { color: 0xdbe7ec, roughness: 0.25, metalness: 0.38 },
      night: { color: 0x293b52, roughness: 0.3, metalness: 0.45, emissive: 0x3b5978, emissiveIntensity: 0.35 },
      plaster: { color: 0xf8f4ec, roughness: 0.88, metalness: 0.02 },
    });
    const bocMat = matReg.reg({
      editorial: { color: 0xc2d5e0, roughness: 0.22, metalness: 0.48 },
      night: { color: 0x1e354d, roughness: 0.25, metalness: 0.5, emissive: 0x2b567a, emissiveIntensity: 0.4 },
      plaster: { color: 0xfbf8f2, roughness: 0.86, metalness: 0.02 },
    });
    const towerWarmMat = matReg.reg({
      editorial: { color: 0xe6dccb, roughness: 0.48, metalness: 0.16 },
      night: { color: 0x2f3542, roughness: 0.45, metalness: 0.25, emissive: 0x4d3f2a, emissiveIntensity: 0.32 },
      plaster: { color: 0xf2ece2, roughness: 0.9, metalness: 0.02 },
    });
    const glowWindowMat = matReg.reg({
      editorial: { color: 0xf7e7c4, roughness: 0.4, emissive: 0xf2d28b, emissiveIntensity: 0.14 },
      night: { color: 0xffe4a0, roughness: 0.2, emissive: 0xffc864, emissiveIntensity: 1.7 },
      plaster: { color: 0xe2dbd0, roughness: 0.9, emissive: 0x000000, emissiveIntensity: 0 },
    });
    const ferryGreenMat = matReg.reg({
      editorial: { color: 0x1f6b56, roughness: 0.5 },
      night: { color: 0x268268, roughness: 0.45, emissive: 0x114535, emissiveIntensity: 0.45 },
      plaster: { color: 0xd2ccc0, roughness: 0.9 },
    });
    const accentGoldMat = matReg.reg({
      editorial: { color: 0xc89a4b, roughness: 0.38, metalness: 0.55 },
      night: { color: 0xffd27d, roughness: 0.3, metalness: 0.4, emissive: 0xffb84d, emissiveIntensity: 1.1 },
      plaster: { color: 0xe5dfd3, roughness: 0.88, metalness: 0.04 },
    });

    // 1. Stepped Museum Plinth + Victoria Harbour Basin
    addBox(root, THREE, 10.2, 0.42, 7.2, plinthMat, 0, -0.22, 0, false);
    addBox(root, THREE, 9.7, 0.16, 3.6, landMat, 0, 0.06, -1.55, false); // Hong Kong Island shoreline
    addBox(root, THREE, 9.7, 0.09, 0.22, accentGoldMat, 0, 0.13, 0.26, false); // Waterfront quay edge

    // Animated Victoria Harbour water surface
    const waterGeo = new THREE.PlaneGeometry(9.65, 3.35, 32, 14);
    waterGeo.rotateX(-Math.PI / 2);
    const waterMesh = new THREE.Mesh(waterGeo, waterMat);
    waterMesh.position.set(0, 0.03, 1.82);
    waterMesh.receiveShadow = true;
    root.add(waterMesh);
    const baseWaterY = new Float32Array(waterGeo.attributes.position.count);
    for (let i = 0; i < baseWaterY.length; i++) baseWaterY[i] = waterGeo.attributes.position.getY(i);
    animators.push((t) => {
      const pos = waterGeo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const z = pos.getZ(i);
        pos.setY(i, baseWaterY[i] + Math.sin(x * 1.1 + t * 1.8) * 0.018 + Math.cos(z * 1.4 - t * 1.4) * 0.014);
      }
      pos.needsUpdate = true;
    });

    // 2. Victoria Peak Topographic Contour Terraces + Peak Tower behind Central
    const peakGroup = new THREE.Group();
    peakGroup.position.set(-0.5, 0.14, -2.55);
    const terraceSpecs = [
      [4.5, 0.3, 1.4, 0, 0.15, 0],
      [3.5, 0.32, 1.15, -0.2, 0.46, -0.12],
      [2.5, 0.34, 0.92, -0.35, 0.78, -0.18],
      [1.6, 0.3, 0.68, -0.4, 1.08, -0.22],
    ];
    terraceSpecs.forEach(([w, h, d, x, y, z]) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.45, w * 0.52, h, 7), hillMat);
      m.scale.set(1, 1, d / (w * 0.5));
      m.position.set(x, y, z);
      m.castShadow = true;
      m.receiveShadow = true;
      peakGroup.add(m);
    });
    // Peak Tower (iconic wok-shaped bowl crown)
    addBox(peakGroup, THREE, 0.42, 0.22, 0.24, towerWarmMat, -0.4, 1.32, -0.22);
    const peakBowl = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.26, 0.14, 4), glowWindowMat);
    peakBowl.rotation.y = Math.PI / 4;
    peakBowl.position.set(-0.4, 1.49, -0.22);
    peakGroup.add(peakBowl);
    root.add(peakGroup);
    labels.push({ name: "太平山 · 凌霄阁", pos: new THREE.Vector3(-0.9, 1.95, -2.7), preset: "overview" });

    // 3. Two IFC (International Finance Centre — Tallest Iconic Tapered Tower)
    const ifcGroup = new THREE.Group();
    ifcGroup.position.set(-1.35, 0.14, -0.62);
    const ifcCore = addBox(ifcGroup, THREE, 0.82, 4.15, 0.82, glassTallMat, 0, 2.08, 0);
    addEdges(ifcCore, THREE, 0x8ea8b8, 0.35);
    addBox(ifcGroup, THREE, 0.68, 0.72, 0.68, glassTallMat, 0, 4.5, 0);
    // Signature crown notches & illuminated vertical ribs
    for (const dx of [-0.28, 0.28]) {
      for (const dz of [-0.28, 0.28]) {
        addBox(ifcGroup, THREE, 0.1, 0.34, 0.1, accentGoldMat, dx, 4.98, dz);
      }
    }
    for (let ly = 0.7; ly <= 4.3; ly += 0.65) {
      addBox(ifcGroup, THREE, 0.85, 0.055, 0.85, glowWindowMat, 0, ly, 0, false);
    }
    root.add(ifcGroup);
    labels.push({ name: "国际金融中心 IFC", pos: new THREE.Vector3(-1.35, 5.15, -0.62), preset: "skyline" });

    // 4. Bank of China Tower (I.M. Pei's 4-Quadrant Stepped Triangular Prisms + Twin Spires!)
    const bocGroup = new THREE.Group();
    bocGroup.position.set(1.25, 0.14, -0.82);
    const quadOffsets = [
      [-0.22, -0.22, 4.05],
      [0.22, -0.22, 3.25],
      [0.22, 0.22, 2.45],
      [-0.22, 0.22, 1.75],
    ];
    quadOffsets.forEach(([ox, oz, h]) => {
      const m = addBox(bocGroup, THREE, 0.43, h, 0.43, bocMat, ox, h / 2, oz);
      addEdges(m, THREE, 0x6ea3c2, 0.55);
      // Sloped crystalline prism roof cap
      const capGeo = new THREE.ConeGeometry(0.305, 0.46, 4);
      capGeo.rotateY(Math.PI / 4);
      const cap = new THREE.Mesh(capGeo, bocMat);
      cap.position.set(ox, h + 0.23, oz);
      cap.castShadow = true;
      addEdges(cap, THREE, 0x8cc2e0, 0.6);
      bocGroup.add(cap);
    });
    // Illuminated diagonal X-bracing highlights + twin rooftop antenna spires
    addBox(bocGroup, THREE, 0.88, 0.04, 0.88, glowWindowMat, 0, 1.75, 0, false);
    addBox(bocGroup, THREE, 0.88, 0.04, 0.88, glowWindowMat, 0, 2.45, 0, false);
    for (const sx of [-0.32, -0.12]) {
      const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.025, 0.95, 8), accentGoldMat);
      spire.position.set(sx, 4.78, -0.22);
      bocGroup.add(spire);
    }
    root.add(bocGroup);
    labels.push({ name: "中银大厦", pos: new THREE.Vector3(1.25, 5.15, -0.82), preset: "skyline" });

    // 5. Central Plaza (Triangular Chamfered Tower with Spire) & HSBC + Supporting Skyline Cluster
    const cpGroup = new THREE.Group();
    cpGroup.position.set(2.95, 0.14, -0.7);
    const cpBody = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.46, 3.25, 6), towerWarmMat);
    cpBody.position.y = 1.625;
    cpBody.castShadow = true;
    addEdges(cpBody, THREE, 0xa89b88, 0.3);
    cpGroup.add(cpBody);
    const cpCap = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.65, 6), glowWindowMat);
    cpCap.position.y = 3.55;
    cpGroup.add(cpCap);
    const cpSpire = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.024, 0.7, 6), accentGoldMat);
    cpSpire.position.y = 4.18;
    cpGroup.add(cpSpire);
    root.add(cpGroup);

    // Supporting architectural skyline blocks (HSBC, Jardine House, Exchange Square, Wan Chai cluster)
    const fillers = [
      [0.08, -0.95, 0.78, 2.25, 0.62, towerWarmMat], // HSBC Main Building
      [-2.45, -0.78, 0.62, 2.55, 0.62, towerWarmMat], // Exchange Square
      [-3.35, -1.05, 0.66, 2.05, 0.56, glassTallMat], // Sheung Wan cluster
      [-0.55, -1.35, 0.56, 1.85, 0.52, towerWarmMat],
      [2.12, -1.25, 0.58, 2.1, 0.54, glassTallMat],
      [3.72, -1.12, 0.6, 1.8, 0.55, towerWarmMat],
      [-2.1, -1.6, 0.52, 1.5, 0.48, towerWarmMat],
      [0.65, -1.55, 0.52, 1.65, 0.5, glassTallMat],
    ];
    fillers.forEach(([x, z, w, h, d, mat]) => {
      const m = addBox(root, THREE, w, h, d, mat, x, 0.14 + h / 2, z);
      addEdges(m, THREE, 0x999082, 0.22);
      addBox(root, THREE, w + 0.02, 0.045, d + 0.02, glowWindowMat, x, 0.14 + h * 0.68, z, false);
    });

    // 6. Rotating Hong Kong Observation Wheel (中环摩天轮) on Waterfront Promenade
    const wheelRoot = new THREE.Group();
    wheelRoot.position.set(0.32, 0.14, 0.02);
    // A-frame support legs
    for (const side of [-0.14, 0.14]) {
      const legA = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.025, 0.92, 6), accentGoldMat);
      legA.position.set(-0.22, 0.44, side);
      legA.rotation.z = -0.26;
      wheelRoot.add(legA);
      const legB = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.025, 0.92, 6), accentGoldMat);
      legB.position.set(0.22, 0.44, side);
      legB.rotation.z = 0.26;
      wheelRoot.add(legB);
    }
    const wheelSpin = new THREE.Group();
    wheelSpin.position.set(0, 0.86, 0);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.66, 0.024, 10, 40), accentGoldMat);
    wheelSpin.add(rim);
    const innerRim = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.012, 8, 32), glowWindowMat);
    wheelSpin.add(innerRim);
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2;
      const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 1.32, 6), accentGoldMat);
      spoke.rotation.z = ang;
      wheelSpin.add(spoke);
      const pod = new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 8), glowWindowMat);
      pod.position.set(Math.cos(ang) * 0.66, Math.sin(ang) * 0.66, 0);
      wheelSpin.add(pod);
    }
    wheelRoot.add(wheelSpin);
    root.add(wheelRoot);
    animators.push((t) => {
      wheelSpin.rotation.z = -t * 0.36;
    });
    labels.push({ name: "香港摩天轮", pos: new THREE.Vector3(0.32, 1.85, 0.02), preset: "ferry" });

    // 7. Animated Miniature Star Ferry (天星小轮) Gliding Across Victoria Harbour!
    const ferryGroup = new THREE.Group();
    const hull = addBox(ferryGroup, THREE, 0.92, 0.14, 0.34, ferryGreenMat, 0, 0.09, 0);
    addEdges(hull, THREE, 0xffffff, 0.3);
    addBox(ferryGroup, THREE, 0.76, 0.16, 0.3, landMat, 0, 0.23, 0); // Cream upper cabin
    addBox(ferryGroup, THREE, 0.72, 0.045, 0.32, glowWindowMat, 0, 0.22, 0, false); // Glowing cabin windows
    addBox(ferryGroup, THREE, 0.78, 0.04, 0.32, ferryGreenMat, 0, 0.33, 0); // Green roof
    const funnel = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.16, 10), accentGoldMat);
    funnel.position.set(0, 0.41, 0);
    ferryGroup.add(funnel);
    // Expanding water wake ring beneath Star Ferry
    const wakeGeo = new THREE.RingGeometry(0.28, 0.38, 24);
    wakeGeo.rotateX(-Math.PI / 2);
    const wakeMat = new THREE.MeshBasicMaterial({ color: 0xe6f7f5, transparent: true, opacity: 0.45, side: THREE.DoubleSide });
    const wake = new THREE.Mesh(wakeGeo, wakeMat);
    wake.position.set(-0.42, 0.04, 0);
    ferryGroup.add(wake);
    root.add(ferryGroup);

    const ferryLabelAnchor = new THREE.Vector3(0, 0.75, 1.8);
    labels.push({ name: "天星小轮（实时航行）", pos: ferryLabelAnchor, preset: "ferry" });

    animators.push((t) => {
      const a = t * 0.28;
      const fx = Math.cos(a) * 2.7;
      const fz = 1.82 + Math.sin(a * 2) * 0.62;
      const dx = -Math.sin(a) * 2.7 * 0.28;
      const dz = Math.cos(a * 2) * 0.62 * 0.56;
      ferryGroup.position.set(fx, 0.03 + Math.sin(t * 2.4) * 0.015, fz);
      ferryGroup.rotation.y = Math.atan2(-dz, dx);
      const ws = 1 + (t * 0.7 % 1) * 0.8;
      wake.scale.set(ws, ws, 1);
      wakeMat.opacity = Math.max(0, 0.48 - (t * 0.7 % 1) * 0.48);
      ferryLabelAnchor.set(fx, 0.82, fz);
    });

    return { animators, labels };
  }

  // =========================================================================
  // MODEL 2: XI'AN — 7-STORY GIANT WILD GOOSE PAGODA + YONGNINGMEN CITY WALL
  // =========================================================================
  function buildXianDiorama(root, THREE, matReg) {
    const animators = [];
    const labels = [];

    const plinthMat = matReg.reg({
      editorial: { color: 0x3b2f28, roughness: 0.8, metalness: 0.06 },
      night: { color: 0x1a1718, roughness: 0.82 },
      plaster: { color: 0xd9d1c4, roughness: 0.9 },
    });
    const plazaMat = matReg.reg({
      editorial: { color: 0xebe3d3, roughness: 0.88 },
      night: { color: 0x262328, roughness: 0.88 },
      plaster: { color: 0xf4efe6, roughness: 0.92 },
    });
    const pagodaBrickMat = matReg.reg({
      editorial: { color: 0xc59a6d, roughness: 0.76 },
      night: { color: 0x8f6642, roughness: 0.72, emissive: 0x6b431d, emissiveIntensity: 0.42 },
      plaster: { color: 0xf7f2e8, roughness: 0.9 },
    });
    const pagodaEaveMat = matReg.reg({
      editorial: { color: 0xa67c52, roughness: 0.8 },
      night: { color: 0x785334, roughness: 0.76, emissive: 0x523112, emissiveIntensity: 0.35 },
      plaster: { color: 0xeae3d6, roughness: 0.92 },
    });
    const wallBrickMat = matReg.reg({
      editorial: { color: 0x73706b, roughness: 0.88 },
      night: { color: 0x32343c, roughness: 0.86 },
      plaster: { color: 0xeae4da, roughness: 0.92 },
    });
    const crimsonTimberMat = matReg.reg({
      editorial: { color: 0xa83226, roughness: 0.62 },
      night: { color: 0x9c2c20, roughness: 0.55, emissive: 0x5c140c, emissiveIntensity: 0.48 },
      plaster: { color: 0xe6ded2, roughness: 0.9 },
    });
    const darkRoofMat = matReg.reg({
      editorial: { color: 0x383c42, roughness: 0.72, metalness: 0.14 },
      night: { color: 0x20252e, roughness: 0.65, metalness: 0.2 },
      plaster: { color: 0xdad3c6, roughness: 0.9 },
    });
    const lanternMat = matReg.reg({
      editorial: { color: 0xd94530, roughness: 0.4, emissive: 0xd94530, emissiveIntensity: 0.35 },
      night: { color: 0xff6e40, roughness: 0.2, emissive: 0xff5a2b, emissiveIntensity: 2.2 },
      plaster: { color: 0xe8e0d2, roughness: 0.9, emissive: 0x000000, emissiveIntensity: 0 },
    });
    const goldMat = matReg.reg({
      editorial: { color: 0xc99642, roughness: 0.36, metalness: 0.55 },
      night: { color: 0xffd073, roughness: 0.28, metalness: 0.45, emissive: 0xffb340, emissiveIntensity: 1.15 },
      plaster: { color: 0xede7db, roughness: 0.86 },
    });
    const moatMat = matReg.reg({
      editorial: { color: 0x3b726f, roughness: 0.24, metalness: 0.3, opacity: 0.9 },
      night: { color: 0x102536, roughness: 0.18, metalness: 0.45, opacity: 0.95 },
      plaster: { color: 0xdce2e1, roughness: 0.35, opacity: 0.88 },
      transparent: true,
    });
    const treeMat = matReg.reg({
      editorial: { color: 0x45694e, roughness: 0.9 },
      night: { color: 0x1d3326, roughness: 0.9 },
      plaster: { color: 0xe5dfd4, roughness: 0.94 },
    });

    // 1. Stepped Plinth + Chang'an Tang Grid Plaza + Moat Strip
    addBox(root, THREE, 10.2, 0.42, 7.2, plinthMat, 0, -0.22, 0, false);
    addBox(root, THREE, 9.7, 0.16, 6.7, plazaMat, 0, 0.06, 0, false);
    // Moat strip in front of Yongningmen
    addBox(root, THREE, 9.6, 0.06, 0.92, moatMat, 0, 0.12, 2.75, false);
    // Stone axial bridge across moat
    addBox(root, THREE, 1.15, 0.12, 1.05, pagodaEaveMat, 1.65, 0.16, 2.75);

    // 2. GIANT WILD GOOSE PAGODA (大雁塔 — Authentic 7-Story Tang Pavilion Pagoda!)
    const pagoda = new THREE.Group();
    pagoda.position.set(-2.05, 0.14, -0.55);

    // Stepped Sumeru stone base pedestal (须弥座台基) + 4-sided stairs
    addBox(pagoda, THREE, 3.05, 0.24, 3.05, wallBrickMat, 0, 0.12, 0);
    addBox(pagoda, THREE, 2.55, 0.2, 2.55, pagodaEaveMat, 0, 0.34, 0);
    for (const [sx, sz, sw, sd] of [[0, 1.56, 0.58, 0.36], [0, -1.56, 0.58, 0.36], [1.56, 0, 0.36, 0.58], [-1.56, 0, 0.36, 0.58]]) {
      addBox(pagoda, THREE, sw, 0.22, sd, pagodaEaveMat, sx, 0.11, sz);
    }

    // 7 authentic diminishing square pavilion tiers with arched doorways & corbelled eaves
    const tierWidths = [1.72, 1.52, 1.34, 1.17, 1.01, 0.87, 0.74];
    const tierHeights = [0.64, 0.56, 0.5, 0.45, 0.41, 0.37, 0.34];
    let curY = 0.44;
    tierWidths.forEach((w, idx) => {
      const h = tierHeights[idx];
      const body = addBox(pagoda, THREE, w, h, w, pagodaBrickMat, 0, curY + h / 2, 0);
      addEdges(body, THREE, 0x805e3b, 0.28);

      // Arched Tang doorways (券门) on front & back & sides
      const doorW = w * 0.22;
      const doorH = h * 0.52;
      addBox(pagoda, THREE, doorW, doorH, w + 0.03, darkRoofMat, 0, curY + doorH / 2 + 0.04, 0, false);
      addBox(pagoda, THREE, w + 0.03, doorH, doorW, darkRoofMat, 0, curY + doorH / 2 + 0.04, 0, false);

      // Layered protruding brick eaves (叠涩出檐)
      addBox(pagoda, THREE, w + 0.16, 0.055, w + 0.16, pagodaEaveMat, 0, curY + h + 0.028, 0);
      addBox(pagoda, THREE, w + 0.28, 0.06, w + 0.28, pagodaEaveMat, 0, curY + h + 0.085, 0);
      curY += h + 0.115;
    });

    // Pagoda crown roof + bronze gourd finial spire (宝刹塔顶)
    const crown = new THREE.Mesh(new THREE.ConeGeometry(0.62, 0.46, 4), pagodaEaveMat);
    crown.rotation.y = Math.PI / 4;
    crown.position.y = curY + 0.22;
    crown.castShadow = true;
    pagoda.add(crown);
    const finialBase = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 0.16, 10), goldMat);
    finialBase.position.y = curY + 0.5;
    pagoda.add(finialBase);
    const finialSpire = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 12), goldMat);
    finialSpire.position.y = curY + 0.64;
    pagoda.add(finialSpire);
    const finialTip = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.22, 8), goldMat);
    finialTip.position.y = curY + 0.8;
    pagoda.add(finialTip);
    root.add(pagoda);
    labels.push({ name: "大雁塔 · 七层方塔", pos: new THREE.Vector3(-2.05, curY + 0.95, -0.55), preset: "pagoda" });

    // 3. YONGNINGMEN MING ANCIENT CITY WALL & DOUBLE-EAVE GATEHOUSE (永宁门城墙箭楼)
    const wallGroup = new THREE.Group();
    wallGroup.position.set(1.65, 0.14, 1.1);

    // Main city wall rampart left & right of arched gate opening
    addBox(wallGroup, THREE, 2.25, 1.12, 1.38, wallBrickMat, -1.62, 0.56, 0);
    addBox(wallGroup, THREE, 2.25, 1.12, 1.38, wallBrickMat, 1.62, 0.56, 0);
    // Gate lintel above arched tunnel
    addBox(wallGroup, THREE, 1.0, 0.48, 1.38, wallBrickMat, 0, 0.88, 0);
    // Dark recessed arched gateway (券洞)
    addBox(wallGroup, THREE, 0.92, 0.64, 1.4, darkRoofMat, 0, 0.32, 0, false);

    // Crenellated battlements (明城墙垛口女墙) along front & back edges
    for (let bx = -2.6; bx <= 2.62; bx += 0.36) {
      addBox(wallGroup, THREE, 0.2, 0.16, 0.12, wallBrickMat, bx, 1.2, 0.63);
      addBox(wallGroup, THREE, 0.2, 0.16, 0.12, wallBrickMat, bx, 1.2, -0.63);
    }

    // Iconic Double-Eave Gatehouse Tower (重檐歇山顶箭楼) crowning Yongningmen
    const towerY = 1.12;
    addBox(wallGroup, THREE, 2.45, 0.56, 1.02, crimsonTimberMat, 0, towerY + 0.28, 0);
    // Warm illuminated hall windows inside gatehouse
    addBox(wallGroup, THREE, 2.1, 0.24, 1.05, lanternMat, 0, towerY + 0.3, 0, false);
    // Lower sweeping eaves (下层重檐)
    const lowerEave = new THREE.Mesh(new THREE.ConeGeometry(1.98, 0.34, 4), darkRoofMat);
    lowerEave.rotation.y = Math.PI / 4;
    lowerEave.scale.set(1.22, 1, 0.66);
    lowerEave.position.set(0, towerY + 0.72, 0);
    lowerEave.castShadow = true;
    wallGroup.add(lowerEave);

    // Upper timber story
    addBox(wallGroup, THREE, 1.82, 0.44, 0.78, crimsonTimberMat, 0, towerY + 1.04, 0);
    // Upper sweeping hip-and-gable roof (上层歇山顶)
    const upperRoof = new THREE.Mesh(new THREE.ConeGeometry(1.62, 0.52, 4), darkRoofMat);
    upperRoof.rotation.y = Math.PI / 4;
    upperRoof.scale.set(1.26, 1, 0.66);
    upperRoof.position.set(0, towerY + 1.48, 0);
    upperRoof.castShadow = true;
    wallGroup.add(upperRoof);
    // Golden ridge crest (屋脊吻兽)
    addBox(wallGroup, THREE, 1.1, 0.08, 0.09, goldMat, 0, towerY + 1.72, 0);

    // Glowing Red Palace Lanterns (明城墙红灯笼矩阵) gently swaying
    const lanterns = [];
    for (let lx = -2.25; lx <= 2.26; lx += 0.75) {
      const l = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 10), lanternMat);
      l.scale.set(1, 1.25, 1);
      l.position.set(lx, 1.32, 0.74);
      wallGroup.add(l);
      lanterns.push({ mesh: l, phase: lx * 1.4 });
    }
    root.add(wallGroup);
    labels.push({ name: "永宁门 · 重檐箭楼", pos: new THREE.Vector3(1.65, 3.25, 1.1), preset: "gate" });
    labels.push({ name: "明代城墙与护城河", pos: new THREE.Vector3(3.4, 1.55, 1.85), preset: "overview" });

    // Miniature Tang Courtyard Cypresses (古柏)
    const treeCoords = [[-3.7, 0.6], [-3.7, -1.6], [-0.45, -1.8], [0.55, -1.4], [3.5, -1.3], [2.4, -1.6]];
    treeCoords.forEach(([tx, tz]) => {
      const crownT = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.72, 7), treeMat);
      crownT.position.set(tx, 0.56, tz);
      crownT.castShadow = true;
      root.add(crownT);
    });

    // Subtle animated lantern breathing glow
    animators.push((t) => {
      for (const item of lanterns) {
        item.mesh.position.y = 1.32 + Math.sin(t * 2.2 + item.phase) * 0.014;
      }
    });

    return { animators, labels };
  }

  // =========================================================================
  // MODEL 3: HONGCUN — YUEZHAO MOON POND, MAOTOUQIANG COURTYARDS & NANHU BRIDGE
  // =========================================================================
  function buildHongcunDiorama(root, THREE, matReg) {
    const animators = [];
    const labels = [];

    const plinthMat = matReg.reg({
      editorial: { color: 0x3b312a, roughness: 0.8 },
      night: { color: 0x161922, roughness: 0.84 },
      plaster: { color: 0xd8d1c5, roughness: 0.9 },
    });
    const stoneMat = matReg.reg({
      editorial: { color: 0xd6cfc2, roughness: 0.88 },
      night: { color: 0x2a2f3a, roughness: 0.88 },
      plaster: { color: 0xeee8dc, roughness: 0.92 },
    });
    const wallMat = matReg.reg({
      editorial: { color: 0xf7f4ec, roughness: 0.78 },
      night: { color: 0x8f9ab0, roughness: 0.72 },
      plaster: { color: 0xfaf7f0, roughness: 0.9 },
    });
    const roofMat = matReg.reg({
      editorial: { color: 0x2d323a, roughness: 0.72 },
      night: { color: 0x161b24, roughness: 0.68 },
      plaster: { color: 0xcfc7ba, roughness: 0.9 },
    });
    const waterMat = matReg.reg({
      editorial: { color: 0x2f6d6c, roughness: 0.14, metalness: 0.38, opacity: 0.92 },
      night: { color: 0x0d2336, roughness: 0.12, metalness: 0.55, opacity: 0.95 },
      plaster: { color: 0xd5dfe0, roughness: 0.3, opacity: 0.88 },
      transparent: true,
    });
    const hillMat = matReg.reg({
      editorial: { color: 0x5c7c6e, roughness: 0.88 },
      night: { color: 0x1a3030, roughness: 0.9 },
      plaster: { color: 0xe4ddd0, roughness: 0.92 },
    });
    const lanternMat = matReg.reg({
      editorial: { color: 0xc83c2b, roughness: 0.38, emissive: 0xc83c2b, emissiveIntensity: 0.35 },
      night: { color: 0xff5a36, roughness: 0.22, emissive: 0xff4820, emissiveIntensity: 2.2 },
      plaster: { color: 0xe6dfd3, roughness: 0.9 },
    });
    const willowMat = matReg.reg({
      editorial: { color: 0x597d56, roughness: 0.86 },
      night: { color: 0x1d3428, roughness: 0.9 },
      plaster: { color: 0xdfd8cb, roughness: 0.92 },
    });

    // Museum plinth + cobblestone village terrace
    addBox(root, THREE, 10.6, 0.42, 7.6, plinthMat, 0, -0.21, 0, false);
    addBox(root, THREE, 10.1, 0.16, 7.1, stoneMat, 0, 0.06, 0, false);

    // Distant Leigang mountain ridges in the north
    [
      [-3.1, 0.85, -2.55, 2.0, 1.5],
      [-0.4, 1.15, -2.85, 2.5, 2.0],
      [2.6, 0.92, -2.6, 2.1, 1.6],
    ].forEach(([x, h, z, rx, rz]) => {
      const m = new THREE.Mesh(new THREE.ConeGeometry(rx, h, 7), hillMat);
      m.scale.set(1, 1, rz / rx);
      m.position.set(x, 0.14 + h * 0.5, z);
      m.receiveShadow = true;
      root.add(m);
    });

    // Moon Pond (半月形月沼)
    const moonPond = new THREE.Mesh(
      new THREE.CylinderGeometry(1.55, 1.55, 0.06, 28, 1, false, -Math.PI / 2, Math.PI),
      waterMat
    );
    moonPond.rotation.y = Math.PI / 2;
    moonPond.position.set(0, 0.15, -0.25);
    root.add(moonPond);

    // South Lake (南湖) across southern foreground
    const southLake = addBox(root, THREE, 9.8, 0.06, 2.15, waterMat, 0, 0.14, 2.25, false);

    // Causeway & Nanhu Painted Arch Bridge (南湖画桥)
    addBox(root, THREE, 0.34, 0.12, 0.65, stoneMat, 0.35, 0.18, 1.48);
    addBox(root, THREE, 0.34, 0.12, 0.65, stoneMat, 0.35, 0.18, 2.98);
    const archBridge = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.12, 8, 24, Math.PI), stoneMat);
    archBridge.rotation.y = Math.PI / 2;
    archBridge.position.set(0.35, 0.16, 2.23);
    archBridge.castShadow = true;
    root.add(archBridge);

    // Helper: Huizhou house with iconic stepped Maotouqiang (马头墙) & hanging red lanterns
    const lanterns = [];
    function addHuizhouHouse(x, z, w, h, d, rotY = 0, withLanterns = false) {
      const g = new THREE.Group();
      g.position.set(x, 0.14, z);
      g.rotation.y = rotY;
      // White plaster body
      const body = addBox(g, THREE, w, h, d, wallMat, 0, h / 2, 0);
      addEdges(body, THREE, 0x8b8378, 0.18);
      // Dark pitched roof (twin slabs)
      const roofW = w + 0.08;
      const r1 = addBox(g, THREE, roofW, 0.07, d * 0.6, roofMat, 0, h + 0.13, -d * 0.22);
      r1.rotation.x = -0.34;
      const r2 = addBox(g, THREE, roofW, 0.07, d * 0.6, roofMat, 0, h + 0.13, d * 0.22);
      r2.rotation.x = 0.34;
      // Stepped Maotouqiang fire walls on left & right gables
      [-w / 2 - 0.04, w / 2 + 0.04].forEach((gx) => {
        // Center high step
        addBox(g, THREE, 0.09, h + 0.44, d * 0.44, wallMat, gx, (h + 0.44) / 2, 0);
        addBox(g, THREE, 0.15, 0.06, d * 0.48, roofMat, gx, h + 0.46, 0);
        // Side lower steps
        addBox(g, THREE, 0.09, h + 0.26, d * 1.06, wallMat, gx, (h + 0.26) / 2, 0);
        addBox(g, THREE, 0.15, 0.055, d * 0.3, roofMat, gx, h + 0.28, -d * 0.4);
        addBox(g, THREE, 0.15, 0.055, d * 0.3, roofMat, gx, h + 0.28, d * 0.4);
      });
      if (withLanterns) {
        [-w * 0.28, 0, w * 0.28].forEach((lx) => {
          const lan = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 10), lanternMat);
          lan.scale.set(1, 1.25, 1);
          lan.position.set(lx, h * 0.72, d / 2 + 0.1);
          g.add(lan);
          lanterns.push({ mesh: lan, baseX: lx, phase: lx * 3 + x });
        });
      }
      root.add(g);
    }

    // Ring of iconic Huizhou ancestral halls around Moon Pond & South Lake shore
    addHuizhouHouse(0, -1.75, 2.25, 1.15, 1.1, 0, true);       // 乐叙堂 (北侧主祠堂)
    addHuizhouHouse(-2.55, -1.25, 1.75, 0.98, 1.05, 0.22, true); // 西侧承志堂院落
    addHuizhouHouse(2.55, -1.2, 1.8, 1.05, 1.05, -0.2, true);   // 东侧老宅群
    addHuizhouHouse(-3.35, 0.45, 1.55, 0.85, 0.95, 0.05, false); // 南湖西岸书院
    addHuizhouHouse(3.25, 0.45, 1.65, 0.88, 0.95, -0.05, false); // 南湖东岸民居
    addHuizhouHouse(-1.45, 0.58, 1.35, 0.76, 0.82, 0, false);   // 南湖书院临水廊

    // Lakeside willow trees
    [
      [-2.1, 1.12],
      [1.85, 1.1],
      [-4.1, 1.25],
    ].forEach(([tx, tz]) => {
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.06, 0.65, 6), plinthMat);
      trunk.position.set(tx, 0.44, tz);
      root.add(trunk);
      const canopy = new THREE.Mesh(new THREE.DodecahedronGeometry(0.38, 1), willowMat);
      canopy.scale.set(1.15, 0.85, 1.15);
      canopy.position.set(tx, 0.86, tz);
      canopy.castShadow = true;
      root.add(canopy);
    });

    labels.push({ name: "月沼 · 乐叙堂红灯笼", pos: new THREE.Vector3(0, 2.05, -1.55), preset: "yuezhao" });
    labels.push({ name: "承志堂 · 阶梯马头墙", pos: new THREE.Vector3(-2.55, 1.85, -1.2), preset: "yuezhao" });
    labels.push({ name: "南湖画桥 · 水墨倒影", pos: new THREE.Vector3(0.35, 1.18, 2.23), preset: "bridge" });

    animators.push((t) => {
      southLake.position.y = 0.14 + Math.sin(t * 1.4) * 0.008;
      for (const l of lanterns) {
        l.mesh.position.x = l.baseX + Math.sin(t * 2.1 + l.phase) * 0.018;
      }
    });

    return { animators, labels };
  }

  // =========================================================================
  // MODEL 4: MACAU — RUINS OF ST. PAUL'S, PORTUGUESE SQUARE & GUIA LIGHTHOUSE
  // =========================================================================
  function buildMacauDiorama(root, THREE, matReg) {
    const animators = [];
    const labels = [];

    const plinthMat = matReg.reg({
      editorial: { color: 0x3b312a, roughness: 0.8 },
      night: { color: 0x161922, roughness: 0.84 },
      plaster: { color: 0xd8d1c5, roughness: 0.9 },
    });
    const plazaMat = matReg.reg({
      editorial: { color: 0xebe4d6, roughness: 0.86 },
      night: { color: 0x262c38, roughness: 0.86 },
      plaster: { color: 0xf4efe6, roughness: 0.92 },
    });
    const waveTileMat = matReg.reg({
      editorial: { color: 0x454a54, roughness: 0.82 },
      night: { color: 0x151922, roughness: 0.85 },
      plaster: { color: 0xd9d2c7, roughness: 0.9 },
    });
    const graniteMat = matReg.reg({
      editorial: { color: 0xc9b89c, roughness: 0.72 },
      night: { color: 0x9e8c72, roughness: 0.68, emissive: 0x4a3418, emissiveIntensity: 0.42 },
      plaster: { color: 0xeee8dd, roughness: 0.9 },
    });
    const darkArchMat = matReg.reg({
      editorial: { color: 0x3b352e, roughness: 0.85 },
      night: { color: 0x181514, roughness: 0.8 },
      plaster: { color: 0xc5bdb0, roughness: 0.9 },
    });
    const ochreMat = matReg.reg({
      editorial: { color: 0xe6be68, roughness: 0.76 },
      night: { color: 0x8c703b, roughness: 0.74 },
      plaster: { color: 0xf2ece1, roughness: 0.9 },
    });
    const mintMat = matReg.reg({
      editorial: { color: 0x7cb8a4, roughness: 0.76 },
      night: { color: 0x335c54, roughness: 0.78 },
      plaster: { color: 0xe9e4da, roughness: 0.9 },
    });
    const hillMat = matReg.reg({
      editorial: { color: 0x62856d, roughness: 0.88 },
      night: { color: 0x1d342c, roughness: 0.9 },
      plaster: { color: 0xe4ddd0, roughness: 0.92 },
    });
    const whiteMat = matReg.reg({
      editorial: { color: 0xf9f6ef, roughness: 0.74 },
      night: { color: 0xc5cedb, roughness: 0.7 },
      plaster: { color: 0xfaf7f0, roughness: 0.9 },
    });
    const terraMat = matReg.reg({
      editorial: { color: 0xb84635, roughness: 0.66 },
      night: { color: 0x943628, roughness: 0.68 },
      plaster: { color: 0xd2cabd, roughness: 0.9 },
    });
    const beaconMat = matReg.reg({
      editorial: { color: 0xffd275, roughness: 0.25, emissive: 0xffb830, emissiveIntensity: 0.9 },
      night: { color: 0xffe49e, roughness: 0.15, emissive: 0xffbf38, emissiveIntensity: 2.6 },
      plaster: { color: 0xede6d9, roughness: 0.9 },
    });
    const beamMat = matReg.reg({
      editorial: { color: 0xffe7a8, roughness: 0.3, emissive: 0xffcf60, emissiveIntensity: 0.5, opacity: 0.14 },
      night: { color: 0xffe9a6, roughness: 0.2, emissive: 0xffc84a, emissiveIntensity: 1.4, opacity: 0.34 },
      plaster: { color: 0xffffff, roughness: 0.5, opacity: 0.08 },
      transparent: true,
    });

    // Plinth & Portuguese calcada mosaic square
    addBox(root, THREE, 10.6, 0.42, 7.6, plinthMat, 0, -0.21, 0, false);
    addBox(root, THREE, 10.1, 0.16, 7.1, plazaMat, 0, 0.06, 0, false);

    // Wavy Portuguese mosaic bands across foreground square
    for (let row = 0; row < 5; row++) {
      const rz = 1.15 + row * 0.44;
      for (let seg = -4; seg <= 4; seg++) {
        const sx = seg * 0.95;
        const waveZ = rz + Math.sin(seg * 0.9 + row * 0.6) * 0.12;
        addBox(root, THREE, 0.72, 0.025, 0.14, waveTileMat, sx, 0.15, waveZ, false);
      }
    }

    // Grand stepped staircase & Ruins of St. Paul's Baroque Facade
    const stGroup = new THREE.Group();
    stGroup.position.set(-1.15, 0.14, -0.55);
    // 6-tier terraced staircase
    for (let s = 0; s < 6; s++) {
      addBox(stGroup, THREE, 2.9 - s * 0.06, 0.13, 0.34, plazaMat, 0, 0.065 + s * 0.12, 1.55 - s * 0.26);
    }
    // Upper stone platform
    addBox(stGroup, THREE, 3.1, 0.72, 1.3, graniteMat, 0, 0.36, -0.35);

    const baseY = 0.72;
    // Tier 1 & 2 main granite facade slab
    const f1 = addBox(stGroup, THREE, 2.75, 1.35, 0.34, graniteMat, 0, baseY + 0.68, -0.32);
    addEdges(f1, THREE, 0x6e5f4b, 0.26);
    // Three dark arched portals on Tier 1
    [-0.82, 0, 0.82].forEach((px, idx) => {
      const pw = idx === 1 ? 0.56 : 0.38;
      const ph = idx === 1 ? 0.78 : 0.62;
      addBox(stGroup, THREE, pw, ph, 0.37, darkArchMat, px, baseY + ph / 2, -0.32, false);
    });
    // Cornice molding
    addBox(stGroup, THREE, 2.92, 0.1, 0.44, graniteMat, 0, baseY + 1.38, -0.32);
    // Tier 3 narrower baroque wall with side scroll buttresses
    const f2 = addBox(stGroup, THREE, 2.15, 0.95, 0.3, graniteMat, 0, baseY + 1.88, -0.32);
    addEdges(f2, THREE, 0x6e5f4b, 0.24);
    addBox(stGroup, THREE, 0.32, 0.65, 0.24, graniteMat, -1.24, baseY + 1.72, -0.32);
    addBox(stGroup, THREE, 0.32, 0.65, 0.24, graniteMat, 1.24, baseY + 1.72, -0.32);
    // Tier 3 arched niche windows
    [-0.62, 0, 0.62].forEach((wx) => {
      addBox(stGroup, THREE, 0.28, 0.48, 0.33, darkArchMat, wx, baseY + 1.86, -0.32, false);
    });
    addBox(stGroup, THREE, 2.28, 0.09, 0.4, graniteMat, 0, baseY + 2.38, -0.32);
    // Tier 4 & 5 triangular baroque pediment + bronze cross
    const ped = new THREE.Mesh(new THREE.ConeGeometry(0.95, 0.88, 4), graniteMat);
    ped.rotation.y = Math.PI / 4;
    ped.scale.set(1.15, 1, 0.26);
    ped.position.set(0, baseY + 2.86, -0.32);
    ped.castShadow = true;
    stGroup.add(ped);
    addBox(stGroup, THREE, 0.06, 0.42, 0.06, darkArchMat, 0, baseY + 3.45, -0.32);
    addBox(stGroup, THREE, 0.26, 0.06, 0.06, darkArchMat, 0, baseY + 3.52, -0.32);
    // Warm architectural uplight glow strip at facade foot
    addBox(stGroup, THREE, 2.4, 0.05, 0.08, beaconMat, 0, baseY + 0.04, -0.05, false);
    root.add(stGroup);

    // Pastel Portuguese colonial shophouses (Travessa da Paixao / Senado vibe)
    addBox(root, THREE, 1.35, 1.05, 1.15, ochreMat, -3.55, 0.66, 0.2);
    addBox(root, THREE, 1.45, 0.1, 1.24, terraMat, -3.55, 1.22, 0.2);
    addBox(root, THREE, 1.25, 0.92, 1.05, mintMat, -3.45, 0.6, -1.25);
    addBox(root, THREE, 1.34, 0.1, 1.15, terraMat, -3.45, 1.1, -1.25);

    // Guia Hill & Guia Lighthouse (东望洋山与灯塔) on east side
    const guiaGroup = new THREE.Group();
    guiaGroup.position.set(2.35, 0.14, -0.75);
    const hill1 = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 2.05, 0.55, 10), hillMat);
    hill1.position.y = 0.275;
    hill1.receiveShadow = true;
    guiaGroup.add(hill1);
    const hill2 = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.42, 0.5, 10), hillMat);
    hill2.position.y = 0.78;
    hill2.receiveShadow = true;
    guiaGroup.add(hill2);
    // Chapel beside lighthouse
    addBox(guiaGroup, THREE, 0.72, 0.52, 0.56, whiteMat, -0.45, 1.28, 0.2);
    addBox(guiaGroup, THREE, 0.78, 0.1, 0.62, terraMat, -0.45, 1.56, 0.2);
    // Cylindrical Guia Lighthouse tower
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.34, 1.55, 16), whiteMat);
    tower.position.set(0.22, 1.8, -0.1);
    tower.castShadow = true;
    guiaGroup.add(tower);
    const gallery = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.3, 0.1, 16), terraMat);
    gallery.position.set(0.22, 2.58, -0.1);
    guiaGroup.add(gallery);
    const lanternGlass = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.3, 14), beaconMat);
    lanternGlass.position.set(0.22, 2.78, -0.1);
    guiaGroup.add(lanternGlass);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), terraMat);
    dome.position.set(0.22, 2.93, -0.1);
    guiaGroup.add(dome);

    // Rotating golden lighthouse beam
    const beamPivot = new THREE.Group();
    beamPivot.position.set(0.22, 2.78, -0.1);
    const beamGeo = new THREE.ConeGeometry(0.65, 3.6, 14, 1, true);
    beamGeo.translate(0, -1.8, 0);
    beamGeo.rotateZ(Math.PI / 2);
    const beamMesh = new THREE.Mesh(beamGeo, beamMat);
    beamPivot.add(beamMesh);
    guiaGroup.add(beamPivot);
    root.add(guiaGroup);

    labels.push({ name: "大三巴牌坊 · 世遗立面", pos: new THREE.Vector3(-1.15, 4.45, -0.85), preset: "stpauls" });
    labels.push({ name: "东望洋灯塔 · 远东最古", pos: new THREE.Vector3(2.57, 3.6, -0.85), preset: "guia" });
    labels.push({ name: "葡式波浪碎石前地", pos: new THREE.Vector3(-0.3, 0.9, 2.0), preset: "overview" });

    animators.push((t) => {
      beamPivot.rotation.y = t * 0.85;
    });

    return { animators, labels };
  }

  // =========================================================================
  // MODEL 5: UNIVERSAL ORIENTAL PAVILION & MOUNTAIN CONTOUR DIORAMA (FUTURE CITIES)
  // =========================================================================
  function buildUniversalDiorama(root, THREE, matReg, cityName) {
    const animators = [];
    const labels = [];

    const plinthMat = matReg.reg({
      editorial: { color: 0x3b312a, roughness: 0.8 },
      night: { color: 0x1a1c22, roughness: 0.82 },
      plaster: { color: 0xd8d1c5, roughness: 0.9 },
    });
    const landMat = matReg.reg({
      editorial: { color: 0xede6d8, roughness: 0.88 },
      night: { color: 0x252a34, roughness: 0.88 },
      plaster: { color: 0xf4efe6, roughness: 0.92 },
    });
    const mountainMat = matReg.reg({
      editorial: { color: 0x5c7f72, roughness: 0.88 },
      night: { color: 0x1d3533, roughness: 0.88 },
      plaster: { color: 0xeae3d6, roughness: 0.92 },
    });
    const waterMat = matReg.reg({
      editorial: { color: 0x31757a, roughness: 0.2, metalness: 0.32, opacity: 0.9 },
      night: { color: 0x0d263b, roughness: 0.16, metalness: 0.5, opacity: 0.94 },
      plaster: { color: 0xdbe3e4, roughness: 0.35, opacity: 0.88 },
      transparent: true,
    });
    const timberMat = matReg.reg({
      editorial: { color: 0xb33a2b, roughness: 0.6 },
      night: { color: 0xc24332, roughness: 0.5, emissive: 0x6b1a10, emissiveIntensity: 0.5 },
      plaster: { color: 0xe8e0d4, roughness: 0.9 },
    });
    const roofMat = matReg.reg({
      editorial: { color: 0x363b42, roughness: 0.7 },
      night: { color: 0x1f252e, roughness: 0.65 },
      plaster: { color: 0xd9d1c4, roughness: 0.9 },
    });
    const glowMat = matReg.reg({
      editorial: { color: 0xf2c97d, roughness: 0.35, emissive: 0xf2c97d, emissiveIntensity: 0.35 },
      night: { color: 0xffd278, roughness: 0.2, emissive: 0xffb840, emissiveIntensity: 2.0 },
      plaster: { color: 0xede7db, roughness: 0.9 },
    });

    addBox(root, THREE, 9.6, 0.4, 6.8, plinthMat, 0, -0.2, 0, false);
    addBox(root, THREE, 9.1, 0.16, 6.3, landMat, 0, 0.06, 0, false);
    addBox(root, THREE, 9.0, 0.06, 1.65, waterMat, 0, 0.13, 1.35, false);

    // Terraced contour mountain
    [
      [3.8, 0.38, -1.2, 0.32, -0.9],
      [2.9, 0.4, -1.1, 0.7, -1.0],
      [2.0, 0.42, -1.0, 1.1, -1.05],
      [1.2, 0.36, -0.9, 1.48, -1.05],
    ].forEach(([r, h, x, y, z]) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.65, r * 0.8, h, 8), mountainMat);
      m.position.set(x, y, z);
      m.castShadow = true;
      m.receiveShadow = true;
      root.add(m);
    });

    // Octagonal Pavilion crowning the ridge
    const pav = new THREE.Group();
    pav.position.set(-0.9, 1.66, -1.05);
    const pavBase = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.62, 0.14, 8), landMat);
    pavBase.position.y = 0.07;
    pav.add(pavBase);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.56, 8), timberMat);
      col.position.set(Math.cos(a) * 0.42, 0.4, Math.sin(a) * 0.42);
      pav.add(col);
    }
    const coreLantern = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), glowMat);
    coreLantern.position.y = 0.46;
    pav.add(coreLantern);
    const roof1 = new THREE.Mesh(new THREE.ConeGeometry(0.78, 0.36, 8), roofMat);
    roof1.position.y = 0.84;
    roof1.castShadow = true;
    pav.add(roof1);
    const roof2 = new THREE.Mesh(new THREE.ConeGeometry(0.52, 0.36, 8), roofMat);
    roof2.position.y = 1.12;
    roof2.castShadow = true;
    pav.add(roof2);
    root.add(pav);

    // Arched stone bridge over river
    const bridge = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.14, 8, 24, Math.PI), landMat);
    bridge.position.set(1.25, 0.08, 1.35);
    bridge.rotation.y = Math.PI / 2;
    bridge.castShadow = true;
    root.add(bridge);

    labels.push({ name: `${cityName || "山海"} · 观景亭台`, pos: new THREE.Vector3(-0.9, 3.3, -1.05), preset: "pavilion" });
    labels.push({ name: "水脉石拱桥", pos: new THREE.Vector3(1.25, 1.25, 1.35), preset: "bridge" });

    animators.push((t) => {
      coreLantern.scale.setScalar(1 + Math.sin(t * 2.5) * 0.08);
    });
    return { animators, labels };
  }

  // =========================================================================
  // MOUNT PUBLIC ENTRYPOINT
  // =========================================================================
  async function mountCityDiorama(containerEl, options) {
    const { cityId = "hong-kong", cityName = "" } = options || {};
    const meta = getCityDioramaMeta(cityId, cityName);

    containerEl.innerHTML = `
      <div class="diorama-card">
        <div class="diorama-head">
          <div>
            <span class="diorama-kicker">3D ARCHITECTURAL MINIATURE · INTERACTIVE</span>
            <h3>${meta.title}</h3>
            <p>${meta.subtitle}</p>
          </div>
          <div class="diorama-mode-pills" role="group" aria-label="模型质感切换">
            <button type="button" class="filter-pill active" data-dmode="editorial">☀️ 实景光影</button>
            <button type="button" class="filter-pill" data-dmode="night">🌙 蓝调夜景</button>
            <button type="button" class="filter-pill" data-dmode="plaster">🏛️ 建筑白模</button>
          </div>
        </div>
        <div class="diorama-stage" id="dioramaStageBox">
          <div class="globe-boot-loader"><span>正在雕刻 3D 城市微缩建筑模型…</span></div>
        </div>
        <div class="diorama-footer">
          <div class="diorama-presets">
            ${meta.presets
              .map(
                (p, idx) =>
                  `<button type="button" class="btn ghost btn-xs ${idx === 0 ? "active-preset" : ""}" data-dpreset="${p.id}">📷 ${p.label}</button>`
              )
              .join("")}
            <button type="button" class="btn ghost btn-xs" data-dspin>⏸ 暂停自转</button>
          </div>
          <span class="diorama-hint">左键拖拽 360° 旋转 · 滚轮缩放 · 点击浮空标签推进视角</span>
        </div>
      </div>`;

    const stageEl = containerEl.querySelector("#dioramaStageBox");
    const THREE = await loadThreeJs();
    let webglOk = false;
    if (THREE) {
      try {
        const c = document.createElement("canvas");
        webglOk = !!(c.getContext("webgl2") || c.getContext("webgl"));
      } catch {
        webglOk = false;
      }
    }
    if (!THREE || !webglOk) {
      stageEl.innerHTML = `<div class="empty-live-box" style="margin:24px;">当前设备浏览器暂未开启 WebGL 3D 加速，可正常浏览下方高清实景摄影与路线地图。</div>`;
      return { destroy() {} };
    }

    stageEl.innerHTML = "";
    let curW = stageEl.clientWidth || 860;
    let curH = stageEl.clientHeight || 400;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, curW / Math.max(curH, 1), 0.1, 100);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    renderer.setSize(curW, curH);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.cursor = "grab";
    stageEl.appendChild(renderer.domElement);

    const labelLayer = document.createElement("div");
    labelLayer.className = "globe-label-layer";
    stageEl.appendChild(labelLayer);

    // Studio Lights calibrated for editorial / twilight / museum plaster modes
    const hemiLight = new THREE.HemisphereLight(0xfffaf0, 0xc9bea9, 1.5);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff4df, 2.2);
    keyLight.position.set(7.5, 11.5, 6.5);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 28;
    const sc = 7.2;
    keyLight.shadow.camera.left = -sc;
    keyLight.shadow.camera.right = sc;
    keyLight.shadow.camera.top = sc;
    keyLight.shadow.camera.bottom = -sc;
    keyLight.shadow.bias = -0.0008;
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xa3c8e6, 0.75);
    fillLight.position.set(-7, 5, -6);
    scene.add(fillLight);

    const matReg = createMaterialRegistry(THREE);
    const dioramaRoot = new THREE.Group();
    scene.add(dioramaRoot);

    const built =
      cityId === "hong-kong"
        ? buildHongKongDiorama(dioramaRoot, THREE, matReg)
        : cityId === "xian"
        ? buildXianDiorama(dioramaRoot, THREE, matReg)
        : cityId === "hongcun"
        ? buildHongcunDiorama(dioramaRoot, THREE, matReg)
        : cityId === "macau"
        ? buildMacauDiorama(dioramaRoot, THREE, matReg)
        : buildUniversalDiorama(dioramaRoot, THREE, matReg, cityName);

    // Create interactive floating 3D callout labels
    const labelNodes = built.labels.map((item) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "diorama-callout";
      btn.textContent = item.name;
      btn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        const found = meta.presets.find((p) => p.id === item.preset);
        if (found) applyPreset(found);
      });
      labelLayer.appendChild(btn);
      return { el: btn, pos: item.pos };
    });

    // Spherical orbit camera state
    const p0 = meta.presets[0];
    let theta = p0.theta;
    let phi = p0.phi;
    let dist = p0.dist;
    let targetTheta = p0.theta;
    let targetPhi = p0.phi;
    let targetDist = p0.dist;
    const lookCur = new THREE.Vector3(...p0.target);
    const lookTarget = new THREE.Vector3(...p0.target);
    let autoSpin = true;
    let isDragging = false;
    let prevX = 0;
    let prevY = 0;

    function applyPreset(preset) {
      autoSpin = false;
      targetTheta = preset.theta;
      targetPhi = preset.phi;
      targetDist = preset.dist;
      lookTarget.set(...preset.target);
      containerEl.querySelectorAll("[data-dpreset]").forEach((b) =>
        b.classList.toggle("active-preset", b.dataset.dpreset === preset.id)
      );
      const spinBtn = containerEl.querySelector("[data-dspin]");
      if (spinBtn) spinBtn.textContent = "▶ 恢复自转";
    }

    function applyVisualMode(mode) {
      matReg.applyMode(mode);
      stageEl.dataset.dmode = mode;
      if (mode === "night") {
        hemiLight.color.setHex(0x4a6fa5);
        hemiLight.groundColor.setHex(0x141724);
        hemiLight.intensity = 1.15;
        keyLight.color.setHex(0x98b9e8);
        keyLight.intensity = 1.1;
        fillLight.color.setHex(0xffae52);
        fillLight.intensity = 0.85;
      } else if (mode === "plaster") {
        hemiLight.color.setHex(0xffffff);
        hemiLight.groundColor.setHex(0xd9d2c7);
        hemiLight.intensity = 1.75;
        keyLight.color.setHex(0xfffaf2);
        keyLight.intensity = 1.85;
        fillLight.color.setHex(0xe5e0d8);
        fillLight.intensity = 0.65;
      } else {
        hemiLight.color.setHex(0xfffaf0);
        hemiLight.groundColor.setHex(0xc9bea9);
        hemiLight.intensity = 1.5;
        keyLight.color.setHex(0xfff4df);
        keyLight.intensity = 2.2;
        fillLight.color.setHex(0xa3c8e6);
        fillLight.intensity = 0.75;
      }
      containerEl.querySelectorAll("[data-dmode]").forEach((b) =>
        b.classList.toggle("active", b.dataset.dmode === mode)
      );
    }

    const initMode = document.documentElement.getAttribute("data-theme") === "dark" ? "night" : "editorial";
    applyVisualMode(initMode);

    containerEl.querySelectorAll("[data-dmode]").forEach((btn) =>
      btn.addEventListener("click", () => applyVisualMode(btn.dataset.dmode))
    );
    containerEl.querySelectorAll("[data-dpreset]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const p = meta.presets.find((x) => x.id === btn.dataset.dpreset);
        if (p) applyPreset(p);
      })
    );
    containerEl.querySelector("[data-dspin]")?.addEventListener("click", (e) => {
      autoSpin = !autoSpin;
      e.currentTarget.textContent = autoSpin ? "⏸ 暂停自转" : "▶ 恢复自转";
    });

    function onPointerDown(e) {
      isDragging = true;
      autoSpin = false;
      prevX = e.clientX;
      prevY = e.clientY;
      renderer.domElement.style.cursor = "grabbing";
      const spinBtn = containerEl.querySelector("[data-dspin]");
      if (spinBtn) spinBtn.textContent = "▶ 恢复自转";
    }
    function onPointerMove(e) {
      if (!isDragging) return;
      const dx = e.clientX - prevX;
      const dy = e.clientY - prevY;
      targetTheta -= dx * 0.0075;
      targetPhi = Math.max(0.32, Math.min(1.36, targetPhi - dy * 0.006));
      prevX = e.clientX;
      prevY = e.clientY;
    }
    function onPointerUp() {
      isDragging = false;
      renderer.domElement.style.cursor = "grab";
    }
    function onWheel(e) {
      e.preventDefault();
      targetDist = Math.max(5.8, Math.min(17.5, targetDist + e.deltaY * 0.0075));
    }

    renderer.domElement.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    renderer.domElement.addEventListener("wheel", onWheel, { passive: false });

    let rafId = 0;
    let resizeRaf = 0;
    let alive = true;
    const resizeObs = new ResizeObserver(() => {
      if (!alive || resizeRaf) return;
      resizeRaf = requestAnimationFrame(() => {
        resizeRaf = 0;
        if (!alive) return;
        curW = stageEl.clientWidth || 860;
        curH = stageEl.clientHeight || 400;
        camera.aspect = curW / Math.max(curH, 1);
        camera.updateProjectionMatrix();
        renderer.setSize(curW, curH);
      });
    });
    resizeObs.observe(stageEl);

    const projVec = new THREE.Vector3();
    const t0 = performance.now();

    function animate() {
      if (!alive) return;
      rafId = requestAnimationFrame(animate);
      const t = (performance.now() - t0) * 0.001;

      if (autoSpin && !isDragging) {
        targetTheta += 0.0022;
      }
      theta += (targetTheta - theta) * 0.085;
      phi += (targetPhi - phi) * 0.085;
      dist += (targetDist - dist) * 0.085;
      lookCur.lerp(lookTarget, 0.085);

      camera.position.set(
        lookCur.x + dist * Math.sin(phi) * Math.sin(theta),
        lookCur.y + dist * Math.cos(phi),
        lookCur.z + dist * Math.sin(phi) * Math.cos(theta)
      );
      camera.lookAt(lookCur);

      for (const fn of built.animators) fn(t);

      // Update floating 3D callout pills
      for (const node of labelNodes) {
        projVec.copy(node.pos).project(camera);
        if (projVec.z < 1 && projVec.x > -0.95 && projVec.x < 0.95 && projVec.y > -0.92 && projVec.y < 0.92) {
          const sx = (projVec.x * 0.5 + 0.5) * curW;
          const sy = (-projVec.y * 0.5 + 0.5) * curH;
          node.el.style.opacity = "1";
          node.el.style.transform = `translate(-50%, -100%) translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0)`;
          node.el.style.pointerEvents = "auto";
        } else {
          node.el.style.opacity = "0";
          node.el.style.pointerEvents = "none";
        }
      }

      renderer.render(scene, camera);
    }
    animate();

    return {
      setMode: applyVisualMode,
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

  window.CityDiorama3D = { mountCityDiorama };
})();
