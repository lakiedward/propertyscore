set -euo pipefail

revision="${PHOTON_DATA_REVISION:-261206}"
if [[ ! "$revision" =~ ^[0-9]{6}$ ]]; then
  echo 'PHOTON_DATA_REVISION must be YYMMDD' >&2
  exit 1
fi

if ! mountpoint -q /data; then
  echo 'Mount the Photon volume at /data' >&2
  exit 1
fi

index="/data/romania-$revision"
staging="/data/.import-$revision"
origins='https://propertyscore-app.netlify.app,http://localhost:5173,http://127.0.0.1:5173,http://localhost:5175,http://127.0.0.1:5175'

if [[ ! -d "$index" ]]; then
  rm -rf -- "$staging"
  mkdir -- "$staging"
  dump="photon-dump-romania-release-$revision.jsonl.zst"
  dump_url="https://download1.graphhopper.com/public/europe/romania/$dump"
  curl --fail --silent --show-error --retry 3 --connect-timeout 15 --max-time 300 --output "/tmp/$dump" "$dump_url"
  curl --fail --silent --show-error --retry 3 --connect-timeout 15 --max-time 30 --output "/tmp/$dump.md5" "$dump_url.md5"
  (cd /tmp && md5sum --check "$dump.md5")
  zstd -dc -- "/tmp/$dump" | java -Xms128m -Xmx4g -XX:ActiveProcessorCount=4 -jar /app/photon.jar import -j 4 -data-dir "$staging" -import-file -
  mv -- "$staging" "$index"
  rm -- "/tmp/$dump" "/tmp/$dump.md5"
fi

exec java -Xms128m -Xmx512m -XX:ActiveProcessorCount=2 -jar /app/photon.jar serve -data-dir "$index" -listen-ip 0.0.0.0 -listen-port "${PORT:-2322}" -cors-origin "$origins"
