# Photon România

Photon 1.3.0 rulează pe Java 21 și folosește doar [extrasul României](https://download1.graphhopper.com/public/europe/romania/) din OpenStreetMap. [Atribuirea și licența datelor OpenStreetMap](https://www.openstreetmap.org/copyright) se aplică datelor.

## Railway

Construiește din directorul `photon/`. Configurează o replică, un volum la `/data`, portul HTTP `2322` și verificarea de pornire `/status`. Acordă până la 1.200 de secunde pentru verificarea de pornire. Configurează plafonul la 1 vCPU și 1,5 GB RAM. Procesul Java folosește cel mult 512 MB pentru heap. Serviciul deschide indexul pregătit în `/data/romania-YYMMDD` și oprește pornirea dacă directorul lipsește.

Folosește domeniul HTTPS al serviciului ca valoare pentru `VITE_PHOTON_URL` în contextul Production, cu acces la build, înaintea tagului de publicare. Domeniul trebuie să apară și în directiva `connect-src` din `netlify.toml`. Dacă ștergi branch-ul P19 după îmbinare, fixează mai întâi sursa Railway pe commitul aprobat din `main`.

CORS permite site-ul PropertyScore și adresele locale de dezvoltare de pe porturile 5173 și 5175. API-ul este public și se poate apela direct din afara browserului.

## Actualizarea lunară P3

1. Alege un extras România numit `photon-dump-romania-release-YYMMDD.jsonl.zst` și verifică suma publicată. Notează revizia activă și spațiul liber pe volumul serviciului. Volumul trebuie să țină simultan indexul activ, arhiva de transfer și indexul nou.
2. Construiește indexul local cu același Photon 1.3.0 și Java 21. Folosește un director gol și verifică local că indexul pornește și că `/status` arată data extrasului.

   ```bash
   set -o pipefail
   mkdir romania-YYMMDD
   zstd -dc photon-dump-romania-release-YYMMDD.jsonl.zst |
     java -Xms128m -Xmx4g -XX:ActiveProcessorCount=4 -jar photon-1.3.0.jar import -j 4 -data-dir romania-YYMMDD -import-file -
   tar -czf romania-YYMMDD.tar.gz romania-YYMMDD
   ```

3. În proiectul PropertyScore, selectează serviciul `photon-ro` și volumul lui. Încarcă arhiva terminată cu [Railway Volume Files](https://docs.railway.com/volumes). Într-o sesiune SSH a serviciului, extrage arhiva din volum într-un director temporar din `/data`, verifică indexul extras și mută directorul rezultat în `/data/romania-YYMMDD`. Verifică să lipsească destinația înainte de mutare.
4. Setează `PHOTON_DATA_REVISION=YYMMDD` și repornește serviciul. Volumul poate impune o scurtă pauză. Verifică data din `/status`, căutările Piața Mare Sibiu și Piața Victoriei Timișoara și căutarea inversă la `lat=45.7528923&lon=21.2249951`.
5. Dacă proba eșuează, setează revizia anterioară și redeploiază. Păstrează indexul activ și indexul anterior. După verificări, elimină arhiva temporară și reviziile mai vechi confirmate ca inactive.
