# Photon România

Photon 1.3.0 rulează pe Java 21 și folosește doar [extrasul României](https://download1.graphhopper.com/public/europe/romania/) din OpenStreetMap. [Atribuirea și licența datelor OpenStreetMap](https://www.openstreetmap.org/copyright) se aplică datelor.

## Railway

Construiește din directorul `photon/`. Configurează o replică, un volum la `/data`, portul HTTP `2322` și verificarea de pornire `/status`. Acordă până la 1.200 de secunde pentru verificarea de pornire. Configurează plafonul la 1 vCPU și 1,5 GB RAM. Procesul Java folosește cel mult 512 MB pentru heap. Serviciul deschide indexul pregătit în `/data/romania-YYMMDD` și oprește pornirea dacă directorul lipsește. După ce `/status` răspunde, `start.sh` citește o dată fișierele indexului și trimite câteva căutări de probă, ca prima căutare a unui vizitator să nu aștepte citirea indexului de pe volum. Încălzirea rulează lângă server: nu întârzie verificarea de pornire, iar dacă pică scrie motivul în log și serviciul rămâne pornit. Linia `Photon index warm-up finished` din log arată cât a durat.

Folosește domeniul HTTPS al serviciului ca valoare pentru `VITE_PHOTON_URL` în contextul Production, cu acces la build, înaintea tagului de publicare. Domeniul trebuie să apară și în directiva `connect-src` din `netlify.toml`. Dacă ștergi branch-ul P19 după îmbinare, fixează mai întâi sursa Railway pe commitul aprobat din `main`.

CORS permite site-ul PropertyScore și adresele locale de dezvoltare de pe porturile 5173 și 5175. API-ul este public și se poate apela direct din afara browserului.

## Actualizarea lunară P3

1. Alege un extras România numit `photon-dump-romania-release-YYMMDD.jsonl.zst` și verifică suma publicată. Notează revizia activă și spațiul liber pe volumul serviciului. Volumul trebuie să țină simultan indexul activ, arhiva de transfer și indexul nou.
2. Construiește indexul local cu același Photon 1.3.0 și Java 21, într-un director gol. Comenzile se opresc la prima eroare, deci arhiva și suma ei apar doar după un import reușit. Pornește local indexul construit și verifică că `/status` arată data extrasului înainte de transfer.

   ```bash
   set -euo pipefail
   mkdir romania-YYMMDD
   zstd -dc photon-dump-romania-release-YYMMDD.jsonl.zst |
     java -Xms128m -Xmx4g -XX:ActiveProcessorCount=4 -jar photon-1.3.0.jar import -j 4 -data-dir romania-YYMMDD -import-file -
   tar -czf romania-YYMMDD.tar.gz romania-YYMMDD
   sha256sum romania-YYMMDD.tar.gz > romania-YYMMDD.tar.gz.sha256
   ```

3. Serviciul rămâne pornit pe revizia activă pe toată durata pașilor 3 și 4. În proiectul PropertyScore, selectează serviciul `photon-ro` și volumul lui. Încarcă arhiva și fișierul `.sha256` cu [Railway Volume Files](https://docs.railway.com/volumes) în `/data`. Într-o sesiune SSH a serviciului, verifică suma înainte de extragere și oprește-te dacă nu se potrivește:

   ```bash
   set -euo pipefail
   cd /data
   sha256sum -c romania-YYMMDD.tar.gz.sha256
   test ! -e /data/romania-YYMMDD
   mkdir /data/tmp-YYMMDD
   tar -xzf romania-YYMMDD.tar.gz -C /data/tmp-YYMMDD
   mv /data/tmp-YYMMDD/romania-YYMMDD /data/romania-YYMMDD
   rmdir /data/tmp-YYMMDD
   ```

4. Notează valoarea curentă a `PHOTON_DATA_REVISION` (implicit `261206`). Setează `PHOTON_DATA_REVISION=YYMMDD` în variabilele serviciului și aplică schimbarea cu **Deploy**. Un **Restart** păstrează variabilele deploymentului existent și pornește din nou revizia veche. Volumul poate impune o scurtă pauză. Confirmă că `/status` arată data noului extras, apoi verifică Piața Mare Sibiu, Piața Victoriei Timișoara și căutarea inversă la `lat=45.7528923&lon=21.2249951`.
5. Dacă oricare probă eșuează, setează din nou `PHOTON_DATA_REVISION` la valoarea notată, aplică cu **Deploy** și confirmă în `/status` data reviziei anterioare. Păstrează indexul activ și indexul anterior. După verificări, elimină arhiva, fișierul `.sha256` și reviziile mai vechi confirmate ca inactive.
