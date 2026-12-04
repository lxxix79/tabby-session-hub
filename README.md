# Session Hub

A flat, left-docked SSH session management plugin for [Tabby](https://tabby.sh/), inspired by Xshell's session sidebar and Tesla-style flat control panels.

[中文说明](#功能特性) | [English](#features)

---

## 功能特性

* **左侧扁平会话栏（Session Hub）**
  * 支持 **固定停靠（Pinned）** 与 **自动隐藏悬浮唤出（Auto-hide Overlay）**，悬浮唤出时不挤压右侧终端宽度，避免终端重绘闪烁。
  * 支持边缘拖拽调整宽度、分组默认折叠、实时模糊搜索（名称 / IP / 用户名 / 分组）。
  * 会话名称双击直连，下方 `user@host` 地址行支持鼠标划选复制；内置 `中文 / English` 界面一键切换。
* **扁平 5 栏会话编辑面板**
  * **基础连接**：名称、分组（支持直接新建分组）、Host、端口、用户名。
  * **认证与跳板**：支持密码（加密存入 Tabby Vault 静默登录）、Keyboard-Interactive、私钥文件、SSH Agent 及 Jump Host 跳板机选择。
  * **端口转发**：行内卡片式管理 `Local` / `Remote` / `Dynamic` 转发规则，无需二级弹窗。
  * **双轨保活设置**：支持**经典 SSH 协议心跳保活**（默认开启，60s 静默发送）与**空闲自动输入保活**（默认 600s，内容留空则不触发，支持 `\r` / `\b` / `\n` 转义及远端输出重置计时）。
  * **会话日志策略**：支持单会话独立覆盖全局日志开关、记录模式与保存路径。
* **内置会话日志（Session Log）**
  * **干净模式（Clean）**：完整记录会话内容，落盘前自动结算退格（`\b`）并清除 ANSI 颜色/光标控制码。
  * **原始模式（Raw）**：完整保留原始字符流与控制按键。
  * 支持自定义保存目录与文件名模板（`{session}`、`{date}`、`{time}`）。
* **一键导入搬家**
  * 支持导入 **Xshell**（`.xts` 备份包、`.xsh` 文件或整个 `Sessions` 文件夹，自动还原多级分组与隧道）、**MobaXterm**（`.mxtsessions`）、**SecureCRT**（`.ini` 目录或导出的 `.xml` 备份），自动检测并跳过重复项。

---

## 安装方法

### 方式一：直接下载 Release 安装包（推荐，无需编译）

1. 前往本仓库的 [Releases](https://github.com/lxxix79/tabby-session-hub/releases) 页面，下载最新的 `tabby-session-hub.zip`。
2. 解压后得到 `tabby-session-hub` 文件夹（内含 `package.json` 和 `dist/index.js`），将其放入 Tabby 插件目录：
   * **Windows**：`%APPDATA%\tabby\plugins\node_modules\tabby-session-hub\`
   * **macOS**：`~/Library/Application Support/tabby/plugins/node_modules/tabby-session-hub/`
   * **Linux**：`~/.config/tabby/plugins/node_modules/tabby-session-hub/`
3. 完全重启 Tabby 即可在左侧看到 **Session Hub**，并在 **Settings -> Session Hub** 中调整全局偏好。

### 方式二：从源码编译

```bash
git clone [https://github.com/](https://github.com/)lxxix79/tabby-session-hub.git
cd tabby-session-hub
npm install
npm run build
```

编译完成后，将 `package.json` 和 `dist/index.js` 复制到上述 Tabby 插件目录并重启即可。

---

## 使用提示

* **导入 Xshell `.xts` 备份**：在 Xshell 中通过 `文件 -> 导出` 生成 `.xts` 时，请勿勾选压缩包加密密码，否则插件无法读取内部 `.xsh` 条目。
* **密码保存说明**：受限于原客户端加密机制，从 Xshell / MobaXterm / SecureCRT 导入时不会迁移明文密码；可在 Session Hub 编辑面板的「认证与跳板」中重新填入密码存入 Tabby Vault，或首次连接时输入并勾选保存。

---

## Features

* **Left-Docked Session Hub**: Pin on the left or auto-hide as a non-intrusive hover overlay. Supports collapsible groups, instant search, drag-selectable `user@host` copy, and instant `EN / 中文` UI switching.
* **Flat 5-Section Session Editor**: Zero nested modals for Connection, Auth & Jump Host (with Tabby Vault integration), Inline Port Forwarding (`Local` / `Remote` / `Dynamic`), Dual-Rail Keep-Alive (SSH protocol heartbeat + idle auto-type), and Per-Session Log overrides.
* **Built-in Session Logger**: Supports **Clean** mode (resolves backspaces and strips ANSI escape sequences) and **Raw** mode, with customizable save directory and filename templates.
* **One-Click Migration**: Import SSH sessions, folder groups, and port forwarding rules from **Xshell** (`.xts` / `.xsh`), **MobaXterm** (`.mxtsessions`), and **SecureCRT** (`.ini` / `.xml`).

## License

[MIT](LICENSE)