# Chromium 编译和 Patch 指南

这份指南说明如何把 MaskPilot Browser Carriers 应用到本机 Chromium 源码，如何编译 packaged MaskPilot Chromium，如何验证运行时证据，以及如何启动桌面 UI。

## 范围

MaskPilot 的产品运行时必须是从源码编译出来的 MaskPilot-owned Chromium。

系统 Chrome、第三方 Chromium、Playwright 自带浏览器、Puppeteer 自带浏览器、下载来的浏览器二进制，只能用于开发辅助，不能作为产品指纹验收依据。

Browser Bridge 从 Profile 驱动的配置里选择 carrier requirements。Browser Carriers 实现执行机制。Runtime Adapter 负责启动和控制具体的 packaged browser runtime。

Carrier 机制包括：

- Patch。
- Hook。
- Inject。
- CDP。
- Args。
- Proxy。

当 patch、hook、inject 必须进入 Chromium 源码，才能覆盖 native、early、worker、service worker、isolated-world 或 cross-context 行为时，它们必须以版本隔离的 Chromium patchset 形式保存。

## 本机配置

Chromium 源码和编译目录是本机配置。不要提交本机绝对路径。

创建本机 Chromium 路径配置：

```powershell
Copy-Item config/chromium/chromium-paths.windows.example.json config/chromium/chromium-paths.local.json
```

Linux 或 macOS：

```bash
cp config/chromium/chromium-paths.linux.example.json config/chromium/chromium-paths.local.json
```

编辑 `config/chromium/chromium-paths.local.json`：

```json
{
  "sourceMode": "external",
  "sourceRoot": "<absolute-path-to-chromium-checkout>",
  "sourceDir": "<absolute-path-to-chromium-checkout>/src",
  "buildDir": "<absolute-path-to-chromium-checkout>/src/out/MaskPilot",
  "distDir": "browser/chromium/dist",
  "patchDir": "browser/chromium/patchsets/chromium-122",
  "overlayDir": "browser/chromium/overlay",
  "depotToolsDir": "<absolute-path-to-depot-tools>",
  "targetOs": "win",
  "targetCpu": "x64",
  "gnArgs": "is_debug=false is_component_build=false symbol_level=1"
}
```

`patchDir` 要指向目标 Chromium 大版本，例如：

```json
"patchDir": "browser/chromium/patchsets/chromium-130"
```

## Patchset 目录

每个 Chromium 大版本使用独立 patchset 目录：

```text
browser/chromium/patchsets/chromium-{major}/
```

如果 patch、hook、inject 必须应用到 Chromium 源码，它们都放到这个 patchset 目录里。

当前示例：

```text
browser/chromium/patchsets/chromium-122/
```

升级 Chromium 时，不能直接把旧 patchset 当成已经验收的新版本结果。应该为新的 Chromium 大版本创建或迁移 patchset，然后重新验证。

## 执行流程

在仓库根目录运行：

```powershell
npm run chromium:paths
npm run chromium:verify-patches
npm run chromium:apply-patches
npm run chromium:build
npm run chromium:package
npm run chromium:verify-runtime
npm run desktop:electron
```

含义：

- `chromium:paths`：打印 `chromium-paths.local.json` 中的本机 Chromium 路径。
- `chromium:verify-patches`：检查 patchset 是否能干净应用到配置的 Chromium 源码。
- `chromium:apply-patches`：把配置的 patchset 应用到 Chromium 源码。
- `chromium:build`：按配置的源码和输出目录编译 Chromium。
- `chromium:package`：把编译出的 Chromium runtime 和必要资源复制到 `browser/chromium/dist`。
- `chromium:verify-runtime`：启动 MaskPilot Chromium 并检查运行时证据。
- `desktop:electron`：启动桌面应用和 Local API，并使用 packaged MaskPilot Chromium。

## 桌面壳依赖

`npm run desktop:electron` 使用 Electron 作为桌面壳。Electron 是 npm 开发依赖，首次配置时可能会下载自己的桌面壳二进制。

这个 Electron 二进制不是产品浏览器运行时，也不是产品指纹验收依据。产品指纹验收仍然必须使用 Chromium 编译流程产出的 packaged MaskPilot Chromium。

如果 Electron 包已经存在，但二进制还没有下载完成，运行：

```powershell
npm run desktop:install-electron
npm run desktop:verify-electron
```

然后启动桌面应用：

```powershell
npm run desktop:electron
```

如果不想修改 `chromium-paths.local.json` 里的 `patchDir`，可以直接指定 patchset：

```powershell
powershell -ExecutionPolicy Bypass -File scripts/chromium/apply-patches.ps1 -PatchDir browser/chromium/patchsets/chromium-130
```

## Chromium 升级流程

更换 Chromium 大版本时：

1. 创建 `browser/chromium/patchsets/chromium-{major}/`。
2. 先恢复 `maskpilot::` helper 边界。
3. helper 边界能编译后，再恢复 Chromium call sites。
4. 保留 Chromium 原生行为作为 fallback。
5. 每个 source-level carrier 文件保持单一目的。
6. 新增 Chromium switches 和 build targets 使用 `maskpilot` 前缀。
7. 运行 patch 验证。
8. 应用 patches。
9. 编译 Chromium。
10. 打包 Chromium。
11. 验证运行时证据。
12. 启动桌面应用。

如果 `chromium:verify-patches` 失败，说明新 Chromium 源码结构和 patchset 不一致。先修复该版本 patchset 的冲突，再应用。

## 运行时验收

运行时验收必须来自 packaged MaskPilot Chromium 的浏览器证据。

最低验证：

```powershell
npm run chromium:verify-runtime
npm test
```

扩展运行时证据：

```powershell
powershell -ExecutionPolicy Bypass -File scripts/chromium/verify-runtime.ps1 -CanvasNative -CanvasFloat -WebGlNative -FontsNative -WorkerNative
```

仓库测试通过不等于浏览器指纹行为已经验收。产品指纹验收必须有浏览器观察到的运行时证据。
