#!/bin/bash
# tile.sh <png>... : desktop -> 1440x1100 tiles; mobile (<600 wide) -> sheets of 4 strips of 844 px side by side
out=$(cd $(dirname $0)/../notes/crops && pwd)
for f in "$@"; do
  b=$(basename $f .png); w=$(magick identify -format %w $f); h=$(magick identify -format %h $f)
  if [ "$w" -gt 600 ]; then
    magick $f -crop 1440x1100 +repage $out/$b-%02d.png
  else
    n=$(( (h + 843) / 844 )); s=0; i=0
    while [ $i -lt $n ]; do
      args=()
      for j in 0 1 2 3; do k=$((i+j)); [ $k -ge $n ] && break; args+=( "(" $f -crop 390x844+0+$((k*844)) +repage -background white -gravity east -splice 10x0 +gravity ")" ); done
      magick "${args[@]}" +append $out/$b-$(printf %02d $s).png
      i=$((i+4)); s=$((s+1))
    done
  fi
done
