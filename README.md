# luci-ipv6-ra-filter

适用于 OpenWrt 25.12 的 LuCI 组件，通过两个 `radvd` 实例分别控制 GUA 和 ULA Router Advertisement 的接收客户端。

## 功能

- LuCI 页面：`Network > IPv6 RA Filter`
- 自动发现当前网络中的 IPv6 link-local 地址（`fe80::/10`）
- 发现结果同时显示：
  - link-local IPv6 地址
  - 客户端 MAC
  - 设备名（来自 DHCP 租约或静态 DHCP host）
- 页面提供两个多选列表：
  - `Clients receiving GUA RA`：加入 GUA radvd 实例的 `clients`
  - `Clients receiving ULA RA`：加入 ULA radvd 实例的 `clients`
- GUA 实例只发布接口上的 GUA 前缀
- ULA 实例只发布接口上的 ULA 前缀
- `radvd` 只向 `clients` 中的地址发送单播 RA，不向 `ff02::1` 发送组播 RA
- 默认路由寿命、地址有效/首选寿命使用 radvd 默认值
- 组件不修改 dnsmasq 配置，前提是 dnsmasq 的 RA 与 DHCPv6 已禁用
- LAN 接口 `ifup` / `ifupdate` 时通过 hotplug 立即检查前缀变化
- 独立的 watch 服务每 30 秒检查一次前缀，作为周期兜底
- 只有 GUA/ULA 前缀变化时才重新生成配置并重启 radvd，前缀不变不会重启

## 构建 APK

`build.sh` 不需要参数，直接调用完整版 `apk-tools 3.x` 的 `apk mkpkg` 生成 APK v3 包：

```sh
./build.sh
```

产物：

```text
luci-app-ipv6-ra-filter-1.0.0-r1_all.apk
```

要求：

- 在 Linux / WSL 主机上运行
- 主机需安装完整版 `apk-tools >= 3`，且包含 `mkpkg` applet
- 可通过 `APK=/path/to/full-apk ./build.sh` 指定完整版 `apk`

## 前置依赖

- `radvd`

OpenWrt 25.12 官方 packages 源只提供 `uradvd`，不提供 `radvd`。x86_64 可先运行：

```sh
./build-radvd-x86_64.sh
```

生成：

```text
radvd-2.20-r1_x86_64.apk
```

然后在路由器上按顺序安装：

```sh
apk add --allow-untrusted ./radvd-2.20-r1_x86_64.apk
apk add --allow-untrusted ./luci-app-ipv6-ra-filter-1.0.0-r1_all.apk
```

该脚本从 Alpine 3.22 的 musl x86_64 radvd 包提取二进制并重新封装。

arm64 先确认路由器架构：

```sh
apk --print-arch
```

然后按实际架构构建，例如 `aarch64_cortex-a53`：

```sh
./build-radvd-arm64.sh aarch64_cortex-a53
```

不传架构时默认使用 `aarch64_generic`，生成文件名中的架构与传入参数一致，例如：

```text
radvd-2.20-r1_aarch64_cortex-a53.apk
```

再安装：

```sh
apk add --allow-untrusted ./radvd-2.20-r1_aarch64_cortex-a53.apk
```

arm64 脚本同样从 Alpine 3.22 的 musl aarch64 radvd 包提取二进制并重新封装；其他架构需要自行使用 OpenWrt SDK 构建 radvd。

组件不依赖 firewall4，也不生成 nftables fragment。

## 配置

UCI 配置文件：`/etc/config/ipv6_ra_filter`

```uci
config ipv6_ra_filter 'global'
	option enabled '1'
	option lan_interface 'br-lan'
	list gua_client 'fe80::1'
	list ula_client 'fe80::1'
```

字段说明：

- `enabled`：是否启用过滤
- `lan_interface`：RA 所在的 Linux 接口，默认 `br-lan`
- `gua_client`：加入 GUA radvd 实例的客户端 link-local 地址
- `ula_client`：加入 ULA radvd 实例的客户端 link-local 地址

常用命令：

```sh
/etc/init.d/ipv6-ra-filter restart
/etc/init.d/ipv6-ra-filter check
/etc/init.d/ipv6-ra-filter show
/etc/init.d/ipv6-ra-filter refresh
```

`refresh` 会重新读取当前 GUA/ULA 前缀和缓存比较，只有前缀变化时才触发重新生成配置并重启 radvd。

## 实现说明

组件生成两个 radvd 配置：

- `/etc/radvd-gua.conf`
- `/etc/radvd-ula.conf`

GUA 实例从 LAN 接口的全局单播地址中读取 GUA 前缀；ULA 实例读取 `fc00::/7` 范围内的 ULA 前缀。

每个实例使用 `clients` 列表：

```text
interface br-lan {
	AdvSendAdvert on;
	AdvRASolicitedUnicast on;

	clients {
		fe80::...;
	};

	prefix <GUA 或 ULA 前缀> {
		AdvOnLink on;
		AdvAutonomous on;
	};
};
```

未显式设置 `AdvDefaultLifetime`、`AdvValidLifetime`、`AdvPreferredLifetime`，使用 radvd 默认值：

- `AdvDefaultLifetime`：`3 * MaxRtrAdvInterval`，默认 1800 秒
- `AdvValidLifetime`：86400 秒
- `AdvPreferredLifetime`：14400 秒

`clients` 列表会让 radvd：

- 不再向组播地址发送 RA
- 只向列出的 IPv6 地址发送 RA
- 拒绝列表外客户端的 Router Solicitation

前缀变化监听：

- `/etc/hotplug.d/iface/90-ipv6-ra-filter` 监听逻辑接口 `lan`（或配置的 LAN 设备）的 `ifup` / `ifupdate`，立即调用 `refresh`
- `/etc/init.d/ipv6-ra-filter-watch` 作为独立 procd 服务，每 30 秒调用 `refresh`
- `refresh` 读取 `/var/run/ipv6-ra-filter.prefixes` 缓存，前缀未变化时直接退出
- 使用 `/var/run/ipv6-ra-filter.lock` 防止 hotplug 和周期检查并发重载

客户端发现来源：

- `ip -6 neigh show dev br-lan`：获取 `fe80::` 地址与 MAC
- `/tmp/dhcp.leases`：获取 DHCP 租约中的设备名
- `/etc/config/dhcp` 的 `host` 段：获取静态 DHCP 名称

如果某个客户端当前不在邻居表中，但在 UCI 白名单中已保存，也会显示在列表中。策略按客户端 link-local IPv6 地址生效；若该地址变化，需要重新选择。
