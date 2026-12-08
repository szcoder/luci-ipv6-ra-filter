include $(TOPDIR)/rules.mk

LUCI_NAME:=luci-app-ipv6-ra-filter
PKG_NAME:=$(LUCI_NAME)
PKG_VERSION:=1.0.0
PKG_RELEASE:=1

LUCI_TITLE:=LuCI support for IPv6 RA filtering
LUCI_DEPENDS:=+firewall4 +luci-base
LUCI_LICENSE:=Apache-2.0
LUCI_PKGARCH:=all

include $(TOPDIR)/feeds/luci/luci.mk

# call BuildPackage - OpenWrt buildroot signature
