# Daily Tracker 版本管理规范

## 版本号

使用 `MAJOR.MINOR.PATCH`：

- **MAJOR**：不兼容的数据结构或行为变更，必须提供迁移方案。
- **MINOR**：向后兼容的新功能。
- **PATCH**：向后兼容的错误修复。

## 当前版本来源

`VERSION.json` 是当前稳定版本的版本元数据来源；`CHANGELOG.md` 记录用户可见变化。

## 每次发布

1. 更新 `VERSION.json`。
2. 在 `CHANGELOG.md` 顶部增加版本记录。
3. 更新 `sw.js` 的 `APP_VERSION` 和 `CACHE_NAME`。
4. 检查 `index.html` 中 app.js 的资源查询参数与 `app.js` 中 Service Worker URL。它们是缓存刷新参数，不是独立的版本来源；如修改应用脚本，应同步更新查询参数。
5. 运行 `python scripts/check-version.py`。
6. 推送 GitHub，等待 Cloudflare Production 部署。
7. 验收通过后创建 Git tag `vX.Y.Z`。

## 发布验收

- [ ] 版本检查脚本通过。
- [ ] Manifest 和图标均可访问。
- [ ] Service Worker 安装、激活成功。
- [ ] 在线刷新可获取最新 HTML。
- [ ] 离线时可打开已缓存应用。
- [ ] JSON 导出、导入正常。
- [ ] 更新前后 IndexedDB 数据保持不变。
- [ ] 手机 Chrome 安装与离线启动通过。
- [ ] Cloudflare Production 部署成功。

## 数据安全

Service Worker 只管理 Cache Storage。禁止在 install、activate 或版本升级过程中删除 IndexedDB 或调用应用的清空数据逻辑。

应用缓存版本与 IndexedDB `schemaVersion` 是两个独立概念，不能混用。数据库结构变化必须通过显式、可测试的 IndexedDB version upgrade 完成。
