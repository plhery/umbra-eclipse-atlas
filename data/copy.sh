#!/bin/bash
# Makes our own copy of the map and its names for one eclipse, on the server, beside the running site. See COPY.md.
#   sudo HEALTH=https://a.site/on-this-server data/copy.sh 2027-08-02 2026-12-16.0 europe/spain africa/northern-africa …
# Run it again after a stop: it goes on with the step it was in.
set -euo pipefail
export LC_ALL=C TZ=Europe/Paris
date=$1 release=$2
shift 2
here=$(cd "$(dirname "$0")/.." && pwd)
build=$here/build disk=$here/build.img said=$here/build.log
box=eclipse-copy
site=${SITE_IMAGE:-eclipse-spot:latest}
cutter=protomaps/go-pmtiles@sha256:a52c195560a656b8309311a7d591b90eb2c5ae55ec9111f26049371d86a22a69
bucket=https://overturemaps-extras-us-west-2.s3.amazonaws.com/tiles/$release
dumps=https://download1.graphhopper.com/public
health=${HEALTH:?an address on this server that must stay quick}

say() { echo "$(date +%T) $*" | tee -a "$said"; }
night() { local t=$((10#$(date +%H%M))); ((t >= $1 && t < 600)); }
free() { awk '/MemAvailable/ { print int($2 / 1024) }' /proc/meminfo; }
# How long the site next door takes to answer, in milliseconds. No answer counts as ten seconds.
beat() { curl -fs -o /dev/null -m 10 -w '%{time_total}\n' "$health" | awk '{ print int($1 * 1000); n = 1 } END { if (!n) print 10000 }'; }
middle() { sort -n | awk '{ v[NR] = $1 } END { print v[int((NR + 1) / 2)] }'; }

night 100 && { say "not at night: the backups run"; exit 1; }
(($(free) > 6000)) || { say "only $(free) MB of memory free"; exit 1; }
rm -f "$here/build.stop"

# A disk of 10 GB of its own: a runaway file fills that, and nothing else.
if ! mountpoint -q "$build"; then
  mkdir -p "$build"
  if [ ! -e "$disk" ]; then
    truncate -s 10G "$disk"
    mkfs.ext4 -q -m 0 "$disk"
  fi
  mount -o loop,noatime,nosuid,nodev "$disk" "$build"
fi
loop=$(findmnt -no SOURCE "$build")
out=$build/$date raw=$build/raw
mkdir -p "$out" "$raw" "$build/tmp" "$build/done"
chown -R 1000:1000 "$build"

usual=$(for _ in 1 2 3 4 5 6 7 8 9; do beat; done | middle)
most=$((usual * 3 > 300 ? usual * 3 : 300))
say "next door answers in $usual ms; stop above $most ms, under 5000 MB of free memory, or at 2:05"
guard() {
  local last=() why
  while sleep 5; do
    last=("${last[@]: -4}" "$(beat)")
    why=
    ((${#last[@]} == 5)) && (($(printf '%s\n' "${last[@]}" | middle) > most)) && why="next door is slow: ${last[*]} ms"
    (($(free) < 5000)) && why="only $(free) MB of memory free"
    night 205 && why="it is late"
    [ -z "$why" ] && continue
    say "stopped: $why"
    touch "$here/build.stop"
    docker rm -f $box >/dev/null 2>&1 || true
    return
  done
}
guard &
trap 'kill $! 2>/dev/null; docker rm -f $box >/dev/null 2>&1 || true' EXIT

# One small container at a time, last in line for the processor, slow on the disk.
run() {
  docker run --rm --name $box --user 1000:1000 --read-only --tmpfs /tmp:size=64m \
    --cpus 1 --cpu-shares 64 --memory 1g --memory-swap 1g --pids-limit 100 \
    --device-read-bps "$loop:80mb" --device-write-bps "$loop:50mb" \
    --cap-drop ALL --security-opt no-new-privileges --log-driver none \
    -v "$build:/work" "$@"
}
ours() { run -v "$here/data:/app/data:ro" -e SQLITE_TMPDIR=/work/tmp "$site" node --max-old-space-size=640 "$@"; }
step() {
  local name=$1 t=$SECONDS
  shift
  [ -e "$build/done/$name" ] && return
  [ -e "$here/build.stop" ] && exit 1
  say "$name …"
  "$@" >>"$said" 2>&1 || { say "$name failed"; exit 1; }
  touch "$build/done/$name"
  say "$name: $((SECONDS - t)) s, $(df --output=used -BM "$build" | tail -1 | tr -d ' ') on the disk, $(free) MB of memory free"
}

shape() { ours --import ./data/ts.mjs data/region.ts "$date" >"$raw/region.json"; }
cut_out() {
  rm -f "$out/$1.pmtiles"
  run $cutter extract "$bucket/$1.pmtiles" "/work/$date/$1.pmtiles" \
    --region=/work/raw/region.json --minzoom="$2" --maxzoom="$2" --download-threads=3
}
step shape shape
step buildings cut_out buildings 14
step transportation cut_out transportation 14
step base cut_out base 13
files=()
for where in "$@"; do
  name=photon-dump-${where##*/}-1.0-latest.jsonl.zst
  step "${where##*/}" ours data/fetch.ts "$dumps/$where/$name" "/work/raw/$name"
  files+=("/work/raw/$name")
done
# Only the lines along the path: 200 to 300 MB instead of gigabytes, worth keeping for the next language.
step narrow ours data/narrow.ts "$date" "/work/raw/$date.jsonl.zst" "${files[@]}"
step names ours data/names.ts "$date" "/work/$date/search.db" "/work/raw/$date.jsonl.zst"
step seal ours data/seal.ts "$date" "$release" "/work/$date" /work/raw
say "whole: $out"
