# @opentj/dsh-oauth2-provider

给 DeepSeek Harness（DSH）补上通用 OAuth2 登录能力：**通用 OAuth2（授权码 / PKCE）登录 + token 自动续期**，并在 Plugins 页提供配置表单。

DSH 自带的 `@deepseek-ai/dsh-llm-pi-ai` 已经能调任意 OpenAI 兼容网关（`api: openai-completions`），但手写 provider 路由只能通过 API key（`apiKeyEnv` 凭据引用）认证，没有可配置的 OAuth2 流程。这个插件负责登录与 token 生命周期，把 access token 镜像到一个普通 DSH 凭据引用里，模型请求仍由 `llm-pi-ai` 负责。

## 组成

- `index.js`：Host 插件。注册授权流程 `oauth2-provider/<id>`，把 token 存进 DSH 凭据记录（grant record），启动时和到期前自动用 refresh token 续期，并同步写入 `credentialRef` 指向的凭据引用；同时注册 `/oauth2-login`、`/oauth2-status`、`/oauth2-logout` 三个聊天命令。
- `client.js`：Browser 端配置页。在 **Plugins** 页对应 bundle 行的 config 页面中编辑可热更新的字段，不需要构建步骤。
- `cordis.patch.yml`：bundle 的默认配置。新装即指向太极 OAuth2，公开客户端 ID 为 `qcode`。
- `locale/`、`icon.svg`、`README.md`：插件管理页展示用。
- 运行时 npm 依赖只有 `@deepseek-ai/schemastery`（用于导出 `Config` schema，让 DSH 能渲染配置表单）。

## 默认配置（公司内部网络 / 太极 OAuth2）

安装 `0.2.2` 后，如果没有在用户的 profile 里覆盖 `oauth2-provider`，默认就是：

| 字段 | 默认值 |
| --- | --- |
| `id` | `tj` |
| `label` | `公司内部网络` |
| `credentialRef` | `OAUTH2_ACCESS_TOKEN` |
| `authUrl` | `https://auth.taiji.com.cn/realms/taiji/protocol/openid-connect/auth` |
| `tokenUrl` | `https://auth.taiji.com.cn/realms/taiji/protocol/openid-connect/token` |
| `clientId` | `qcode` |
| `scope` | `openid profile email` |
| `redirectUri` | `http://127.0.0.1:43782/oauth2/callback` |
| `mode` | `pkce` |

也就是说，**全新安装后不需要先改 YAML 就能发起太极 OAuth2 登录**。默认配置包含太极 OAuth2 端点以及公开的 `qcode` 客户端 ID；它们会随公共 npm 包一起分发。非太极 OAuth2 服务请覆盖这些字段，或在配置页里恢复默认后再修改。

默认配置只是 bundle 的 composition 层默认值。把 `authUrl`、`tokenUrl`、`clientId` 显式写成空串仍然表示“未配置”：插件会保持启用，登录命令会返回明确的未配置提示，而不是悄悄回退到太极。安装后也不会自动登录。

## 安装

要求 DSH `^0.3.0-rc.4`（与 `engines.dsh` 一致）。安装或升级后，如果 profile 没有启用 HMR，需要重启 `dsh web` 或对应的 DSH 进程。已有的用户配置不会被 bundle 默认值覆盖。

### 从 npm 安装（推荐）

```sh
dsh plugin --profile web add '@opentj/dsh-oauth2-provider@latest'
```

把 `web` 换成实际使用的 profile 名。需要固定版本时，把 `@latest` 换成具体版本，例如 `@0.2.2`。

### 从旧版迁移

- 0.1.0 的包名是 `dsh-oauth2-provider`。
- 0.1.1 虽然包名已经改为 `@opentj/dsh-oauth2-provider`，但 bundle 行名仍是旧的 `dsh-oauth2-provider`，直接安装会报 `Cannot find package 'dsh-oauth2-provider'`。
- 0.1.2 起包名、bundle 行名和插件索引统一为 `@opentj/dsh-oauth2-provider`；0.2.0 起增加浏览器配置页和太极默认配置；0.2.1 修复浏览器配置页因缺少服务注入而无法同步的问题；0.2.2 将默认显示名改为更通用的“公司内部网络”。

