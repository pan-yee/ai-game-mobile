# 🏗️《战国烽火录 3D》技术架构与开发部署文档

## 1. 技术栈与核心设计原则

- **前端构建**：TypeScript + Vite 6 + 原生 DOM/CSS（零重型前端框架开销，业务 JS 仅 ~117 KB gzip）。
- **3D 渲染**：Three.js（`WebGLRenderer` + `OrthographicCamera` 等距正交 3D 视角 + `CSS2DRenderer` 世界空间铭牌 + `PCFSoftShadowMap` 实时阴影 + `ACESFilmicToneMapping`）。
- **无头确定性仿真**：`@wardspire/core`（Apache-2.0，20Hz 固定步长仿真、24×24 离散高程寻路网格、回放日志）。
- **0 KB 增量扩展原则**：6 大历史地貌、中式飞檐王城/箭楼/投石车/猛火油柜/床子巨弩、冲车/云梯井阑车、PBR 材质与 GPU 攻城特效均采用 **程序化几何 + 内存 `CanvasTexture` 缓存**，无额外外部资源请求。

---

## 2. 仓库目录结构

```text
c:\github\ai-game-mobile
├── index.html                      # 单页入口（大厅 + 3D战场 + 全部非阻塞浮层与模态框）
├── data/                           # 数据驱动配置表（JSON）
│   ├── campaign-original.json      # 第 1–10 关经典战役配置
│   ├── campaign-expansion.json     # 第 11–50 关四篇章扩展战役配置
│   ├── hero-weapons.json           # 8 把战国神兵数值与特效配置
│   ├── siege-towers.json           # 新增床子巨弩 / 猛火油柜配置
│   ├── siege-tactics.json          # 6 攻城计 + 6 守城计配置
│   ├── warring-units.json          # 己方 7 类 + 敌方 8 类兵种配置
│   └── city-expansion.json         # 王城繁荣 Lv.1–4 与 3 类扩军配置
├── packages/wardspire-core/        # Apache-2.0 确定性塔防内核与单元测试
├── public/
│   ├── _headers                    # Cloudflare Pages 强缓存规则（/assets/* immutable 1年）
│   └── assets/
│       ├── zhanguo-pack.zgz        # 预 gzip 合并的 3D 模型与动画单文件包
│       ├── hero-banner.webp        # 大厅主视觉
│       ├── general-*.webp          # 白起 / 孙膑 / 李牧立绘
│       └── bgm-warring-states.mp3  # 战国古风背景乐
├── scripts/
│   └── pack-models.mjs             # 裁切冗余动画并打包 zhanguo-pack.zgz 的离线脚本
├── src/
│   ├── main.ts                     # UI 控制器、HUD 同步、战术小地图、引导、存档与测试钩子
│   ├── style.css                   # 暗金战国漆器 UI 样式 + 三端零重叠响应式规则
│   └── game/
│       ├── war3dEngine.ts          # 游戏主仿真引擎（AI巡战/自动升级/经济/占城/攻城镜头状态）
│       ├── scene3d.ts              # Three.js 3D 场景管理器（相机/光影/实体同步/升旗动画）
│       ├── zhanguoProps3d.ts       # 程序化战国建筑、6大地貌、冲车/云梯/战车与占城大旗生成器
│       ├── textures3d.ts           # 缓存型程序化 PBR CanvasTexture（夯土/青砖/瓦垄/水波/书法旗）
│       ├── siegeVfx3d.ts           # GPU 实例化 3D 攻城特效引擎（箭雨/火石/滚木/火油/巨浪/木屑）
│       ├── assets3d.ts             # 单包 .zgz 解压加载、GLTF 实例化与骨骼动画封装
│       ├── campaigns50.ts          # 50 关五大篇章生成器、难度曲线与推荐战力计算
│       ├── campaigns10.ts          # 向后兼容的 1–10 关与场景原型导出层
│       ├── campaignTemplates.ts    # 6 大地貌阵地、营寨与道路模板
│       ├── siegeRoutes.ts          # 道路采样与攻城推进路线工具
│       ├── siegeTactics.ts         # 攻城 6 计 + 守城 6 计配置映射
│       ├── stratagems36.ts         # 完整 36 计定义
│       ├── allusions100.ts         # 完整 100 典故与 5 大羁绊定义
│       ├── weapons.ts              # 8 把主公神兵映射与默认配装
│       ├── retention.ts            # 16 名宝五连抽、每日奇局、每日悬赏、离线屯田、战力公式
│       ├── storage.ts              # localStorage 持久化、成就与每日签到
│       └── audio.ts                # Web Audio 合成音效 + BGM 管理
└── tests/
    └── simulation.test.ts          # 覆盖全系统的 Vitest 自动化单测（52 项 + 内核 19 项 = 71 项）
```

