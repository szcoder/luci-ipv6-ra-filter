#!/bin/sh

# 为 OpenWrt x86_64（musl）打包一个 radvd APK。
# OpenWrt 25.12 官方 packages 源没有 radvd（只有 uradvd），
# 因此从 Alpine 3.22 的 musl x86_64 radvd 包中提取二进制并重新封装。

set -eu

PKG_NAME="radvd"
PKG_VERSION="2.20"
PKG_RELEASE="1"
APK_VERSION="${PKG_VERSION}-r${PKG_RELEASE}"
ARCH="x86_64"
OUTPUT_NAME="${PKG_NAME}-${APK_VERSION}_${ARCH}.apk"

ALPINE_URL="https://dl-cdn.alpinelinux.org/alpine/v3.22/main/x86_64/radvd-2.20-r0.apk"
ALPINE_SHA256="a78bb1991cbdd93cade1230a45224127fcd5cae93cd3a3ecc9c19c69e23add38"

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

echo "Downloading Alpine radvd package..."
if ! curl -fsSL --max-time 120 -o "$ALPINE_APK" "$ALPINE_URL"; then
	echo "错误：下载 Alpine radvd 包失败。" >&2
	exit 1
fi

actual_sha256="$(sha256_of "$ALPINE_APK")"
if [ "$actual_sha256" != "$ALPINE_SHA256" ]; then
	echo "错误：Alpine radvd 包校验值不匹配。" >&2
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
	--info "description:IPv6 Router Advertisement Daemon (musl x86_64)" \
	--info "arch:$ARCH" \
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