如果当前 profile 里装过旧包，先移除，再安装新包：

```sh
# 0.1.0 的无 scope 旧包
dsh plugin --profile web remove dsh-oauth2-provider

# 曾直接安装过 0.1.1 的话
dsh plugin --profile web remove @opentj/dsh-oauth2-provider

dsh plugin --profile web add '@opentj/dsh-oauth2-provider@latest'
```

如果你的 profile 覆盖层 `cordis.patch.yml` 里给 `oauth2-provider` 行写死了 `name: dsh-oauth2-provider`，改成：

```yaml
name: '@opentj/dsh-oauth2-provider'
```

或者删掉 `name`，只保留 `id` 和 `config`；仅按 `id` 覆盖时不会受行名变化影响。

### 通过 DSH 插件索引

1. 打开 DSH 的 **Plugins** 页面，在 **实验性插件** 下启用 **自定义插件索引**。
2. 进入 **发现** 标签页，点击 **添加索引源**，填写仓库地址：
   `https://gitee.com/opentj/dsh-oauth2-provider`
3. 在 **OAuth2 网关登录** 卡片中点击安装。DSH 会读取仓库默认分支根目录的 `index.json`；安装确认框中的来源应为 npm，版本号以索引为准。

也可以跳过索引，直接通过 Git 安装：

```sh
dsh plugin --profile web add 'git+https://gitee.com/opentj/dsh-oauth2-provider.git'
```

### 通过 DSH 界面或 plugin_manager

- **Add plugin** 输入 `@opentj/dsh-oauth2-provider@latest`。
- 在 DSH 会话里调用 `plugin_manager` 的 `install_bundle` 时，`target` 传 `@opentj/dsh-oauth2-provider@latest`，或传本地 clone 的绝对路径。

安装后是一行 `oauth2-provider`（bundle 行），默认启用。

## 新装后仍需配置的两处

**OAuth2 配置页不会创建或修改 `llm-pi-ai` 提供方，也不会修改默认模型。** 新装后仍需单独完成这两步：

1. 在 `llm-pi-ai` 的 provider 里创建一个使用上述 `credentialRef` 的路由（`apiKeyEnv` 指向同一个凭据引用）。
2. 选择默认模型（例如通过 DSH 的模型设置，或 profile 里的 `agent-default-model`）。

以**公司内部网络**为例，profile（`~/.dsh/profiles/web/cordis.patch.yml`）里需要类似这样的两个条目；其中 `llm-pi-ai` 和默认模型条目不由本插件的配置页管理：

```yaml
- id: llm-pi-ai
  config:
    providers:
      tj:
        displayName: 公司内部网络
        apiKeyEnv: OAUTH2_ACCESS_TOKEN
        api: openai-completions
        baseURL: http://192.168.69.126:6573/v1
        models:
          - id: deepseek-v4.1-flash
            name: deepseek-v4.1-flash
            contextWindow: 262144
            # DSH 把 maxTokens 当作每次请求预留的输出额度，
            # 必须小于 contextWindow 才给消息留出预算。
            maxTokens: 131072

- id: agent-default-model
  name: "@deepseek-ai/dsh-agent-default-model"
  config:
    provider: tj
    model: deepseek-v4.1-flash
```

注意：

- 上面的 `llm-pi-ai` 条目是**覆盖**该插件的完整 `config`；如果你原来已经配了别的 provider，要把自己的 provider 一起写进 `providers` 下，别丢掉它们。
- 网关的 `maxTokens` 要 ≤ 网关的 `max_model_len`（太极是 262144）；否则网关会返回 `max_tokens=... cannot be greater than max_model_len=...` 的 400。
- `oauth2-provider` 自身的 `credentialRef` 必须和这里的 `apiKeyEnv` 一致（默认都是 `OAUTH2_ACCESS_TOKEN`）。
- 如果使用 `authorization_code` 模式（confidential client），在配置页填 `clientSecretRef`，并通过 DSH 凭据存这个引用；不要在配置里写明文。PKCE 模式不需要。
- `redirectUri` 必须是 `http://127.0.0.1:<端口>/...`、`http://localhost:<端口>/...` 或 `http://[::1]:<端口>/...`，端口要和认证平台登记的 redirect URI 一致（太极登记的是 `43782`）。

