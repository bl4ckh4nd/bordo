#!/usr/bin/env bash
set -euo pipefail
umask 077

env_file=$(realpath "${1:?Pass your Convex CLI env file}")
directory=${2:?Pass a private backup directory}
keep=${3:-14}
if [[ ! -f "$env_file" || ! "$keep" =~ ^[1-9][0-9]{0,5}$ ]]; then
    printf '%s\n' 'Provide an existing CLI env file and a positive retention count.' >&2
    exit 2
fi

mkdir -p -- "$directory"
directory=$(realpath "$directory")
if [[ ! -O "$directory" || $(stat -c %a "$directory") != 700 ]]; then
    printf '%s\n' 'The backup directory must be owned by this user and have mode 700.' >&2
    exit 2
fi
exec 9>"$directory/.backup.lock"
flock -n 9

scratch=$(mktemp -d -- "$directory/.snapshot.XXXXXXXX")
trap 'rm -rf -- "$scratch"' EXIT
filename="bordo-$(date -u +%Y%m%dT%H%M%SZ)-${scratch##*.}.zip"
repo=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)
(
    cd "$repo/convex-backend"
    pnpm exec convex export --include-file-storage --path "$scratch/$filename" --env-file "$env_file"
)
# `python3 -m zipfile --test` exits 0 even when a member fails its CRC.
python3 -I -c 'import sys, zipfile
with zipfile.ZipFile(sys.argv[1]) as archive:
    bad = archive.testzip()
sys.exit(f"Damaged member in the export: {bad}" if bad else 0)' "$scratch/$filename"
mv -- "$scratch/$filename" "$directory/$filename"
mapfile -t snapshots < <(find "$directory" -maxdepth 1 -type f -name 'bordo-????????T??????Z-????????.zip' ! -name "$filename" -printf '%f\n' | LC_ALL=C sort -r)
for ((i=keep-1; i<${#snapshots[@]}; i++)); do
    rm -- "$directory/${snapshots[i]}"
done
printf '%s\n' "$directory/$filename"
