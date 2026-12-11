# 「山海行纪」公网域名部署、手机 PWA 安装与原生 App 升级指南

本项目已完成 **公网部署 + 手机 PWA 准 App + 云端无服务器 API 代理** 全套工程配置，买完域名后 10 分钟即可上线。

---

## 一、购买域名建议

- **免备案推荐（最快当天上线）**：
  - **Cloudflare Registrar**（成本价透明、续费不涨价，且直接和 Cloudflare Pages 无缝绑定）
  - **Namecheap** / **Porkbun**
- **需要中国大陆极速直连或未来接微信小程序**：
  - 在 **阿里云万网** 或 **腾讯云 DNSPod** 购买域名并完成免费个人 ICP 备案（约 1–2 周）。
- **推荐命名灵感**：`shanhai-atlas.com`、`shanhai.travel`、`chinahktravel.app` 等。

---

## 二、推送到 GitHub（开启每日自动同步公网网站的基础）

在终端进入本目录并推送到你在 GitHub 新建的仓库：

```bash
cd ~/Desktop/旅游网站
git init -b main
git add .
git commit -m "Initial release: 山海行纪 中国大陆与港澳旅游攻略合集"
git remote add origin https://github.com/<你的用户名>/<你的仓库名>.git
git push -u origin main
```

> 本地密钥文件 `config/api_keys.local.json` 已列入 `.gitignore`，永远不会被误上传到 GitHub。

---

## 三、免费部署上线并绑定自定义域名（任选其一）

### 方案 A：Cloudflare Pages（强烈推荐 · 免费、免备案、自带全球 CDN 与边缘 API）

1. 登录 [Cloudflare Dashboard](https://dash.cloudflare.com) → **Workers & Pages** → **Create** → **Pages** → **Connect to Git**。
2. 选择刚刚推送的 GitHub 仓库：
   - **Production branch**：`main`
   - **Build command**：留空（本仓库已包含编译好的 `data/bundle.js`）或填 `python3 scripts/build_site.py`
   - **Build output directory**：`/`（根目录）
3. 点击 **Save and Deploy**，1 分钟即可获得 `https://<项目名>.pages.dev` 公网网址，且 `functions/api/[[path]].js` 会自动生效！
4. **绑定你购买的域名**：进入项目的 **Custom domains** → **Set up a custom domain** → 输入你的域名，按提示自动添加 DNS 记录并签发免费 HTTPS 证书。
5. **配置云端 API 密钥（可选，安全不暴露给浏览器）**：
   - 进入 **Settings** → **Environment variables**，按需添加：
     - `AMAP_API_KEY`（高德地图 Web 服务 Key）
     - `GOOGLE_PLACES_API_KEY`（Google Places API New Key）
     - `TRIPADVISOR_API_KEY`（TripAdvisor Content API Key）
     - `UNSPLASH_ACCESS_KEY`
     - `PEXELS_API_KEY`
   - 保存后点击重新部署，全站所有访客即可自动享有实时 POI、真实点评与高清图库！

### 方案 B：Vercel（同样免费 · 一键托管）

1. 登录 [Vercel](https://vercel.com) → **Add New Project** → 导入你的 GitHub 仓库。
2. Framework Preset 选 **Other**，直接点 **Deploy**（仓库内的 `vercel.json` 与 `api/[...path].js` 会自动接管所有 `/api/*` 代理路由）。
3. 在 **Settings → Domains** 绑定自定义域名，在 **Settings → Environment Variables** 填入上述可选 API 密钥即可。

---

## 四、在手机上安装为「山海行纪」App（PWA）

部署到 HTTPS 域名后（或在本地 `http://127.0.0.1:8765`）：

- **iPhone（Safari）**：
  1. 用 Safari 打开你的域名；
  2. 点击底部中间的 **分享按钮（方框加向上箭头）**；
  3. 向下滑动点击 **「添加到主屏幕」** → 确认添加；
  4. 桌面即刻出现专属朱砂印章图标，打开后全屏运行、自带底部 App 导航栏，且**高铁/飞机离线状态也能看已浏览过的攻略和笔记**！
- **Android（Chrome / Edge）**：
  - 打开域名后点击页面内的 **「📲 安装为手机 App」** 按钮，或在浏览器右上角菜单点击「安装应用 / 添加到主屏幕」。

---

## 五、每日 09:00 自动更新 → 自动发布到公网网站

当你配好 GitHub 远程仓库后，只需告诉我一声，我可以把每日自动化任务最后一步加上自动 `git add && git commit && git push`：
- 每天早上 9:00 自动调研并更新新城市/新阶段；
- 自动构建 `data/bundle.js` 与 `collection/*.md`；
- 自动推送到 GitHub → Cloudflare Pages / Vercel 1 分钟内自动上线 → 手机主屏幕里的 App 下次打开自动拉取最新内容！

---

## 六、后续进阶：正式打包 iOS / Android 原生 App（Capacitor 路线）

当内容积累到 10+ 座城市、准备上 App Store / Google Play 时，可直接在本目录基础上用 **Capacitor** 封装：
1. 安装 Node.js 与 Capacitor，把本目录静态资源作为 Web 资产打包进 Xcode（iOS）与 Android Studio（Android）。
2. 将 `data/manifest.json` 和 `data/guides/*.json` 改为优先从你的公网域名热拉取（内置本地离线包兜底），从此每天新增城市 **免 App Store 重新审核**！
3. 按需补入原生定位地图、离线包下载与分享插件，满足 Apple App Store 4.2 审核体验标准。