## 配置页

打开 DSH 的 **Plugins** 页面，进入 `oauth2-provider`（OAuth2 网关登录）这一行的配置页即可编辑。它不是 Settings 页面，也不会编辑 `llm-pi-ai` 或默认模型。

配置页只把**用户明确改动过的字段**提交给 Host，不会把整套默认值固化进 profile，因此以后升级包时仍能继承新的默认值。第一次编辑时会记录当前 revision，保存时用它做冲突保护；如果编辑期间配置在别处发生变化，页面会提示先加载最新值再保存。

页面中的操作：

- **Save changes**：只保存有变化且通过校验的字段。
- **Discard changes**：丢弃当前未保存的暂存编辑，不修改 Host。
- **Reset**（单个字段）/ **Reset all overrides**：取消用户覆盖，让字段重新继承 bundle 默认值（保存前只是暂存，仍需点击 Save）。
- **Load latest**：发生 revision 冲突后重新读取 Host 上的最新值。
- 字段验证失败时保存按钮不可用，并显示具体错误。

页面字段包括 `label`、`credentialRef`、`authUrl`、`tokenUrl`、`clientId`、`clientSecretRef`、`scope`、`redirectUri`、`mode`、`loginTimeoutMs`、`refreshSkewMs`、`refreshIntervalMs`、`openBrowser`。

`id` 是非 volatile 字段，**不能**在配置页修改；需要在 `cordis.patch.yml` 中修改并重载 DSH。`id` 变化后 credential record 键会从 `oauth2-provider/<旧 id>` 变成 `oauth2-provider/<新 id>`，旧 token 需要清理或重新登录。

生效时机和注意事项：

- `authUrl`、`tokenUrl`、`clientId`、`mode`：下次登录或刷新时生效。
- `credentialRef`：修改后旧凭据引用里的 token 可能成为孤立记录，请检查并清理旧引用；同时更新 `llm-pi-ai` 的 `apiKeyEnv`。
- `label`：用于登录提示和状态消息；新的名称在流程列表里可能要等 DSH 重载后才显示。
- `clientSecretRef` 只保存引用名，配置页不会显示或保存客户端密钥明文。
- 只支持本地 loopback 回调，Host 和浏览器需要能在同一台机器上完成回调；远程 DSH 部署需要改成 device flow 或手动粘贴授权码。

## 使用

1. 首次安装并升级后，按上面的说明配置 `llm-pi-ai` 和默认模型（这一步不能由本插件配置页代替）。
2. 在任意会话的聊天输入框输入 `/oauth2-login`，浏览器会打开网关的登录页（没装 `xdg-open`，或关闭了自动打开浏览器时，登录 URL 会打印在 DSH Host 终端里，手动打开即可）。
3. 登录完成后回到 DSH，`/oauth2-status` 应显示已登录和过期时间。
4. 模型选择器里选对应的 provider / 模型即可对话。token 到期前插件会自动 refresh；如果 refresh token 也过期，重新执行 `/oauth2-login`。
5. `/oauth2-logout` 删除本地 grant 并清除当前 `credentialRef` 对应的凭据引用；它不会在服务端吊销 token。

## 限制

- 只支持本地 loopback 回调，Host 和浏览器需要在同一台机器上；远程 DSH 部署需要改成 device flow 或手动粘贴授权码。
- 并发请求时刷新在 `modifyRecord` 的写锁里完成，多个进程不会重复用同一个 refresh token。
- 配置页只编辑本插件自己的 volatile 字段；`id` 只能改 YAML 并重启，`llm-pi-ai` 提供方和默认模型也必须单独配置。
- 客户端 secret 只能通过 `clientSecretRef` 凭据引用提供，配置里不存明文。

## 测试

```sh
npm test
```

测试用本地 HTTP 假 OAuth2 服务验证 PKCE 授权 URL / code_verifier、client_secret 模式、刷新 token 与凭据引用同步、配置校验，以及包名与 bundle 行名的一致性；0.2.0 起还增加了 Host schema 默认值、显式空配置、volatile 动态读取和 `client.js` 模块加载 / slot 注册 / 服务注入声明的静态测试。静态测试不代表也没有进行真实浏览器视觉验证。
