# 定时旅游攻略自动化执行手册（AUTOMATION_GUIDE）

本文件为「瑜游记 · 山海行纪（yuyouji.app）」中国大陆与港澳旅游攻略合集的自动迭代规范，当前调度周期为 **每 5 小时一次（Asia/Shanghai `0 */5 * * *`，即 00:00 / 05:00 / 10:00 / 15:00 / 20:00）**，严格坚持**「提速绝不降质」**标准。

## 1. 工作目录与核心文件

- 工作区根目录：`/Users/yuqiao/Desktop/旅游网站`
- 路线图与状态追踪：`/Users/yuqiao/Desktop/旅游网站/data/roadmap.json`
- 更新日志：`/Users/yuqiao/Desktop/旅游网站/data/changelog.json`
- 各目的地攻略 JSON：`/Users/yuqiao/Desktop/旅游网站/data/guides/<id>.json`
- 静态打包与合集导出脚本：`/Users/yuqiao/Desktop/旅游网站/scripts/build_site.py`
- 图片素材安全导入脚本：`/Users/yuqiao/Desktop/旅游网站/scripts/copy_asset.py`
- 本地封面图存放目录：`/Users/yuqiao/Desktop/旅游网站/assets/images/`

## 2. 每日选址与智能混合推进规则

每次执行时，先读取 `data/roadmap.json`：

1. **优先续写连载中的城市**：
   - 查找第一个 `status == "in-progress"` 的目的地。
   - 若 `mode == "multi-day"` 且 `currentStage == 1` → 今日执行 **Stage 2**。
   - 若 `mode == "multi-day"` 且 `currentStage == 2` → 今日执行 **Stage 3**（完成后将 `status` 设为 `"completed"`）。
2. **若无连载中城市，则开启下一站**：
   - 按 `order` 从小到大查找第一个 `status == "planned"` 的目的地。
   - 若 `mode == "multi-day"` → 今日新建 `data/guides/<id>.json` 并完成 **Stage 1**（`status = "in-progress"`, `currentStage = 1`）。
   - 若 `mode == "single-day"` → 今日新建 `data/guides/<id>.json` 并一次性完成完整攻略（`status = "completed"`, `currentStage = 1`, `totalStages = 1`）。
3. **若 `roadmap.json` 中全部首轮城市均已完成**：
   - 严格依 `data/rsi_health.json` 的 `next_evolution_recommendation` 按 **1:1 交替**推进 Round-2：
     - `round2_expand`：从 18 城候选宝藏小城池（崇左、阿勒泰、腾冲、凤凰古城、开平碉楼、婺源、漳州、威海、伊犁、绍兴、景迈山与普洱、福州、北海与涠洲岛、甘南、恩施、宁波、西双版纳、呼伦贝尔）依次追加并开启编写；
     - `round2_refresh`：对最早更新城市做门票/预约/闭店时效保鲜复查，同时逐条修复 `self_optimization` / `optimization_hints` 指出的跨栏重复图、缺 `photoSpot` 或缺 `mustOrder` 薄弱字段。
   - 每次更新 `quickFacts.bestSeason` 与 `data/changelog.json` 顶部记录后，首页的时间与季节滚动引擎会自动将最新与当季城市推入头图轮播、进化快讯条与推荐榜单，并由 `build_site.py` 自动生成独立 `/city/<id>/index.html` 与 `sitemap.xml`。

## 3. 多日深度打磨各阶段内容标准（`multi-day`）

- **Stage 1（Day 1：城市名片与深度人文历史）**：
  - 使用 `search_web` 调研该城市的历史脉络、地方文化符号、核心片区格局与最新旅行贴士。
  - 完整编写 `overview`、`quickFacts`、`geo`（`lat`、`lng`、`currencyCode`）、`wikiQueries`、`externalQueries`（`googlePlaceQueries` 与 `tripadvisorQueries`，供前端接入 Google Places / TripAdvisor Key 后实时拉取真实评论）以及 `historyAndCulture`（含 4–6 个时间轴节点、3–4 个文化主题、3–4 个片区解析）。
  - 提供先导内容：2–3 个核心打卡点、2–3 家代表美食、1 条先导路线、3–5 条经联网检索归纳的多平台真实评价。
  - 尽量确保 `wikiQueries.commonsQueries` 包含 5–6 个精准的中文 Wikipedia 词条（`wikiTitle`）与英文 Wikimedia Commons 检索关键词（`query`），确保网站在线自动拉取高质量真实实景图。
  - 若具备图片生成能力，为新城市生成一张本地封面图保存至 `assets/images/<id>-hero.jpg`；若无，则合理设置 Wikimedia/公开实景图并在 `hero.image` 中保留回退配置。

