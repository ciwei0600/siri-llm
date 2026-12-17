#!/bin/sh
# Run inside an already verified release before switching /opt/siri-llm/current.
set -eu
cd "$(dirname "$0")/.."
sha256sum -c SHA256SUMS
dest=${1:-/var/www/siri-llm/scripts}
install -d -m 0755 "$dest"
for name in request web; do
    file="dist/SiriLLM.$name.js"
    digest=$(sha256sum "$file" | cut -d ' ' -f1)
    base="SiriLLM.$name.$digest.js"
    grep -Fq "script-path=https://siri.cw-info.top/scripts/$base," deploy/Siri.LLM.live.sgmodule
    if [ ! -e "$dest/$base" ]; then
        tmp=$(mktemp "$dest/.stage.XXXXXXXX")
        install -m 0644 "$file" "$tmp"
        cmp "$file" "$tmp"
        mv -n "$tmp" "$dest/$base"
        if [ -e "$tmp" ]; then unlink "$tmp"; fi
    fi
    cmp "$file" "$dest/$base"
done
