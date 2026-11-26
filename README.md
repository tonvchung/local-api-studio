<div align="center">
  <img src="icons/icon128.png" width="96" height="96" alt="Local API Studio 图标">

  # Local API Studio

  **纯本地、无需登录的 API 调试与接口测试工具**

  一款基于 Manifest V3 的浏览器扩展，支持 REST/HTTP 请求、集合、环境变量和动态脚本。

  <p>
    <a href="https://chromewebstore.google.com/detail/local-api-studio/ljpcleiifdjhgiojmfcamfmehjnmnmjc">
      <img src="https://img.shields.io/badge/Chrome_Web_Store-扩展商店-4285F4?logo=googlechrome&logoColor=white" alt="Chrome Web Store">
    </a>
    <a href="https://microsoftedge.microsoft.com/addons/detail/local-api-studio/mjbkjnidkalfpkmahkbnmlcddomehkan">
      <img src="https://img.shields.io/badge/Microsoft_Edge-扩展商店-0078D7?logo=microsoftedge&logoColor=white" alt="Microsoft Edge 扩展商店">
    </a>
    <a href="https://github.com/tonvchung/local-api-studio/blob/main/LICENSE">
      <img src="https://img.shields.io/badge/License-MIT-green.svg" alt="MIT License">
    </a>
    <img src="https://img.shields.io/badge/Manifest-V3-blueviolet" alt="Manifest V3">
    <img src="https://img.shields.io/badge/Dependencies-0-success" alt="Zero Dependencies">
  </p>
</div>

## 为什么使用 Local API Studio？

- **数据留在本机**：集合、环境、草稿、历史和响应缓存均保存在浏览器扩展的本地存储中，无需注册或登录。
- **原生轻量**：使用 HTML、CSS 和原生 JavaScript，无第三方运行时依赖，无需 Node.js，也无需构建。
- **覆盖日常调试**：从请求编辑、认证和环境变量，到动态脚本、响应预览及 Postman 数据迁移。
- **可自由审计和修改**：源代码完整开放，采用宽松的 MIT 许可证。

## 功能特性

| 模块 | 功能 |
| --- | --- |
| HTTP 请求 | GET、POST、PUT、PATCH、DELETE、HEAD、OPTIONS；Query 参数和自定义请求头 |
| 请求体 | JSON、Text、form-data、x-www-form-urlencoded；JSON 格式化与单行压缩 |
| 身份认证 | Bearer Token、Basic Auth、API Key（Header 或 Query） |
| 集合管理 | 新建集合、保存请求、搜索筛选、跨集合保存、删除管理 |
| 环境变量 | 多环境切换，在 URL、参数、请求头、请求体和认证信息中使用 `{{variable}}` |
| 动态脚本 | 请求前与响应后 JavaScript 脚本，支持 async/await、Web Crypto 和控制台日志 |
| 脚本隔离 | 沙箱页面与 Web Worker 双层隔离，禁止脚本直接发起网络请求，单次执行最长 8 秒 |
| 响应查看 | 状态码、耗时、大小、响应头、实际请求头、实际请求体、原始/处理后响应 |
| 响应处理 | JSON 美化、文本复制、文件下载、图片预览、沙箱化 HTML 预览 |
| 历史记录 | 最多保留最近 100 条记录，并缓存响应及请求快照，可恢复上次结果 |
| 导入导出 | 导出集合与环境；导入本工具备份、Postman Collection v2.x 和 Postman Environment |
| 使用体验 | 草稿自动保存、请求取消、60 秒请求超时、中英文扩展信息、快捷键 |

## 安装

### 方式一：从扩展商店安装（推荐）

