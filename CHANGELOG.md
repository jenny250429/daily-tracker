# Changelog

Daily Tracker 使用语义化版本号（MAJOR.MINOR.PATCH）。

## [1.3.1] - 2026-12-26

### Fixed
- 移除应用启动时对 Service Worker 的主动注销和强制刷新逻辑。
- 统一 Service Worker 注册 URL 与应用脚本缓存参数为 v1.3.1。
- 注册时设置 `updateViaCache: "none"`，并在启动后请求检查更新。
- 修复 `index.html` 中误写入的字面量 `\\n`，整理 PWA 元数据。
- Service Worker 安装时将图标作为可选资源缓存，避免图标缺失阻断安装。
- 导航请求优先联网，离线时回退到已缓存应用壳。

### Data safety
- IndexedDB schemaVersion 保持不变；不删除、不重建、不迁移用户数据。
- Service Worker 仅管理 Cache Storage。

## [1.3.0] - 2026-12-26

### Added
- 建立正式版本元数据 `VERSION.json`。
- 建立版本管理规范 `VERSIONING.md`。
- 增加 GitHub Actions 版本一致性检查。

### Changed
- 统一 Service Worker 缓存版本为 `daily-tracker-v1.3.0`。
- 网页导航采用 network-first：在线优先获取 Cloudflare 最新页面，离线回退到缓存应用壳。
- 静态资源采用 cache-first；缓存未命中时请求网络。
- Service Worker 激活时只清理 Daily Tracker 自己的旧 Cache Storage。

### Data compatibility
- IndexedDB schemaVersion 保持为 1。
- 本版本不修改、不迁移、不清空 IndexedDB 用户数据。
