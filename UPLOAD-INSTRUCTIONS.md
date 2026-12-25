# Daily Tracker v1.3.0 完整替换包

本包不包含 `app.js.change.txt`、`index.html.change.txt` 等补丁说明文件。

## 上传方式

把 ZIP 解压后，将文件按原有相对路径上传到 GitHub 仓库根目录：

- **完整替换**仓库根目录的 `sw.js`。
- **新增** `VERSION.json`、`CHANGELOG.md`、`VERSIONING.md`。
- **新增** `scripts/check-version.py`。
- **新增** `.github/workflows/version-check.yml`。

`app.js` 和 `index.html` 本次不要求替换。现有 `app.js` 的 SW 注册 URL 查询参数仍为 `v=1.1.0`，这只是脚本 URL 的缓存刷新参数；浏览器仍会对该 Service Worker URL 检查脚本内容是否变化。待本版部署和验收后，再安排下一次应用脚本版本更新，避免本次为了统一字符串而让你手工替换不必要的大文件。

## 上传后

1. 确认 GitHub Actions 中 Version consistency 通过。
2. 等待 Cloudflare Production 部署完成。
3. 手机上清除该站点缓存/网站数据（目前无正式数据时可操作），重新打开网址。
4. 测试在线访问、离线启动和 PWA 安装。

注意：本次 Service Worker 只清理 Cache Storage，不会删除 IndexedDB。不要把浏览器“清除网站数据”作为日常升级步骤。