- **Stage 2（Day 2：核心打卡点、拍照机位与漫游路线）**：
  - 读取现有 `data/guides/<id>.json`，使用 `search_web` 深度检索最新开放信息、热门与小众打卡机位、避排队攻略与 2–3 日经典路线。
  - 将 `landmarks.items` 扩充至 **8–10 处**（覆盖人文古迹、地标夜景、复古街区、自然/博物馆等不同类别），每处注明 `district`、`category`、`rating`、`recommendedDuration`、`ticketInfo`、`bestTime`、`photoSpot`、`amapKeyword`、`wikiTitle`。
  - 将 `itineraries.routes` 扩充至 **2–3 条**不同主题/天数的路线。
  - 补充 2–3 条景点/机位相关的真实平台游客评价，将 `landmarks.stageComplete = true`、`itineraries.stageComplete = true`、`currentStage = 2`、更新 `stagePlan` 与 `lastUpdated`。

- **Stage 3（Day 3：地道美食地图、住宿建议与全平台真实评价归档）**：
  - 读取现有 `data/guides/<id>.json`，使用 `search_web` 检索大众点评、小红书、马蜂窝、知乎（港澳同步检索 OpenRice 开饭喇）上的真实餐厅口碑、点单建议、避坑提醒与住宿片区对比。
  - 将 `foods.items` 扩充至 **8–10 家**（涵盖老字号、本地街坊店、特色小吃、宵夜/甜品），每家标明 `type`、`district`、`avgPrice`、`mustOrder`、`localVerdict`、`tip`、`amapKeyword`。
  - 将 `practicalTips` 扩充至 **6–8 条**（含住宿片区推荐与高频避坑指南）。
  - 将 `reviews.items` 扩充至 **8–10 条**多平台真实口碑，注明客观优缺点与来源归属（绝不伪造虚构用户名）。
  - 标记 `foods.stageComplete = true`、`currentStage = 3`、`status = "completed"`，更新 `stagePlan` 与 `lastUpdated`。

## 4. 单日成篇标准（`single-day`）

- 一次性完成该古镇/小众目的地的完整 JSON：包含 `historyAndCulture`、`landmarks`（5–6 处）、`foods`（5–6 家）、`itineraries`（1–2 条路线）、`practicalTips`（5–6 条）、`reviews`（5–6 条多平台真实评价）与精准 `wikiQueries`。
- 直接设为 `status = "completed"`, `currentStage = 1`, `totalStages = 1`。

## 5. 更新日志与重新构建网站合集

1. 在 `data/changelog.json` 数组**最前面**插入今日更新记录（含 `date`、`cityId`、`cityName`、`region`、`stage`、`mode`、`summary`、`addedSections`）。
2. 在 `/Users/yuqiao/Desktop/旅游网站` 运行一键构建并自动发布到公网 `https://yuyouji.app` 的脚本：
   ```bash
   python3 /Users/yuqiao/Desktop/旅游网站/scripts/publish_daily.py "Daily guide update: <城市与阶段>"
   ```
   （该脚本会先运行 `build_site.py` 重新编译网站数据包、刷新 PWA 离线缓存版本与 Markdown 合集，再自动 `git commit && git push origin main`，约 1 分钟内触发 Cloudflare Pages 自动部署到 `https://yuyouji.app` 并推送给手机 App 热更新。）
3. 确认脚本输出 `Build succeeded`，已同步刷新：
   - `data/roadmap.json`
   - `data/manifest.json`
   - `data/bundle.js`（网站主数据包）
   - `collection/SUMMARY.md` 与 `collection/<id>.md`（永久 Markdown 合集）
## 6. 提速不降质 · 硬性质量自检门槛

每次构建时 `scripts/build_site.py` 会自动对全部攻略执行质量审计，任何阶段必须达到以下底线才算合格：
- **所有阶段通用**：必须具备真实 `geo` 经纬度、至少 5 组 `wikiQueries.commonsQueries`、完整的 `externalQueries`、且所有本地图片引用文件真实存在（0 死链）。
- **Multi-day Stage 1**：历史时间轴 ≥ 5 条、文化主题 ≥ 4 个、片区解析 ≥ 4 个、先导打卡点 ≥ 3 处、先导美食 ≥ 3 家、真实口碑 ≥ 4 条，且必须生成城市专属封面图 `assets/images/<id>-hero.jpg`。
- **Multi-day Stage 2**：核心打卡点 ≥ 8 处（每处含具体出片机位、门票与最佳时段）、主题路线 ≥ 3 条，至少补齐 1 张以上特色地标视觉图。
- **Multi-day Stage 3（完结归档）**：地道美食 ≥ 8 家（含必点菜、人均与本地人真实口碑）、行前避坑贴士 ≥ 6 条（含分片区住宿对比）、多平台真实口碑 ≥ 8 条。
- **Single-day（单轮成篇）**：历史时间轴 ≥ 4 条、打卡点 ≥ 5 处、美食 ≥ 5 家、路线 ≥ 2 条、贴士 ≥ 5 条、真实口碑 ≥ 5 条，并附专属封面图。
