# 豆包 Dream Skin

给 macOS 豆包桌面端换一套可恢复的外观。当前原型使用本机回环 CDP 注入 CSS 和少量 DOM 标记，保留豆包原生侧栏、对话、输入框、附件与模型功能。

项目参考了 [Fei-Away/Codex-Dream-Skin](https://github.com/Fei-Away/Codex-Dream-Skin) 的安全边界与常驻注入思路，并针对豆包的双层应用结构重新实现。

## 当前能力

- “Rose Atelier”默认主题：玫瑰粉侧栏、人物横幅、四张推荐卡片和柔和输入区
- 首屏人物图为项目专用生成素材，位于 `windows/assets/rose-hero.png`
- 通过文本、位置和尺寸识别 `doubao://doubao-chat/` 页面区域，降低类名更新造成的失效概率
- 页面跳转、切换对话和局部重绘后自动补回主题
- CDP 仅监听 `127.0.0.1`
- 不修改 `/Applications/Doubao.app`、代码签名或豆包账号目录
- 可验证注入状态并保存当前窗口截图
- 一键移除注入并按官方方式重启豆包

## 使用方法

第一次使用，双击：

```text
Install Doubao Dream Skin.command
```

安装器会把运行文件复制到 `~/.doubao/doubao-dream-skin`，并在桌面创建三个入口：

- `豆包 Dream Skin.command`：启动或重新应用主题
- `豆包 Dream Skin - 验证.command`：检查状态并保存截图
- `豆包 Dream Skin - 恢复.command`：移除主题并正常重启豆包

从仓库直接测试：

```bash
npm test
./scripts/start-dream-skin-macos.sh --assets-dir windows/assets --restart-existing
./scripts/verify-dream-skin-macos.sh --screenshot "$HOME/Desktop/豆包 Dream Skin 验证.png"
./scripts/restore-dream-skin-macos.sh --restart-doubao
```

豆包已运行且没有调试端口时，启动器需要重启一次豆包。关闭前请先处理仍在编辑的消息。

## 发布打包

在已提交的 Git 工作树中执行：

```bash
npm run build:release
```

脚本会基于当前 `HEAD` 生成 `dist/doubao-dream-skin-<version>.zip` 和对应的 SHA-256 校验文件。`reference/`、`verification/` 和本机运行数据不会进入发布包。

## 兼容范围

当前已针对以下本机版本开发：

- Doubao 2.18.12
- 内嵌 Doubao Browser 135.0.7049.72
- Apple Silicon macOS

豆包更新可能调整页面结构。注入器会先核对 `chrome://doubao-chat/` 和关键界面信号，再写入样式；验证失败时会保留日志，便于更新识别规则。

## 界面规范

新主题和布局修改必须遵守 [豆包皮肤界面规范](docs/INTERFACE-SPEC.md)。文档包含侧栏安全区、横幅图片比例、文字避让、卡片排列、响应式策略和验收清单。

## 文件位置

| 内容 | 路径 |
| --- | --- |
| 安装目录 | `~/.doubao/doubao-dream-skin` |
| 状态与日志 | `~/Library/Application Support/DoubaoDreamSkin` |
| 当前状态 | `~/Library/Application Support/DoubaoDreamSkin/state.json` |

## 安全说明

CDP 对本机程序具有较高权限。主题运行期间请勿执行来源不明的程序。恢复脚本会停止注入器，并移除页面中的主题节点。

本项目为非官方工具，与字节跳动、豆包及 OpenAI 无隶属关系。
