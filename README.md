# luci-ipv6-ra-filter

适用于 OpenWrt 25.12 的 LuCI 组件，用于按客户端 MAC 地址控制 IPv6 RA/SLAAC 地址获取。

## 功能

- LuCI 页面：`Network > IPv6 RA Filter`
- 策略下拉框：
  - 黑名单模式：只读取 `blacklist` 列表，名单内 MAC 被禁止获得任何 RA/SLAAC 地址
  - 白名单模式：只读取 `whitelist` 列表，仅名单内 MAC 被允许获得 RA/SLAAC 地址；白名单为空时拒绝所有匹配客户端
- 黑名单与白名单分别持久化到 UCI，切换模式不会互相覆盖
- 被拒绝的 MAC 无法获得任何 GUA 或 ULA 的 RA/SLAAC 地址
- 可按接口过滤，默认 `br-lan`
- 可分别启用/禁用用于阻断地址获取的手段：
  - ICMPv6 Neighbor Discovery 过滤（类型 133-143）
  - DHCPv6 请求过滤（UDP 547）
- 过滤生效时，阻断发往 `ff02::1` 的周期性组播 RA，仅保留 RS 触发的单播 RA
- 规则由 init 脚本生成到：
  - `/usr/share/nftables.d/chain-pre/raw_prerouting/50-ipv6-ra-filter.nft`
  - `/usr/share/nftables.d/chain-pre/raw_output/50-ipv6-ra-filter-out.nft`
- firewall4 自动加载这些片段，分别放置于 `raw_prerouting` 与 `raw_output` 链首部；前者先于 timecontrol 的 `chain-post/raw_prerouting/90-timecontrol.nft`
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
/etc/init.d/ipv6-ra-filter show
```

## 实现说明

RA 是发送到 `ff02::1` / `33:33:00:00:00:01` 的组播报文，IPv6 接收端使用链路本地地址，RA 以太网目的 MAC 不是客户端的 unicast MAC。因此防火墙无法按“接收设备的 MAC 地址”直接丢弃发往某个客户端的 RA。

本组件采用可实施的按源 MAC 过滤方式：在 LAN 入口丢弃被拒绝客户端发出的 ICMPv6 ND 报文（含 Router Solicitation、Neighbor Solicitation/Advertisement 等）和 DHCPv6 请求。过滤生效时，同时在 `raw_output` 丢弃发往 `ff02::1` 的 RA，使客户端不能依赖周期性组播 RA 获取地址，只能依靠 RS 触发的单播 RA。被拒绝客户端的 RS 已被丢弃，因此无法获得 RA/SLAAC 地址。init 脚本根据 `mode` 只读取 `blacklist` 或 `whitelist` 列表；页面保存并应用后会重新载入页面，显示当前模式对应的列表。

当前模式的名单成员决定该 MAC 是否进入拒绝集合。防火墙无法从发往客户端的组播 RA 中按单个接收 MAC 剥离某个前缀选项，RS 中也不携带 GUA/ULA 前缀类别，因此组件只能阻止该 MAC 获得全部 RA/SLAAC 地址，不能单独区分 GUA 或 ULA。

若客户端自行静态配置 IPv6 地址，静态地址仍会存在；严格隔离建议结合按端口 VLAN、客户端系统关闭 IPv6 RA 接受，或 802.1X/MAC 认证等方式。
