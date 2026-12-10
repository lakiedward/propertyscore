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
port="${PORT:-2322}"
origins='https://propertyscore-app.netlify.app,http://localhost:5173,http://127.0.0.1:5173,http://localhost:5175,http://127.0.0.1:5175'
warm_up_wait_s=1200
warm_up_paths=(
  '/api/?q=Calea+Victoriei+Bucuresti&limit=12'
  '/api/?q=Strada+Republicii&limit=12'
  '/api/?q=Piata+Unirii+Cluj-Napoca&limit=12'
  '/reverse?lat=45.7528923&lon=21.2249951'
)

if [[ ! -d "$index" ]]; then
  echo "Missing Photon index at $index. Upload a prepared index before deploying." >&2
  exit 1
fi

request_ok() {
  local path="$1" status=''
  { exec 3<>"/dev/tcp/127.0.0.1/$port"; } 2>/dev/null || return 1
  printf 'GET %s HTTP/1.0\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n' "$path" >&3
  read -r -t 60 _ status _ <&3 || status=''
  exec 3<&- 3>&-
  [[ "$status" == '200' ]]
}

warm_up_index() {
  local started=$SECONDS failed=0 path
  until request_ok /status; do
    if (( SECONDS - started >= warm_up_wait_s )); then
      echo "Photon index warm-up skipped: /status did not answer within ${warm_up_wait_s} s" >&2
      return 1
    fi
    sleep 2
  done
  local read_started=$SECONDS
  if ! find "$index" -type f -exec cat {} + >/dev/null; then
    echo 'Photon index warm-up could not read every index file' >&2
    failed=1
  fi
  local read_s=$((SECONDS - read_started))
  for path in "${warm_up_paths[@]}"; do
    if ! request_ok "$path"; then
      echo "Photon index warm-up request failed: $path" >&2
      failed=1
    fi
  done
  echo "Photon index warm-up finished in $((SECONDS - started)) s (index read ${read_s} s, failures ${failed})"
}

( set +e; warm_up_index ) &

exec java -Xms128m -Xmx512m -XX:ActiveProcessorCount=1 -jar /app/photon.jar serve -data-dir "$index" -listen-ip 0.0.0.0 -listen-port "$port" -cors-origin "$origins"
