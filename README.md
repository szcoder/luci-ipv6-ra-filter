# luci-ipv6-ra-filter

适用于 OpenWrt 25.12 的 LuCI 组件，用于按客户端 MAC 地址控制 IPv6 RA/SLAAC 地址获取。

## 功能

- LuCI 页面：`Network > IPv6 RA Filter`
- 策略下拉框：
  - 黑名单模式：未列出的 MAC 放行全部 IPv6；列出的 MAC 按各自 `block_*` 选项过滤
  - 白名单模式：未列出的 MAC 全部阻断；列出的 MAC 放行未被 `block_*` 选项阻断的 IPv6 流量
- 黑名单每条 MAC 可单独选择：
  - `block_ipv6`：阻断全部 IPv6
  - `block_icmpv6`：阻断 ICMPv6 ND（类型 133-143）
  - `block_dhcpv6`：阻断 DHCPv6 请求（UDP 547）
- 白名单每条 MAC 不需要 `allow_ipv6` 或 `block_ipv6`，只可单独选择：
  - `block_icmpv6`：阻断 ICMPv6 ND（类型 133-143）
  - `block_dhcpv6`：阻断 DHCPv6 请求（UDP 547）
- 黑名单与白名单分别持久化到 UCI，切换模式不会互相覆盖
- 可按接口过滤，默认 `br-lan`
- 白名单模式总是阻断发往 `ff02::1` 的周期性组播 RA；黑名单模式仅在存在任意 `block_icmpv6=1` 时阻断组播 RA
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

config blacklist
	option mac '00:11:22:33:44:55'
	option comment 'denied client'
	option block_ipv6 '1'
	option block_icmpv6 '0'
	option block_dhcpv6 '0'
	option disabled '0'

config whitelist
	option mac '00:11:22:33:44:66'
	option comment 'allowed client'
	option block_icmpv6 '0'
	option block_dhcpv6 '0'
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

本组件按源 MAC 在 `raw_prerouting` 过滤当前模式名单中的客户端。黑名单模式只生成丢弃规则：列出的 MAC 按 `block_ipv6`、`block_icmpv6`、`block_dhcpv6` 丢弃对应流量，未列出的 MAC 由链策略放行。白名单模式先丢弃列出 MAC 中被 `block_icmpv6` 或 `block_dhcpv6` 选中的类别，再放行所有列出的 MAC，最后统一丢弃其余 IPv6，因此未列出的 MAC 全部被阻断。

白名单模式总是在 `raw_output` 丢弃发往 `ff02::1` 的周期性组播 RA。黑名单模式仅在存在任意 `block_icmpv6=1` 时阻断组播 RA；若只有 `block_ipv6` 或 `block_dhcpv6`，不阻断组播 RA。

策略按设备 MAC 生效，无法防止客户端伪造 MAC。

如需严格隔离到端口或身份层面，建议结合按端口 VLAN、802.1X/MAC 认证等方式。
