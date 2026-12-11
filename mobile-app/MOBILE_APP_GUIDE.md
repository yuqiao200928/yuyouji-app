# 「山海行纪」安卓 + iOS 双端原生 App 云端打包与发布指南

本项目通过 **Capacitor** 复用主站全部图文与交互，并内置**云端每日热更新桥接**（`mobile-app/native-bridge.js`）：
- App 启动瞬间即可离线阅读随包攻略；
- 联网后自动对比公网域名（如 `https://qiaoyou.app` 或 `https://yuyouji.app`）上的每日最新攻略，自动同步更新，**以后每天新增城市无需重新打包或重新提交审核！**

---

## 一、免装 Xcode / Android Studio：云端 3 分钟一键打包

推上 GitHub 仓库后：
1. 打开你的 GitHub 仓库 → 点击顶部 **Actions**；
2. 左侧选择 **Build Android APK & iOS App (Capacitor)**；
3. 点击右侧 **Run workflow**，输入你买好的域名（例如 `qiaoyou.app` 或 `yuyouji.app`）与 App 名称（如 `巧游` / `瑜游记` / `山海行纪`），点运行；
4. 约 3–5 分钟后，在页面底部的 **Artifacts** 直接下载：
   - **`ShanHai-Android-APK`**：解压出 `.apk`，发到安卓手机直接点击安装即可使用（¥0 成本）！
   - **`ShanHai-iOS-XcodeProject`**：已生成完整图标、启动屏与通过 Release 编译校验的 iOS 原生 Xcode 工程。

---

## 二、如何装到 iPhone（iOS 真机 / TestFlight / App Store）

苹果系统强制要求真机安装包必须经过 Apple 证书签名：
1. **方式 A（最推荐 · 正式上架或发 TestFlight）**：
   - 注册 **Apple Developer Program**（[developer.apple.com](https://developer.apple.com)，年费 **\$99 / 年**，支持支付宝付款）；
   - 在 GitHub 仓库配置 Apple 签名证书 Secret，或用 Xcode 打开 `ShanHai-iOS-XcodeProject` → 选择你的 Team → **Product → Archive → Distribute to TestFlight / App Store**；
   - TestFlight 可直接邀请最多 100 位朋友免费在 iPhone 安装测试。
2. **方式 B（今天零成本立刻用）**：
   - 在 iPhone Safari 打开你的域名，点底部分享 → **添加到主屏幕**，即可获得全屏、无地址栏、带独立朱砂印章图标与离线缓存的准原生体验。

---

## 三、更换已购域名（仅需 2 处）

若最终购买的是 `yuyouji.app`，只需将以下两处中的 `qiaoyou.app` 替换为 `yuyouji.app`（或在运行 GitHub Actions 时直接填入 `remote_domain` 参数）：
- `mobile-app/capacitor.config.json`（`appId` 改为 `app.yuyouji.shanhai`）
- `mobile-app/remote-config.json`（`remoteBaseUrl` 改为 `https://yuyouji.app`）
