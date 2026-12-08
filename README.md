# luci-ipv6-ra-filter

适用于 OpenWrt 25.12 的 LuCI 组件，用于按客户端 MAC 地址控制 IPv6 RA/SLAAC 地址获取。

## 功能

- LuCI 页面：`Network > IPv6 RA Filter`
- 策略下拉框：
  - 黑名单模式：只读取 `blacklist` 列表，列出的 MAC 地址被禁止完成 IPv6 地址配置
  - 白名单模式：只读取 `whitelist` 列表，仅列出的 MAC 地址允许完成 IPv6 地址配置；白名单为空时拒绝所有匹配客户端
- 黑名单与白名单分别持久化到 UCI，切换模式不会互相覆盖
- 可按接口过滤，默认 `br-lan`
- 可分别启用/禁用：
  - ICMPv6 Neighbor Discovery 过滤（类型 133-143）
  - DHCPv6 请求过滤（UDP 547）
  - GUA 流量过滤（`2000::/3`）
  - ULA 流量过滤（`fc00::/7`）
- 规则由 init 脚本生成到：
  `/usr/share/nftables.d/chain-pre/mangle_prerouting/50-ipv6-ra-filter.nft`
- firewall4 自动加载该片段，放置于 `mangle_prerouting` 链首部
- 不强制依赖 `odhcpd`；设备需已有 RA 服务，本组件负责按 MAC 过滤客户端的 IPv6 地址配置请求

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
- OpenWrt 25.12 路由器自带的 minimal `apk` 不含 `mkpkg`，不能直接在路由器上执行
- 可通过 `APK=/path/to/full-apk ./build.sh` 指定完整版 `apk`

脚本会自动映射：

- `root/` 到目标根目录 `/`
- `htdocs/luci-static/` 到 `/www/luci-static/`
- 生成 `/lib/apk/packages/` 下的文件清单、conffiles 和校验信息
- 生成安装、升级、卸载维护脚本

也可以将工程放入 OpenWrt LuCI feed 后使用 buildroot 构建：

```sh
make -j$(nproc) package/luci-app-ipv6-ra-filter/compile
```

## 配置

UCI 配置文件：`/etc/config/ipv6_ra_filter`

```uci
config ipv6_ra_filter 'global'
	option enabled '1'
	option mode 'blacklist'
	option lan_interface 'br-lan'
	option block_icmpv6_nd '1'
	option block_dhcpv6 '1'
	option block_gua '1'
	option block_ula '1'

config blacklist
	option mac '00:11:22:33:44:55'
	option comment 'denied client'
	option disabled '0'

config whitelist
	option mac '00:11:22:33:44:66'
	option comment 'allowed client'
	option disabled '0'
```

常用命令：

```sh
/etc/init.d/ipv6-ra-filter restart
/etc/init.d/ipv6-ra-filter check
/etc/init.d/ipv6-ra-filter status
```

## 实现说明

RA 是发送到 `ff02::1` / `33:33:00:00:00:01` 的组播报文，IPv6 接收端使用链路本地地址，RA 以太网目的 MAC 不是客户端的 unicast MAC。因此防火墙无法按“接收设备的 MAC 地址”直接丢弃发往某个客户端的 RA。

本组件采用可实施的按源 MAC 过滤方式：在 LAN 入口丢弃被拒绝客户端发出的 ICMPv6 ND 报文（含 Router Solicitation、Neighbor Solicitation/Advertisement 等）和 DHCPv6 请求，从而阻止其完成 SLAAC 或 DHCPv6 地址配置。init 脚本根据 `mode` 只读取 `blacklist` 或 `whitelist` 列表；页面保存并应用后会重新载入页面，显示当前模式对应的列表。

GUA/ULA 开关会额外生成 `ip6 saddr/daddr 2000::/3` 与 `ip6 saddr/daddr fc00::/7` 规则，用于限制被拒绝客户端使用对应地址段的 IPv6 流量。需要注意，防火墙无法从发往客户端的组播 RA 中按单个接收 MAC 剥离某个前缀选项，因此 GUA/ULA 开关不能单独决定“只禁止某一种前缀的 SLAAC 分配”；地址获取控制仍由 ICMPv6 ND 与 DHCPv6 开关承担。

若客户端完全忽略周期性 RA 并自行静态配置 IPv6 地址，静态地址仍会存在；此时 GUA/ULA 规则可限制其流量使用，但严格隔离仍建议结合按端口 VLAN、客户端系统关闭 IPv6 RA 接受，或 802.1X/MAC 认证等方式。
