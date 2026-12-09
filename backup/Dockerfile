# Tiny helper image for scripts/backup.sh: copies the photos and song-files
# volumes out with rsync (hard-linking files unchanged since the last
# backup, so each snapshot only costs what changed).
FROM alpine:3.20
RUN apk add --no-cache rsync
