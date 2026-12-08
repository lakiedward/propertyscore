FROM eclipse-temurin:21-jre-noble

RUN apt-get update && apt-get install -y --no-install-recommends curl zstd && rm -rf /var/lib/apt/lists/*

WORKDIR /app

ADD --checksum=sha256:a89707c0045e4807b2a1180e132e68e108d998709f48b6c94b98a6e281f571a5 https://github.com/komoot/photon/releases/download/1.3.0/photon-1.3.0.jar /app/photon.jar
COPY start.sh /app/start.sh

CMD ["bash", "/app/start.sh"]
