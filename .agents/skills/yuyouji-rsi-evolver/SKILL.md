---
name: yuyouji-rsi-evolver
description: 瑜游记 (yuyouji.app) 递归自进化与保鲜技能。负责每轮图片自动瘦身、健康门禁校验、32 城首轮完结后的保鲜复查与宝藏小城扩荒路由，以及前端 UI 实验分支门禁。
---

# 瑜游记 · 递归自进化技能（RSI Evolver）

## 1. 每轮定时任务标准前置动作
1. 运行 `python3 /Users/yuqiao/Desktop/旅游网站/scripts/rsi_site_audit.py --slim`：
   - 自动将 `assets/images/real/` 与 `assets/images/` 中 `> 220 KB` 的存量实景 JPEG 瘦身至 `<= 200 KB`；
   - 刷新 `data/rsi_health.json`（含缺图检查、经纬度检查、`self_optimization` 跨栏重复图/缺 SSG 页/薄字段审计，以及 `next_evolution_recommendation`）。
2. 根据 `rsi_health.json` 的 `next_evolution_recommendation` 推进本轮任务：
   - **Round 1**：`round1_continue`（续写连载中城市）或 `round1_unlock`（解锁下一站）。
   - **Round 2**（首轮 32 城全部 `completed` 后，依 `changelog.json` 最近一轮阶段严格 **1:1 交替**执行）：
     - **`round2_expand`**：从 18 城候选宝藏小城池（崇左、阿勒泰、腾冲、凤凰古城、开平碉楼、婺源、漳州、威海、伊犁、绍兴、景迈山与普洱、福州、北海与涠洲岛、甘南、恩施、宁波、西双版纳、呼伦贝尔）追加新目的地至 `roadmap.json` 并开写（上限扩至 50 城）；
     - **`round2_refresh`**：复查最早更新城市的门票、预约新规与老店闭店/搬迁动态，并顺手修复 `optimization_hints` 提示的重复图/薄字段，更新 `lastUpdated`、`quickFacts.bestSeason` 与 `changelog.json`。

## 2. 质量与发布门禁
- 常规内容与图片瘦身完成后，运行 `python3 /Users/yuqiao/Desktop/旅游网站/scripts/publish_daily.py 'Guide update: 城市与阶段'`，自动同步生成全部 `/city/<id>/index.html` SSG 页面、`sitemap.xml`、`robots.txt`，并通过首页基于 `changelog.json` 与 `quickFacts.bestSeason` 的时间驱动自动轮播实时曝光最新城市；确认输出 `Build succeeded` 且 `quality_warnings=0`。
- **UI 改版红线**：任何对网页前端界面/样式/交互的改动，禁止直推 `main`，必须在独立 `rsi/ui-<feature>` 分支提交并留待用户确认。
- 若本轮出现新的确定性排错经验，顺手追加 1 条到 `.agents/rules/learned_guardrails.md`。
