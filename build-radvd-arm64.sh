#!/bin/sh

# 为 OpenWrt arm64（musl）打包一个 radvd APK。
# OpenWrt 25.12 官方 packages 源没有 radvd（只有 uradvd），
# 因此从 Alpine 3.22 的 musl aarch64 radvd 包中提取二进制并重新封装。
#
# 用法：
#   ./build-radvd-arm64.sh [OpenWrt架构]
# 例：
#   ./build-radvd-arm64.sh aarch64_cortex-a53
#   ./build-radvd-arm64.sh aarch64_generic
# 不传架构时默认使用 aarch64_generic。
# 请先在路由器上执行 `apk --print-arch` 确认实际架构。

set -eu

PKG_NAME="radvd"
PKG_VERSION="2.20"
PKG_RELEASE="1"
APK_VERSION="${PKG_VERSION}-r${PKG_RELEASE}"
TARGET_ARCH="${1:-${ARCH:-aarch64_generic}}"
OUTPUT_NAME="${PKG_NAME}-${APK_VERSION}_${TARGET_ARCH}.apk"

ALPINE_URL="https://dl-cdn.alpinelinux.org/alpine/v3.22/main/aarch64/radvd-2.20-r0.apk"
ALPINE_SHA256="9cb73db7db8fb12278f193bceea782842b7ae4b8354bc5a736efe4930ae7c269"

case "$TARGET_ARCH" in
	''|*[!A-Za-z0-9_-]*)
		echo "错误：目标架构名不合法：$TARGET_ARCH" >&2
		exit 1
		;;
esac

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

APK_BIN="${APK:-}"
if [ -z "$APK_BIN" ]; then
	if [ -x /usr/local/bin/apk3 ]; then
		APK_BIN="/usr/local/bin/apk3"
	elif [ -x /usr/local/bin/apk ]; then
		APK_BIN="/usr/local/bin/apk"
	else
		APK_BIN="apk"
	fi
fi

if ! command -v "$APK_BIN" >/dev/null 2>&1; then
	echo "错误：未找到完整版 apk-tools 3.x（可通过 APK=/path/to/apk 指定）。" >&2
	exit 1
fi

case "$("$APK_BIN" --version 2>&1 | head -n 1)" in
	"apk-tools 3."*) ;;
	*)
		echo "错误：$APK_BIN 不是 apk-tools 3.x，无法生成 APK v3 包。" >&2
		exit 1
		;;
esac

sha256_of() {
	if command -v sha256sum >/dev/null 2>&1; then
		sha256sum "$1" | awk '{print $1}'
	elif command -v shasum >/dev/null 2>&1; then
		shasum -a 256 "$1" | awk '{print $1}'
	else
		echo "错误：需要 sha256sum 或 shasum。" >&2
		exit 1
	fi
}

FAKEROOT=""
if [ "$(id -u)" -ne 0 ]; then
	if command -v fakeroot >/dev/null 2>&1; then
		FAKEROOT="1"
	fi
fi

run_apk() {
	if [ -n "$FAKEROOT" ]; then
		fakeroot -- "$APK_BIN" "$@"
	else
		"$APK_BIN" "$@"
	fi
}

TEMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TEMP_DIR"' EXIT

ALPINE_APK="$TEMP_DIR/radvd-alpine.apk"
EXTRACT_DIR="$TEMP_DIR/extract"
ROOTFS="$TEMP_DIR/files"
mkdir -p "$EXTRACT_DIR" "$ROOTFS"

echo "Target OpenWrt arch: $TARGET_ARCH"
echo "Downloading Alpine aarch64 radvd package..."
if ! curl -fsSL --max-time 120 -o "$ALPINE_APK" "$ALPINE_URL"; then
	echo "错误：下载 Alpine arm64 radvd 包失败。" >&2
	exit 1
fi

actual_sha256="$(sha256_of "$ALPINE_APK")"
if [ "$actual_sha256" != "$ALPINE_SHA256" ]; then
	echo "错误：Alpine arm64 radvd 包校验值不匹配。" >&2
	echo "expected: $ALPINE_SHA256" >&2
	echo "actual:   $actual_sha256" >&2
	exit 1
fi

tar -xzf "$ALPINE_APK" -C "$EXTRACT_DIR" usr/sbin/radvd usr/sbin/radvdump

mkdir -p "$ROOTFS/usr/sbin"
cp "$EXTRACT_DIR/usr/sbin/radvd" "$ROOTFS/usr/sbin/radvd"
cp "$EXTRACT_DIR/usr/sbin/radvdump" "$ROOTFS/usr/sbin/radvdump"
chmod 755 "$ROOTFS/usr/sbin/radvd" "$ROOTFS/usr/sbin/radvdump"

META_DIR="$ROOTFS/lib/apk/packages"
mkdir -p "$META_DIR"
(cd "$ROOTFS" && find . \( -type f -o -type l \) | sed 's|^\./|/|' | LC_ALL=C sort) \
	> "$META_DIR/$PKG_NAME.list"
chmod 644 "$META_DIR/$PKG_NAME.list"

if ! run_apk mkpkg \
	--info "name:$PKG_NAME" \
	--info "version:$APK_VERSION" \
	--info "description:IPv6 Router Advertisement Daemon (musl aarch64)" \
	--info "arch:$TARGET_ARCH" \
	--info "license:BSD-4-Clause" \
	--info "origin:$PKG_NAME" \
	--info "url:https://github.com/radvd-project/radvd" \
	--info "maintainer:Alpine Linux / repackaged" \
	--info "depends:libc" \
	--files "$ROOTFS" \
	--output "$SCRIPT_DIR/$OUTPUT_NAME"
then
	echo "错误：apk mkpkg 执行失败。" >&2
	exit 1
fi

echo "Package built: $OUTPUT_NAME"
ls -lh "$SCRIPT_DIR/$OUTPUT_NAME"