---

## 3. 关键子系统实现机制

### 3.1 3D 渲染与城楼攻城镜头（`scene3d.ts`）
- **正交等距主镜头**：`OrthographicCamera` 配合 `CAM_OFFSET(16, 19, 16)`，提供高可读性战略视角；移动端采用 `devicePixelRatio <= 1.35` 与隔帧阴影刷新（`shadowEvery = 2`），提供高清/省电画质一键切换。
- **1.28× 攻城近景镜头**：当 `engine.siegeFocusCampId` 激活时，相机目标平滑插值至目标敌城门前方 `2.6` 单位处，`camera.zoom` 插值至 `1.28` 并调用 `updateProjectionMatrix()`；破城后锁定 `3.2s` 展示 3 面我军大旗（白起「秦」/ 孙膑「齊」/ 李牧「趙」）沿旗杆向上拉升 `+2.2` 单位的升旗动画。
- **静态几何批处理与销毁**：所有静态地形与建筑调用 `freezeStatic` 关闭每帧矩阵重算；切关时完整释放旧地形与建筑节点，防止 GPU 内存泄漏。

### 3.2 GPU 实例化 3D 攻城特效（`siegeVfx3d.ts`）
- 使用 `THREE.InstancedMesh` 池化管理箭矢、燃烧火石、焦黑弹坑、翻滚燃木、火油火焰、破门木屑、洪涛巨浪与战场浓烟，单类特效仅占 1 个 Draw Call，并集成衰减式相机震屏（`trauma`）。
- 仿真层 `War3DEngine` 通过无头事件队列 `consumeSiegeVfxEvents()` 输出特效事件，确保引擎核心完全不依赖 WebGL/DOM，可在 Node Vitest 环境中高速确定性跑测。

### 3.3 多端响应式零重叠规范（`style.css`）
- **手机竖屏（`<= 760px`）**：顶部紧凑 HUD（`<= 86px`）、雷达位于 `top: 100px; right: 6px`、底部操作栏收拢为单行横滑命令条 + 计策页签 + 技能卡（总高 `<= 152px`）、摇杆位于底部栏正上方（`bottom: 168px`）、新手引导栏置顶左侧避免遮挡底部按钮；打开抽屉自动互斥隐藏「攻城诏令」。
- **手机横屏（`max-height: 480px`）**：单行顶部 HUD、居中悬浮抽屉（`max-height: 72vh; overflow-y: auto`）杜绝顶部裁切。
- **游戏内全局提示**：统一使用 `#app-toast` 暗金漆器浮层，源码严禁使用阻塞式 `window.alert()`。

---

## 4. 自动化测试与 Playtest 钩子

- 运行 `npm test` 执行 **71 项 Vitest 单测**（覆盖 Wardspire 网格/仿真、50 关完整性、6 大场景原型、8 神兵、7 城防、7 己方 + 8 敌方兵种、36 计 + 12 攻守计、100 典故、实时赋税/占城/王城繁荣/扩军、自动指挥官、城楼镜头焦点与 0 `alert()` 静态校验）。
- 浏览器环境暴露 `window.__OHMYGAME_PLAYTEST__`（含 `snapshot`, `reset`, `selectLevel`, `step`, `buildPad`, `launchGrandSiege`, `leadArmyToSiege`, `castTactic`, `recruitSquad`, `upgradeCityProsperity`, `getFortressReadiness`, `getEconomyState`, `getCameraFocusState`），支持端到端无头浏览器回归与视觉截屏验收。

---

## 5. 生产构建与 Cloudflare Pages 部署

1. 执行 `npm test && npm run build` 生成 `dist/`（Vite 自动拆分 `three-*.js` 独立 chunk，便于长缓存复用）。
2. `public/_headers` 会随构建输出至 `dist/_headers`，为 `/assets/*` 注入 `Cache-Control: public, max-age=31536000, immutable`，为 `/index.html` 注入 `max-age=60, must-revalidate`。
3. 部署至 Cloudflare Pages 项目 `ai-game-zhanguo-3d`（生产域名：`https://ai-game-zhanguo-3d.pages.dev`），上传后须验证 `/` 及所有 hashed CSS/JS/`.zgz` 返回 HTTP 200。
