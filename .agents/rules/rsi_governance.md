# 瑜游记（yuyouji.app）· 半自动门禁 RSI 治理规则

> 每次在本工作区执行自动更新、审计或功能迭代任务时，必须遵守以下安全边界。

## 1. 自动生效层（过门禁后自动合并生效）
- **图片体积红线**：新增与存量 Wikimedia Commons 实景 JPEG 目标 `<= 200 KB`（`fetch_real_photos.py` 双阶段压缩 + `rsi_site_audit.py --slim` 存量巡检瘦身），防止 Git 仓库与 Android APK / iOS IPA 包体积膨胀。
- **质量与完整性硬门禁**：每次提交前必须通过 `scripts/build_site.py` 输出 `Build succeeded` 且 `quality_warnings=0`（0 死链、全站真实 WGS-84 经纬度、独立图片署名）。
- **防错记忆自动沉淀**：遇到的确定性脚本报错或抓取失败规避规则，追加至 `.agents/rules/learned_guardrails.md`。
- **Round-2 内容保鲜与扩荒**：当 `roadmap.json` 首轮 32 城全部 `completed` 后，按 `rsi_health.json` 路由自动交替执行「最早更新城市的门票/闭店/交通保鲜复查」与「新增宝藏深度小城连载」。

## 2. 人工门禁层（严禁未经用户确认直推 `main` 生产分支）
- 涉及前端网页 UI、布局、样式或交互功能改版（如 `index.html`、CSS、地图交互逻辑、新增组件），必须在独立实验分支 **`rsi/ui-<feature>`** 上开发并通过浏览器自检，输出变更摘要与截图供用户确认后，才能合并至 `main`。
- `publish_daily.py` 仅在常规攻略数据更新、实景图瘦身与 `.agents/` / `data/rsi_health.json` 技术维护时直推 `main`。
