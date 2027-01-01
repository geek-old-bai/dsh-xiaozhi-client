#!/bin/bash
# SPDX-FileCopyrightText: 2026 geek-old-bai
# SPDX-License-Identifier: MIT
# https://github.com/geek-old-bai/dsh-xiaozhi-client
set -eu
cd "$(dirname "$0")"
for app in "/Applications/DeepSeek Harness.app" "$HOME/Applications/DeepSeek Harness.app"; do
  node="$app/Contents/Resources/runtime/primary-runtime/dependencies/node/bin/node"
  if [ -x "$node" ]; then
    exec "$node" ./repair-desktop-store.ts --apply
  fi
done
echo "请先将 DeepSeek Harness.app 安装到应用程序目录。" >&2
exit 1
