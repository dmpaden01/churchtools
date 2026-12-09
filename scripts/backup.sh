#!/usr/bin/env bash
# Backs up everything the app keeps: the database, family photos and song
# files (slides, slide pictures, full scores).
#
#   scripts/backup.sh          production stack
#   scripts/backup.sh --test   test stack
#
# Each run makes a dated snapshot under $BACKUP_DIR/<prod|test>/:
#   database/       every collection as Extended JSON (scripts/backupDatabase.js;
#                   restore with scripts/restoreDatabase.js)
#   photos/, songs/ copies of the two volumes. Files unchanged since the
#                   previous snapshot are hard links, so they take no extra
#                   space - but every snapshot is still a complete copy.
# Snapshots beyond the newest $KEEP are deleted.
set -euo pipefail
cd "$(dirname "$0")/.."

SUFFIX=""
LABEL=prod
if [[ ${1:-} == --test ]]; then SUFFIX=-test; LABEL=test; fi
ROOT=${BACKUP_DIR:-$HOME/churchtools-backups}
KEEP=${KEEP:-14}
BASE=$ROOT/$LABEL
STAMP=$(date +%Y-%m-%d_%H%M%S)
BACKEND=churchdirectory-backend$SUFFIX
IMAGE=churchtools-backup

mkdir -p "$BASE/$STAMP"
PREV=$(find "$BASE" -mindepth 1 -maxdepth 1 -type d ! -name "$STAMP" | sort | tail -1 || true)

echo "Backing up $LABEL to $BASE/$STAMP"

# 1. Database - written inside the backend container, then copied out.
out=$(docker exec "$BACKEND" node scripts/backupDatabase.js 2>/dev/null)
dir=$(grep -oE '/app/backups/[0-9TZ-]+' <<<"$out" | head -1)
[[ -n $dir ]] || { echo "Database backup failed:"; echo "$out"; exit 1; }
docker cp -q "$BACKEND:$dir" "$BASE/$STAMP/database"
docker exec "$BACKEND" rm -rf "$dir"
grep -E '^ - ' <<<"$out" | sed 's/^ - /  database: /'

# 2. Volumes. The whole backup folder is mounted once, so --link-dest can
#    hard-link against the previous snapshot (links can't cross mounts).
docker image inspect "$IMAGE" >/dev/null 2>&1 || docker build -q -t "$IMAGE" backup/ >/dev/null
for vol in photos songs; do
  # Don't let "docker run -v" create a volume the stack hasn't made yet.
  if ! docker volume inspect "churchdirectory-$vol$SUFFIX" >/dev/null 2>&1; then
    echo "  $vol: no volume yet - skipped"
    continue
  fi
  link=()
  [[ -n $PREV && -d $PREV/$vol ]] && link=(--link-dest="/backups/$(basename "$PREV")/$vol")
  docker run --rm --user "$(id -u):$(id -g)" \
    -v "churchdirectory-$vol$SUFFIX:/data:ro" -v "$BASE:/backups" \
    "$IMAGE" rsync -rlptD --delete "${link[@]}" /data/ "/backups/$STAMP/$vol/"
  echo "  $vol: $(find "$BASE/$STAMP/$vol" -type f | wc -l) files"
done

# 3. Keep the newest $KEEP snapshots.
find "$BASE" -mindepth 1 -maxdepth 1 -type d | sort | head -n -"$KEEP" | while read -r old; do
  echo "  removing old snapshot $(basename "$old")"
  rm -rf "$old"
done

# du counts a hard-linked file once, under the first snapshot listed.
echo "Done. Disk used by all $LABEL snapshots: $(du -sh "$BASE" | cut -f1) (unchanged files are shared between snapshots)."

