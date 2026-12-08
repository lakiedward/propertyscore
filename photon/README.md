# Photon România

Photon 1.3.0 rulează pe Java 21 și folosește doar [extrasul României](https://download1.graphhopper.com/public/europe/romania/) din OpenStreetMap. [Atribuirea și licența datelor OpenStreetMap](https://www.openstreetmap.org/copyright) se aplică datelor.

## Railway

Construiește din directorul `photon/`. Configurează o replică, un volum la `/data`, portul HTTP `2322` și verificarea de pornire `/status`. Acordă până la 1.200 de secunde pentru verificarea de pornire. Importul folosește 4 vCPU și până la 6 GB RAM. După import, coboară limitele la 2 vCPU și 1,75 GB RAM. Pentru funcționarea normală, lasă serviciul pornit.

Folosește domeniul HTTPS al serviciului ca valoare pentru `VITE_PHOTON_URL` în contextul Production, cu acces la build, înaintea tagului de publicare. Domeniul trebuie să apară și în directiva `connect-src` din `netlify.toml`. Dacă ștergi branch-ul P19 după îmbinare, fixează mai întâi sursa Railway pe commitul aprobat din `main`.

CORS permite site-ul PropertyScore și adresele locale de dezvoltare de pe porturile 5173 și 5175. API-ul este public și se poate apela direct din afara browserului.

## Actualizarea lunară P3

1. Alege, din pagina de descărcări, un fișier România numit `photon-dump-romania-release-YYMMDD.jsonl.zst`. Notează revizia curentă și verifică spațiul liber pe volumul serviciului. Primul import a atins 1,74 GB pe disc în Railway. La actualizare, volumul trebuie să poată ține și indexul activ.
2. Într-o fereastră de mentenanță, configurează pentru acest serviciu limitele de import și setează `PHOTON_DATA_REVISION=YYMMDD`. La pornire, serviciul verifică suma fișierului, importă într-un director temporar și promovează indexul când importul s-a încheiat. Un volum atașat poate impune o pauză de serviciu la redeploy.
3. Verifică data din `/status`, căutările Piața Mare Sibiu și Piața Victoriei Timișoara și căutarea inversă la `lat=45.7528923&lon=21.2249951`. Verifică din nou după revenirea la limitele de funcționare.
4. Dacă proba eșuează, setează revizia anterioară și redeploiază. Păstrează pe volum indexul activ și indexul anterior pentru revenire. După verificări, elimină din volumul Photon doar reviziile mai vechi confirmate ca inactive.
