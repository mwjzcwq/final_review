# 安卓 APK 云端自动编译与 GitHub 热更新部署指南

全程**不需要在你电脑上安装 Android Studio 或任何安卓工具（零 C 盘占用）**，推送到 GitHub 后云端约 1 分钟即可自动生成可直接安装的 `.apk`（约 1.2 MB）。

---

## 一、3 分钟首次生成安卓 APK

### 第 1 步：在 GitHub 新建一个 Public（公开）仓库
1. 登录 GitHub，点击右上角 `+` → **New repository**。
2. 仓库名随便起（例如 `final-review-2027`），可见性选择 **Public**（公开仓库免费用 Actions，且手机热更新拉取 `data.js` 无需 Token）。
3. **不用勾选** Add a README / .gitignore，直接点 **Create repository**。
> 🔒 **隐私安全保障**：根目录下的 `.gitignore` 已自动排除 `materials/`（173 张试卷原图）、`01_Inbox/`~`04_Cheatsheet/` 和 `.zip`，推送到 GitHub 的只有纯前端网页与安卓壳代码（不到 1 MB）。

### 第 2 步：把 `E:\AI_Workspace\final-review\` 推送到你的 GitHub 仓库
在 `E:\AI_Workspace\final-review\` 目录下打开终端，依次执行（把下面的链接替换成你刚建的仓库地址）：

```powershell
git init
git branch -M main
git add .
git commit -m "init: 2027 final review offline site & android app"
git remote add origin https://github.com/你的用户名/你的仓库名.git
git push -u origin main
```

> ✨ **零手动配置**：Gradle 构建脚本会自动读取你的 GitHub 用户名和分支名写入 APK，无需改任何源码！

### 第 3 步：下载编好的 APK 发给室友安装
1. 推送成功后，打开你的 GitHub 仓库，点击顶部的 **Actions** 页签。
2. 看到名为 **Build Android APK** 的工作流正在运行（约 1 分钟变绿打勾 ✅）。
3. 点进去，拉到页面最下方 **Artifacts** 区域，点击下载 **`FinalReview-2027-Android-APK`**，解压出里面的 **`FinalReview-2027-Android.apk`** 直接微信发给室友安装即可！

---

## 二、以后如何“热更新”题库（全宿舍不用重装 APK！）

当你补充了新考点、新闪卡（比如大英划重点）或修改了考试日程时：

1. 修改 [site/data.js](./site/data.js) 保存；
2. 打开 [site/version.json](./site/version.json)，把 `version` 改大一点并写一句更新说明，例如：
   ```json
   {
     "version": "2026.12.23.1",
     "notes": "补充了大学英语老师划重点 20 条"
   }
   ```
3. `git add site/data.js site/version.json && git commit -m "update bank" && git push`（甚至可以直接在 GitHub 网页版里在线编辑这两个文件并点 Commit！）。
4. 室友下次打开安卓 App 时，后台会自动依次尝试 **GitHub Raw / jsDelivr 国内节点 / 镜像源** 拉取最新 `data.js`，下载校验完成后弹窗提示 **“发现最新题库，是否立即刷新”** —— 点一下立即生效，**原有背诵进度与标星全部保留，永远不用重新装 APK！**
5. 没网（图书馆/地铁/断网）时会自动静默跳过检查，100% 秒开本地离线题库。
