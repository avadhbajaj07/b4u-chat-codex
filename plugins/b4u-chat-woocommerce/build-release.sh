#!/bin/sh
set -eu
source_dir=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)
stage="${1:?Supply an output directory}"
slug="${2:?Use b4u-chat-woocommerce or b4u-connect}"
case "$slug" in
  b4u-chat-woocommerce|b4u-connect) ;;
  *) printf '%s\n' 'Unknown release slug.' >&2; exit 2 ;;
esac
output="$stage/$slug"
mkdir -p "$stage"
mkdir "$output"
rsync -a --exclude=vendor --exclude=tests --exclude='*.xml.dist' --exclude=.gitignore --exclude=.phpunit.cache --exclude=build-release.sh "$source_dir/" "$output/"
if [ "$slug" = 'b4u-connect' ]; then
  mv "$output/b4u-chat-woocommerce.php" "$output/b4u-connect.php"
  python3 - "$output" <<'PY'
from pathlib import Path
import sys
root = Path(sys.argv[1])
for path in root.rglob('*'):
    if path.suffix in {'.php', '.js', '.json', '.md', '.txt'} and path.is_file():
        original = path.read_text()
        revised = original.replace('B4U Connect – WhatsApp & AI Automation for WordPress','B4U Connect – AI Automation')
        revised = revised.replace('b4u-chat-woocommerce','b4u-connect')
        if path.name == 'README.md':
            revised = revised.replace('This is an in-place upgrade of the original 0.1.0 plugin. Keep the directory name `b4u-connect` and main file when installing over an earlier version.', 'This WordPress.org package is for fresh installations. Existing v0.1.0 sites should install the legacy-folder upgrade ZIP to retain their existing plugin entry. Use only one package on each site.')
        if path.name == 'readme.txt':
            revised = revised.replace('1. Upload and activate the release ZIP in Plugins.', '1. Use this package for fresh installations only. Keep only one B4U Connect package installed per site. Upload and activate the release ZIP in Plugins.')
        if revised != original:
            path.write_text(revised)
PY
fi
COMPOSER_ROOT_VERSION=0.2.0 "${B4U_PHP:-php}" "${B4U_COMPOSER:-$(command -v composer)}" install --no-dev --no-interaction --prefer-dist --optimize-autoloader -d "$output"
(cd "$stage" && zip -q -r -X "$slug-0.2.0.zip" "$slug")
unzip -tq "$stage/$slug-0.2.0.zip"
