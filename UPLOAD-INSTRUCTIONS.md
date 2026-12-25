# Daily Tracker v1.3.1 完整替换包上传说明

本 ZIP 是完整仓库快照，不是补丁包。解压后可看到仓库根目录中的完整文件和目录。

## GitHub 上传

1. 打开 https://github.com/jenny250429/daily-tracker。
2. 建议先下载当前仓库 ZIP 作为额外备份。
3. 解压本 ZIP。
4. 将文件按原有相对路径上传到仓库根目录，覆盖同名文件并保留目录结构（包括 `.github/workflows/`、`scripts/`）。
5. 本版主要变更文件：`app.js`、`index.html`、`sw.js`、`VERSION.json`、`CHANGELOG.md`、`README.md`、`scripts/check-version.py`、`UPLOAD-INSTRUCTIONS.md`。
6. 检查 GitHub Actions 的 **Version consistency** 是否通过。
7. 等待 Cloudflare Workers Production 部署成功。

## 本版修复

- 移除应用启动时注销 Service Worker 和强制刷新逻辑。
- Service Worker 与 app.js 资源 URL 统一使用 v1.3.1，并主动检查更新。
- 修复 `index.html` 中误写入的字面量 `\\n`，整理 PWA 元数据。
- 导航请求 network-first，离线时回退到缓存应用页面；静态资源 cache-first。
- 图标缓存失败不会阻断 Service Worker 安装。

## 数据安全

- IndexedDB schemaVersion 仍为 1。
- 本版不删除、不重建、不迁移 IndexedDB。
- Service Worker 仅清理 `daily-tracker-v*` 旧 Cache Storage。
- 不要为了日常升级清除浏览器网站数据；这可能删除本地记录。

## 验收

- [ ] GitHub Actions 版本检查通过。
- [ ] Cloudflare Production 部署成功。
- [ ] Chrome Application > Manifest 能读取 manifest 和 192/512 PNG 图标。
- [ ] Application > Service Workers 显示已安装并 Activated 的 worker。
- [ ] Chrome 显示安装应用选项并可完成安装。
- [ ] 联网打开一次后，断网可启动。
- [ ] 更新前后 IndexedDB 记录保留。

代码检查通过不等于已在 Android/Chrome 实机完成安装测试；最终还需在部署后验证浏览器的安装判定。
