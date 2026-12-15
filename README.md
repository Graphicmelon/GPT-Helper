<div align="center">
  <img src="src/icons/icon-128.png" width="72" alt="">
  <h1>GPT Helper</h1>
  <p>在 ChatGPT 侧栏勾选多条对话，一次删掉。</p>
  <p><a href="https://github.com/Graphicmelon/GPT-Helper/releases/latest/download/GPT-Helper.zip"><strong>下载扩展</strong></a> · <a href="#安装">安装说明</a> · <a href="https://github.com/Graphicmelon/GPT-Helper/issues">反馈问题</a></p>
</div>

打开 ChatGPT，点击「最近对话 / Recents」右边的双勾图标。选好要删的对话，在侧栏底部核对数量，再点一次确认。

<div align="center">
  <table>
    <tr><th>① 打开批量管理</th><th>② 勾选对话</th></tr>
    <tr>
      <td><img src="docs/images/recents.jpg" width="260" alt="Recents 标题最右侧的双勾入口"></td>
      <td><img src="docs/images/selection.jpg" width="260" alt="四条对话中选中了露营清单和手冲粉水比"></td>
    </tr>
    <tr><th>③ 核对数量</th><th>④ 确认或取消</th></tr>
    <tr>
      <td><img src="docs/images/action.jpg" width="260" alt="侧栏底部显示删除 2 个对话"></td>
      <td><img src="docs/images/confirm.jpg" width="260" alt="原位出现确认删除 2 个和取消按钮"></td>
    </tr>
  </table>
</div>

> [!IMPORTANT]
> **删除后无法通过扩展恢复。**「全选」只选中侧栏当前已加载的对话。滚动后，之前勾选的对话仍会计入总数。

删除时可以看到进度。点「停止」会取消排队中的操作，已经发出的请求仍可能生效。如果中途出错，扩展会停下来。点「重试」会先核对列表，等你再次确认才继续。

## 安装

1. [下载 GPT-Helper.zip](https://github.com/Graphicmelon/GPT-Helper/releases/latest/download/GPT-Helper.zip)，解压到一个打算长期保留的文件夹。
2. 在地址栏打开 `chrome://extensions`（Chrome）或 `edge://extensions`（Edge），开启「开发者模式」。
3. 点击「加载已解压的扩展程序」，选择解压后包含 `manifest.json` 的文件夹。
4. 刷新 [ChatGPT](https://chatgpt.com/)，展开左侧栏。

## 隐私

扩展只在 `chatgpt.com` 上运行，使用你当前的登录状态，不需要 API Key。它不下载聊天正文或附件，也不向开发者发送数据。

GPT Helper 是独立的开源项目。ChatGPT 网页改版或接口变动可能影响使用。如果入口消失了，欢迎[提交问题](https://github.com/Graphicmelon/GPT-Helper/issues)，截图前请遮住个人信息。

## 本地开发

使用 Node.js 22.12+ 或 24，在项目根目录运行以下命令。

```sh
npm ci
npm run check
```

测试通过后，加载 `dist/` 文件夹即可。想试试删除流程，可以运行 `npm run demo`，打开终端里的本地地址。演示页只使用虚构数据。

© 2026 Graphicmelon · [GPL-3.0-only](LICENSE)
