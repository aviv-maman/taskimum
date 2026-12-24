#!/usr/bin/env bash
set -euo pipefail
if [[ ${1:-} == renovate ]]; then
  exec docker run --rm --network none \
    --mount "type=bind,source=$PWD/.github/renovate.jsonc,target=/config.jsonc,readonly" \
    --entrypoint renovate-config-validator \
    ghcr.io/renovatebot/renovate:45.50.3@sha256:9aeb165cca4ab159bf66dcb195513139affc761a6c64966c2657ba16e3a48880 \
    --strict --no-global /config.jsonc
fi
[[ ${1:-} == workflows ]]
tools=$(mktemp -d)
trap 'rm -rf -- "$tools"' EXIT

install_checker() {
  local name=$1 url=$2 digest=$3
  curl --fail --silent --show-error --location "$url" -o "$tools/$name.tar.gz"
  echo "$digest  $tools/$name.tar.gz" | sha256sum --check
  tar -xzf "$tools/$name.tar.gz" -C "$tools" "$name"
}

install_checker actionlint \
  https://github.com/rhysd/actionlint/releases/download/v1.7.12/actionlint_1.7.12_linux_amd64.tar.gz \
  8aca8db96f1b94770f1b0d72b6dddcb1ebb8123cb3712530b08cc387b349a3d8
install_checker zizmor \
  https://github.com/zizmorcore/zizmor/releases/download/v1.33.1/zizmor-x86_64-unknown-linux-gnu.tar.gz \
  3e6a301c7a820a2501915f5a9de8c0486da82bdec7965f068477538a98743d43

"$tools/actionlint"
"$tools/zizmor" --offline .github
