#!/bin/sh
# Copies the public files into _site and fills in the site address and the version of the offline copy.
# Usage: sh scripts/build_site.sh https://USERNAME.github.io/REPO
set -eu
cd "$(dirname "$0")/.."
url="${1%/}"
rm -rf _site
mkdir _site
cp -r ./*.html sw.js manifest.webmanifest css js img data _site/
version=$(cat ./*.html sw.js manifest.webmanifest css/* js/*.js js/vendor/* img/* | sha256sum | cut -c1-12)
sed -i "s|__SITE_URL__|$url|g" _site/*.html
sed -i "s|__VERSION__|$version|" _site/sw.js
if grep -rq "__SITE_URL__\|__VERSION__" _site; then echo "A placeholder was not filled in" >&2; exit 1; fi
echo "Built version $version for $url"
