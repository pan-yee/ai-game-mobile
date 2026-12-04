# 🏯 战国烽火录 3D · 三十六计百典守城

一款面向移动端与 PC 浏览器的**极速秒开 3D 战国城防与反攻策略爽游**，融合：
- **Wardspire (`rezics/wardspire`, Apache-2.0)**：20Hz 确定性无头塔防仿真内核、24×24 离散高程地形（`z=3` 高地射程+28% / 伤害+30%）与战报回放；
- **CoinKeep 级正交等距 3D 渲染**（Three.js + 精选 Kenney & KayKit CC0 3D 模型）：战国朱红金顶王城、旋转床弩/火炮塔、2700 株实例化草簇与松林、骨骼动画主公与兵团、背负 3D 金币堆与高台射程光圈；
- **完整《三十六计》**（36/36 全计策独立 3D 特效，战中随时换计配装）；
- **完整《春秋战国百大典故》**（100/100 独立典故 + 五大羁绊肉鸽三选一 + 永久图鉴）。

## 🌐 在线体验
- **Cloudflare Pages 正式版**：https://ai-game-zhanguo-3d.pages.dev

## 🚀 本地开发与构建

```bash
npm install
npm run dev       # 启动本地开发服务
npm test          # 运行 Wardspire 内核 + 36计 + 100典故 Vitest 单元测试
npm run build     # TypeScript 检查 + Vite 生产构建
node scripts/pack-models.mjs  # 从 assets-src/models 重新裁切动画并生成单文件压缩包 zhanguo-pack.zgz
```

## 📜 开源致谢
详见 [CREDITS.md](./CREDITS.md) 与 [packages/wardspire-core/LICENSE](./packages/wardspire-core/LICENSE)。
