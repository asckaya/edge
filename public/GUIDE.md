# Edge Engine 快速入手指南

> 给用户与 AI Agent 使用的订阅转换说明。Web 控制台位于 `/`，本文档固定位于 `/GUIDE.md`。

Edge Engine 将一个或多个机场订阅、自建节点转换为 **Mihomo（Clash Meta）**、**Stash** 或 **sing-box** 配置，并自动加入分流规则与策略组。

---

## 在线网络与分流诊断工具箱

Edge Engine 现已内置媲美 [Net.Coffee](https://ip.net.coffee/) 的全套网络分流与安全诊断工具：

- **全能工具箱入口**: [`/tools.html`](/tools.html)
- **IP 查询与 35+ 站点分流测试**: [`/ip.html`](/ip.html) — 实时测试多站点分流出口 IP
- **DNS 泄露检测与源头 URL 追溯**: [`/dns.html`](/dns.html) — 动态随机探针与 4 步分流仿真器
- **Claude & ChatGPT AI IP 纯净度检测**: [`/claude.html`](/claude.html) — 评估 AI 平台解锁及 ASN 风险
- **WebRTC 与 UDP 真实 IP 泄露检测**: [`/webrtc.html`](/webrtc.html) — 探查浏览器 UDP 真实 IP 泄露

---

## 短链接控制台

控制台位于 `/links`，把任意订阅 / 节点地址固化成一个短链，日后只需替换短链指向的目标，客户端里的订阅地址保持不变。

- **创建**：填写目标地址 + 本组共用的 **访问密钥**，生成形如 `https://<域名>/s/<slug>?key=<访问密钥>` 的短链。任何人都可以创建。
- **访问控制**：短链必须带 `?key=<访问密钥>` 才能跳转，否则返回 404（不暴露短链是否存在）。
- **自动清理**：普通短链 **3 个月**无人访问会自动过期；每次访问自动续期。创建接口按客户端 IP 限流（每小时 20 条），超出返回 `429` 与 `Retry-After`。
- **查询**：输入 slug 可查看当前指向的目标地址。

**管理员入口**：`/links?admin=1`。传入管理员密钥后，可以创建自定义 slug（长期固定、默认永久）、替换目标或删除短链。

### 三个密钥的区别

| 密钥                     | 位置            | 作用                      | 谁能看到         |
| ------------------------ | --------------- | ------------------------- | ---------------- |
| 控制密钥 `secret`        | 生成的配置内    | 客户端面板 / API 密码     | 拿到订阅的所有人 |
| 访问密钥 `accessKey`     | 短链 `?key=`    | 打开短链的通行证          | 本组共用         |
| 管理员密钥 `x-admin-key` | Worker 秘密变量 | 自定义 slug / 更新 / 删除 | 仅管理员         |

已存在的固定短链可用 CLI 维护：

```bash
pnpm short --slug <slug> --update        # 替换目标
pnpm short --slug <slug> --delete        # 删除
```

---

## 一分钟上手

### 方法一：使用网页（推荐新用户）

1. 打开部署域名的根路径，例如 `https://edge.example.com/`。
2. 填写一个或多个订阅名称和订阅链接。
3. 选择目标内核：Mihomo、Stash 或 sing-box。
4. 选择分流模式。日常使用推荐 `category`。
5. 点击生成，复制结果 URL。
6. 将结果 URL 作为远程配置或订阅地址添加到对应客户端。

### 方法二：直接拼接 API URL

最小示例：

```text
https://edge.example.com/?type=mihomo&mode=category&Airport=https%3A%2F%2Fsub.example.com%2Fyour-token
```

把以下内容替换为自己的信息：

- `https://edge.example.com`：你的 Edge Engine 部署地址。
- `Airport`：订阅名称。
- `https://sub.example.com/your-token`：机场订阅链接，作为查询参数时应进行 URL 编码。

访问生成后的 URL，响应内容就是目标客户端配置。

---

## URL 格式

```text
{BASE_URL}/?type={TYPE}&mode={MODE}&secret={SECRET}&{SUB_NAME}={ENCODED_SUB_URL}
```

至少需要提供以下来源之一：

- 一个订阅参数：`订阅名称=订阅链接`
- 自建节点参数：`proxies=节点URI`

### 标准参数

| 参数       | 是否必填 | 默认值                          | 说明                                                   |
| ---------- | -------: | ------------------------------- | ------------------------------------------------------ |
| `type`     |       否 | 自动识别，识别失败时为 `mihomo` | `mihomo`、`stash`、`sing-box`                          |
| `mode`     |       否 | `category`；无订阅时 `solo`     | `solo`、`category`、`granular`                         |
| `secret`   |       否 | `edge-default`                  | 写入生成配置的外部控制密钥，不是转换接口的访问密码     |
| `proxies`  |       否 | 空                              | 自建节点 URI；多个节点使用换行分隔并进行 URL 编码      |
| `gh_proxy` |       否 | 空                              | GitHub 规则资源的镜像前缀，值必须是完整 HTTP/HTTPS URL |

> **自建节点地区识别**：按节点名匹配地区分组并参与该组测速。`[SG] Tokyo-Hy2`、`SG-01`、`HongKong-02`、`🇯🇵 东京` 都能命中；美国写法为 `LAX`、`US`、`美国`（`LA` 不是别名）。命不中的节点不进地区分组，仍可在 `🚀 节点选择` 中直接选用。

除上述保留参数外，其他合法的 HTTP/HTTPS 查询参数都会被视为订阅：

```text
订阅名称=订阅链接
```

订阅名称建议只使用：

```text
A-Z  a-z  0-9  _  中文
```

不要把以下保留名称用作订阅名称：

```text
type  mode  secret  proxies  gh_proxy
```

多个订阅名称不能重复。

---

## 目标内核

| `type`     | 输出 | 常见客户端                    |
| ---------- | ---- | ----------------------------- |
| `mihomo`   | YAML | Mihomo、Clash Meta 兼容客户端 |
| `stash`    | YAML | Stash（iOS）                  |
| `sing-box` | JSON | sing-box 兼容客户端           |

如果省略 `type`，服务会根据请求的 `User-Agent` 判断：

- 包含 `clash` 或 `mihomo` → `mihomo`
- 包含 `stash` → `stash`
- 包含 `sing-box` 或 `singbox` → `sing-box`
- 无法识别 → `mihomo`

显式传入 `type` 的优先级最高。

---

## 分流模式

| `mode`     | 行为                                                                                                | 适用场景                      |
| ---------- | --------------------------------------------------------------------------------------------------- | ----------------------------- |
| `solo`     | 不生成场景分组：国内/私有/BT/NTP 直连，广告拒绝，锁区站点走对应地区节点组，其余全部走 `🚀 节点选择` | 自建 2-3 个节点，想要极简配置 |
| `category` | 27 个分类聚合策略组；未命中的流量进 `🐟 漏网之鱼`（mihomo）/ `🚀 节点选择`（sing-box）              | 默认推荐                      |
| `granular` | 在分类基础上展开为逐服务策略组（OpenAI、Netflix、GitHub…）                                          | 需要给单个服务钉死出口        |

默认值：请求带至少一个订阅时为 `category`，只有自建节点时为 `solo`；显式传入的 `mode` 总是优先。

```text
?type=mihomo&mode=category
```

## dae / honk

Linux 上的 eBPF 转发端，配置是自定义 DSL（不是 YAML）。两者输出结构相同，差别在节点来源：

```text
?type=dae&mode=solo       # 节点内联进配置（dae 不认 Clash 订阅，只认分享链接）
?type=honk&mode=category  # honk 能读 Clash YAML，所以反向订阅 type=mihomo 的输出
```

支持 `type` 里新增的两个值，`mode` 只支持 `solo` / `category`（`granular` 会返回 400——dae 没有远端规则集，上百个分组只会变成内存负担）。

映射关系：

| 我们的规则            | dae                       |
| --------------------- | ------------------------- |
| `RULE-SET,netflix`    | `domain(geosite:netflix)` |
| `RULE-SET,cn-ip`      | `dip(geoip:cn)`           |
| `RULE-SET,private-ip` | `dip(geoip:private)`      |
| 广告 / 其它 reject    | `-> block`                |
| `MATCH,...`           | `fallback: <组>`          |

局限（会体现在文件头的 `# dropped rules` / `# skipped protocols` 注释里）：

- 没有远端规则集：`emby`、`adblockfilters` 这类自定义集合无法表达，直接丢弃
- 没有 fake-ip，DNS 段按 dae 的 `upstream` + `request/response` 重写
- 协议只保留 dae 家族能内联的 11 种（honk 9 种），snell / wireguard / tailscale / mieru / masque / trusttunnel / easytier 会被跳过
- 分组用 `policy: select(0)`，可在运行时切换，但 dae 自身没有客户端 UI（需要 daed 之类面板）

配置生成后可以用官方镜像校验（dae 是 Linux 二进制；`dae validate` 会建 eBPF 控制面，所以需要特权容器 + 容器内挂 bpffs，这些都已封装）：

```bash
docker pull daeuniverse/dae:latest
pnpm dae:validate
```

honk 是 Linux Rust 二进制（暂无 macOS 版、无官方镜像），跑 `--mock-ebpf` 即可只校验配置：

```bash
# https://github.com/daeuniverse/honk/releases
docker run --rm -v "$PWD/honk-core:/h:ro" -v "$PWD:/cfg" --entrypoint sh daeuniverse/dae:latest \
  -c 'timeout 15 /h --mock-ebpf -c /cfg/honk.dae --data-dir /tmp/hdata'
```

honk 的订阅必须写 `route: direct`：它默认按 `final` 组下载订阅，而该组的节点又来自这个订阅，会报 `its download route 'final' has no usable node yet`。

## 常用示例

### 单订阅 + Mihomo + 分类模式

```text
https://edge.example.com/?type=mihomo&mode=category&MyAirport=https%3A%2F%2Fsub.example.com%2Ftoken
```

单订阅时，Edge Engine 会省略冗余的机场选择组，节点会直接进入核心选择器和自动选择组。

### 多订阅合并

```text
https://edge.example.com/?type=mihomo&mode=category&AirportA=https%3A%2F%2Fa.example.com%2Fsub&AirportB=https%3A%2F%2Fb.example.com%2Fsub
```

多订阅时，每个订阅会拥有独立的机场选择组和自动选择组。

### Stash 极简模式

```text
https://edge.example.com/?type=stash&mode=solo&iPhone=https%3A%2F%2Fsub.example.com%2Ftoken
```

### sing-box 逐服务模式

```text
https://edge.example.com/?type=sing-box&mode=granular&Main=https%3A%2F%2Fsub.example.com%2Ftoken
```

### 注入自建节点

```text
https://edge.example.com/?type=mihomo&mode=solo&proxies=vless%3A%2F%2FUUID%40node.example.com%3A443%3Fsecurity%3Dtls%23MyNode
```

支持的节点协议包括：

```text
vless  vmess  ss  trojan  hysteria2  tuic  anytls
wireguard  tailscale  socks  http  snell  easytier
juicity  naive  masque  mieru  trusttunnel  shadowtls
```

不同内核支持的协议范围不同，未支持的协议节点会被自动过滤：

| 协议                                                                           | Mihomo | Stash |   sing-box   |
| ------------------------------------------------------------------------------ | :----: | :---: | :----------: |
| vmess / vless / ss / trojan / hysteria2 / tuic / anytls / socks / http / snell |   ✓    |   ✓   | ✓ (outbound) |
| wireguard / tailscale                                                          |   ✓    |   ✓   | ✓ (endpoint) |
| masque / mieru / trusttunnel                                                   |   ✓    |   ✓   |      ✗       |
| easytier                                                                       |   ✓    |   ✗   |      ✗       |
| juicity                                                                        |   ✗    |   ✓   |      ✗       |
| naive / shadowtls                                                              |   ✗    |   ✗   |      ✓       |

`easytier` 没有服务器地址，用自造 URI 表达网状网络：

```text
easytier://easytier?network-name=<网络名>&network-secret=<密钥>&peers=tcp://1.2.3.4:11010&ipv4=10.144.0.1/24#EasyTier
```

机场订阅和 `proxies` 可以同时使用。

### 多个自建节点

原始内容：

```text
vless://...
hysteria2://...
```

将完整内容作为 `proxies` 的值进行 URL 编码。换行通常会编码为 `%0A`。

---

## Sub-Store 集成

不想自己拼 URL，或者已经在用 Sub-Store 管订阅时，用同一套规则在 Sub-Store 里出完整配置。

脚本地址（GitHub raw，不带 Worker 请求）：

```text
https://raw.githubusercontent.com/asckaya/edge/main/substore/edge.js
```

1. Sub-Store 前端 → **文件** → 新建：
   - 名称 `edge`，类型 **普通文件**，内容随便写一行占位（会被脚本覆盖）
   - 处理操作 → **脚本操作** → 脚本填上面的 raw 链接
   - 脚本参数：

     ```text
     collection=机场&kernel=mihomo&mode=category&secret=your-secret
     ```

2. 保存后打开 `/api/file/edge`，拿到的是完整配置；把它填进客户端。

参数：`collection=`（组合订阅名）或 `subscription=`（单条订阅名）、`kernel=mihomo|stash|sing-box`、`mode=solo|category|granular`、`secret=`、`gh_proxy=`。输出链接可临时覆盖，例如 `/api/file/edge?kernel=sing-box&mode=solo`。

节点全部来自 Sub-Store 的合并结果，因此按「自建节点」处理：地区分组、三种分流形状、规则剪枝全部保留，只省略按机场划分的选择器分组。

规则、策略组和三内核字段表由 `core/` 同一份源码打包，改了规则后重新跑 `pnpm build:substore` 并提交 `substore/edge.js`。脚本放在仓库根目录而不是 `public/`：本站设置了 `run_worker_first`，放在 `public/` 的每个资源请求都会进 Worker 计费。

## URL 编码

订阅链接和节点 URI 经常包含 `?`、`&`、`#`、`=` 等字符，必须作为一个完整参数值进行 URL 编码，否则会被错误拆成多个查询参数。

JavaScript：

```js
const baseUrl = "https://edge.example.com/";
const url = new URL(baseUrl);

url.searchParams.set("type", "mihomo");
url.searchParams.set("mode", "category");
url.searchParams.set("Airport", "https://sub.example.com/path?token=abc&flag=1");

console.log(url.toString());
```

Python：

```python
from urllib.parse import urlencode

base_url = "https://edge.example.com/"
params = {
    "type": "mihomo",
    "mode": "category",
    "Airport": "https://sub.example.com/path?token=abc&flag=1",
}

print(base_url + "?" + urlencode(params))
```

不要对整个最终 URL 重复编码，只编码各参数值；使用 `URLSearchParams` 或 `urlencode` 最稳妥。

---

## 给 AI / Agent 的调用契约

当用户要求生成 Edge Engine 订阅转换地址时，按以下规则执行：

1. 必须获得部署根地址 `base_url`。
2. 至少获得一个订阅 URL 或一个自建节点 URI。
3. 未指定内核时使用 `mihomo`。
4. 未指定模式时用 `category`；只有自建节点时不传 `mode`（默认 `solo`）；需要逐服务策略组时用 `granular`。
5. `type` 与 `mode` 是两个独立参数，不存在组合写法。
6. 使用 `URLSearchParams` 等标准工具编码参数，不手工拼接未编码的订阅 URL。
7. 不修改订阅 URL、Token、UUID、密码或节点 URI。
8. 不把保留参数名用作订阅名称。
9. 输出前检查最终 URL 中至少存在一个订阅参数或 `proxies`。
10. 订阅 URL 与节点凭据属于敏感信息；除非用户明确要求，不要在公开消息、日志或代码仓库中展示完整值。

机器可读摘要：

```yaml
service: Edge Engine
guide_path: /GUIDE.md
ui_path: /
conversion_endpoint: /
method: GET
required_source:
  any_of:
    - named_subscription_query_parameter
    - proxies
types: [mihomo, stash, sing-box]
modes: [solo, category, granular]
recommended_mode: category
defaults:
  type: mihomo
  mode: category
  secret: edge-default
reserved_query_keys: [type, mode, secret, proxies, gh_proxy]
subscription_value_protocols: [http, https]
outputs:
  mihomo: yaml
  stash: yaml
  sing-box: json
```

推荐的 AI 输入模板：

```text
部署地址：<BASE_URL>
目标内核：mihomo | stash | sing-box
分流模式：solo | category | granular
订阅：<NAME>=<URL>
自建节点：<可选，多行 URI>
GitHub 镜像：<可选>
```

---

## 常见问题

### 打开根路径为什么是网页？

不带查询参数访问 `/` 时显示 Web 控制台。带转换参数访问根路径时返回生成后的客户端配置。

### 为什么提示 Missing parameters？

请求中没有有效订阅，也没有 `proxies`。至少添加一个以 HTTP/HTTPS 开头的订阅 URL，或提供自建节点。

### 为什么订阅链接被截断？

通常是订阅 URL 没有正确编码，其中的 `&` 被当成了下一个查询参数。使用网页生成器、`URLSearchParams` 或 `urlencode`。

### 为什么客户端收到错误格式？

显式指定正确的 `type`，不要完全依赖客户端的 `User-Agent` 自动识别。

### `secret` 能保护转换链接吗？

不能。`secret` 会写入生成配置，用于 Mihomo / sing-box 等外部控制接口。它不是 Edge Engine API 的访问鉴权。

### 可以只使用自建节点吗？

可以。只传 `proxies` 即可，也可以和机场订阅一起合并。

---

## 安全提醒

- 生成 URL 中可能包含订阅 Token、节点 UUID 或密码。
- URL 可能出现在浏览器历史、代理日志、服务器日志和客户端同步记录中。
- 推荐自行部署 Edge Engine，并始终使用 HTTPS。
- 不要公开分享完整生成 URL；排查问题时先隐藏敏感参数。
- 公共设备使用后应清理浏览记录和剪贴板。

---

## 快速检查清单

- [ ] 部署地址正确并使用 HTTPS
- [ ] 至少有一个订阅或自建节点
- [ ] `type` 与客户端匹配
- [ ] `mode` 符合预期，日常优先 `category`
- [ ] 订阅名称不重复且未使用保留名称
- [ ] 所有参数值均已正确 URL 编码
- [ ] 没有把包含敏感信息的完整 URL 公开分享
