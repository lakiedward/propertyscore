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
origins='https://propertyscore-app.netlify.app,http://localhost:5173,http://127.0.0.1:5173,http://localhost:5175,http://127.0.0.1:5175'

if [[ ! -d "$index" ]]; then
  echo "Missing Photon index at $index. Upload a prepared index before deploying." >&2
  exit 1
fi

exec java -Xms128m -Xmx512m -XX:ActiveProcessorCount=1 -jar /app/photon.jar serve -data-dir "$index" -listen-ip 0.0.0.0 -listen-port "${PORT:-2322}" -cors-origin "$origins"
