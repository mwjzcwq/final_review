# Final Review（2027 期末复习工作区 & 离线共享复习站）

大学期末复习专属独立工作区，包含原始资料库 `materials/`、完全离线的纯前端复习站 `site/` 以及可直接发给室友的分享压缩包 `final_review_share.zip`。

## 目录结构

| 路径 | 用途 | 说明 |
| :--- | :--- | :--- |
| `materials/` | 7 门课程的原始试卷、模拟题、题库图片 | 只读不覆写，共收录 173 张本地图片 |
| `site/` | **完全离线的纯前端复习站** | 双击 [index.html](./site/index.html) 即可断网使用 |
| `site/data.js` | **统一题库与公式数据源** | 后续更新考点只需改这一个文件 |
| `site/vendor/katex/` | 本地离线 KaTeX 引擎与字体 | 零外网依赖，断网公式不乱码 |
| `final_review_share.zip` | 一键打包好的室友分享包 | 解压后双击 `site/index.html` 即可用 |
| `pack_share.bat` / `.ps1` | 一键重新打包脚本 | 修改 `data.js` 后双击即可刷新 zip |
| `start_mobile_lan.bat` | 宿舍局域网手机一键启动脚本 | 双击自动显示本机局域网网址，手机免解压直接刷 |
| `01_Inbox/` ~ `04_Cheatsheet/` | 日常个人复习笔记、错题与速通区 | 按科目沉淀个人笔记 |

---

## 一、如何发给室友使用

1. 直接把 `final_review_share.zip`（约 600 KB，极轻量化）发给室友。
2. 提醒室友**先完整解压压缩包**，再双击解压后的 `site/index.html`（若直接在压缩软件里预览双击，相对路径下的 `data.js` 和字体可能加载不到）。
3. 背诵闪卡进度（已掌握 / 需再背）、标星公式、浅色/深色模式均独立保存在各自浏览器的 `localStorage` 中，互不干扰。

---

## 二、如何更新内容（只需编辑 `site/data.js`）

所有日程、闪卡、公式速查表与数据结构算法预设样例全部抽离在 [site/data.js](./site/data.js) 中：

1. **修改考试时间**：编辑 `window.REVIEW_DATA.exams` 数组中对应科目的 `date` 字段（ISO 时间格式，如 `'2027-01-04T09:00:00+08:00'`）。
2. **新增背诵闪卡（马原 / 大学英语）**：在 `flashcards.marxism` 或 `flashcards['college-english']` 数组中按以下格式追加一项即可（确保 `id` 唯一）：
   ```js
   {
     id: 'en_custom_01',
     chapter: '本地资料补充',
     source: '老师划重点',
     q: '正面问题或词组',
     a: '背面标准答案',
     tip: '一句话记忆锚点或避坑提示'
   }
   ```
3. **新增公式/题型速查项**：在 `cheatsheets['科目id'].chapters` 对应章节的 `items` 数组中追加一项；公式支持标准 LaTeX（行内 `$...$`，独立公式块 `$$...$$`），建议用 ``String.raw`...` `` 包裹，无需双写反斜杠。
4. **保存后双击 `site/index.html` 刷新**即可立即看到更新效果。

---

## 三、修改完 `data.js` 后如何重新打包分享

直接**双击** `E:\AI_Workspace\final-review\` 下的 [pack_share.bat](./pack_share.bat) 即可一键重新打包（无需修改任何系统策略）。

脚本会自动将最新的 `site/` 压缩覆盖为根目录下的 `final_review_share.zip`（你也可以直接右键 `site` 文件夹选择“压缩为 ZIP 文件”重命名为 `final_review_share.zip`）。

---

项目专属安全规范见 [GEMINI.md](./GEMINI.md)。