- **Google Chrome**：打开 [Local API Studio - Chrome Web Store](https://chromewebstore.google.com/detail/local-api-studio/ljpcleiifdjhgiojmfcamfmehjnmnmjc)，点击 **添加至 Chrome**。
- **Microsoft Edge**：打开 [Local API Studio - Microsoft Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/local-api-studio/mjbkjnidkalfpkmahkbnmlcddomehkan)，点击 **获取**。

安装完成后，点击浏览器工具栏中的扩展图标即可使用。

### 方式二：从源代码安装

```bash
git clone https://github.com/tonvchung/local-api-studio.git
```

1. 在 Edge 或 Chrome 中打开扩展管理页（`edge://extensions/` 或 `chrome://extensions/`）。
2. 开启左侧的 **开发人员模式**。
3. 点击 **加载解压缩的扩展**。
4. 选择克隆下来的 `local-api-studio` 目录，即包含 `manifest.json` 的这一层。
5. 点击浏览器工具栏中的 **Local API Studio** 图标打开独立工作台。

> 源代码无需安装依赖或执行构建命令，修改后可在扩展管理页点击“重新加载”。

## 快速开始

1. 点击 **新建请求**，选择请求方法并输入完整的 `http://` 或 `https://` URL。
2. 按需填写 Query 参数、请求头、请求体和认证信息。
3. 点击 **发送**，或按 `Ctrl + Enter`。
4. 在下方查看响应体、响应头、实际请求内容、耗时和大小。
5. 点击 **保存**，将请求保存到本地集合。

### 使用环境变量

在顶部点击环境管理按钮，新建环境并添加变量，例如：

| Key | Value |
| --- | --- |
| `baseUrl` | `https://api.example.com` |
| `token` | `your-token` |

选中该环境后，在请求中使用：

```text
{{baseUrl}}/users
```

认证 Token 可写为 `{{token}}`。只有当前环境中已启用的变量会参与替换。

### 快捷键

| 快捷键 | 操作 |
| --- | --- |
| `Ctrl + Enter` | 发送请求 |
| `Ctrl + S` | 保存请求 |
| `Ctrl + N` | 新建请求 |

macOS 上对应的 `Cmd` 组合键同样可用。

## 动态脚本

脚本只在你主动发送请求时执行，运行在本机沙箱中。单次执行超过 8 秒会被终止。脚本无法直接访问 `fetch`、XMLHttpRequest、WebSocket、浏览器存储或扩展 API；Web Crypto 操作通过受控桥接完成。

### 请求前脚本

可用对象：`api.request`、`api.environment`、`console` 和 `crypto`。

```javascript
// 添加时间戳和 SHA-256 签名
const timestamp = Date.now().toString();
const data = new TextEncoder().encode(timestamp);
const digest = await crypto.subtle.digest('SHA-256', data);
const signature = Array.from(new Uint8Array(digest), (byte) =>
  byte.toString(16).padStart(2, '0')
).join('');

api.request.setHeader('X-Timestamp', timestamp);
api.request.setHeader('X-Signature', signature);
api.request.setQueryParam('ts', timestamp);
```

常用接口：

```javascript
api.request.url = 'https://api.example.com/users';
api.request.method = 'POST';
api.request.setHeader('X-Custom-Header', 'value');
api.request.removeHeader('X-Custom-Header');
api.request.setQueryParam('page', '1');
api.request.removeQueryParam('page');
api.request.setBody({ hello: 'world' }, 'json');

api.environment.get('key');
api.environment.set('key', 'value');
api.environment.unset('key');
api.environment.all();
```

> 使用脚本修改环境变量前，请先在顶部选择一个环境。

### 响应后脚本

可用对象：`api.response`、`api.environment`、`console` 和 `crypto`。

```javascript
// 读取并重新格式化 JSON 响应
const data = JSON.parse(api.response.body);
api.response.setBody(JSON.stringify(data, null, 2));
console.log('HTTP 状态码：', api.response.status);
```

响应后脚本适合解密、转换或整理展示内容。处理前的内容仍可在 **原始响应体** 标签中查看。

## 导入与导出

- 点击侧栏底部的 **导出** 按钮，可勾选一个或多个集合，将所选集合和全部环境导出为 JSON 文件；历史记录不包含在导出文件中。
- 点击 **导入** 按钮，可导入本工具的备份文件、Postman Collection v2.x 或 Postman Environment。
- 单个导入文件最大为 10 MB。
- Postman 导入主要迁移常见请求字段；Postman 脚本等高级能力不会自动迁移。
- 出于安全和浏览器存储限制，`form-data` 中选择的本地文件不会持久化，重新打开请求后需要再次选择文件。

> 导出文件可能包含 Token、密码、Cookie 或其他敏感环境变量，文件本身不会加密。请妥善保管，不要提交到公开仓库。

## 权限与隐私

| 权限 | 用途 |
| --- | --- |
| `storage` | 保存集合、环境、草稿、历史记录和窗口状态 |
| `unlimitedStorage` | 允许保存较大的本地历史记录与响应缓存 |
| `webRequest` | 捕获由本扩展发起的请求头，用于展示浏览器自动添加的 Header |
| `<all_urls>` | 允许向你主动填写的 HTTP/HTTPS API 地址发送请求，并读取对应请求头事件 |

Local API Studio 没有账号体系、云端工作区或自有后端，也不包含广告或统计 SDK。除你主动发起的 API 请求外，扩展不会把集合、环境变量或历史记录上传到其他服务器。请求默认不携带浏览器 Cookie（`credentials: 'omit'`）。

本地存储和导出文件并非专用加密保险库。请勿在不受信任的设备上保存高价值凭据，并及时清理不再需要的历史记录。

## 项目结构

```text
local-api-studio/
├── _locales/                 # 扩展名称与描述的本地化信息
├── icons/                    # 扩展图标
├── js/
│   ├── app.js                # 工作台状态与交互
│   ├── request.js            # 请求构造、发送与响应解析
│   ├── response.js           # 响应查看器
│   ├── response-cache.js     # 历史响应序列化与恢复
│   ├── store.js              # 本地工作区持久化
│   ├── importers.js          # 本地备份与 Postman 数据导入
│   ├── script-runner.js      # 脚本执行与 Web Crypto 桥接
│   ├── script-sandbox.js     # 沙箱 Worker 与脚本 API
│   ├── request-header-capture.js
│   ├── dom.js                # DOM 与通用 UI 工具
│   └── utils.js              # 数据模型和通用函数
├── app.html                  # 主工作台
├── sandbox.html              # 动态脚本沙箱入口
├── background.js             # 扩展窗口管理
├── manifest.json             # Manifest V3 配置
└── styles.css                # 工作台样式
```

## 参与贡献

欢迎通过 [Issues](https://github.com/tonvchung/local-api-studio/issues) 反馈问题，或提交 Pull Request。

1. Fork 本仓库并创建功能分支。
2. 保持项目零运行时依赖和无需构建的特点，除非有充分理由引入工具链。
3. 在 Chrome 或 Edge 的开发者模式中实际验证请求、存储和脚本相关改动。
4. 不要提交真实 Token、密码、接口地址中的敏感参数或个人工作区备份。
5. 清楚说明改动内容、验证步骤及可能影响的权限或隐私行为。

## 开源协议

本项目采用 [MIT License](LICENSE)。你可以自由使用、复制、修改和分发，但需保留原作者的版权与许可证声明；软件按“原样”提供，不附带担保。

---

<div align="center">
  由 <a href="https://github.com/tonvchung">tonvchung</a> 维护 · 如果这个项目对你有帮助，欢迎点亮 Star ⭐
</div>
