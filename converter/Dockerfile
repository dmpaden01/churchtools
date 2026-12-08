# Document converter for the songs module: turns uploaded PowerPoint files
# into slide images, slide text and OCR'd lyrics (and full scores into PDF).
# Kept out of the backend image because LibreOffice + Tesseract are large,
# and so untrusted uploads are opened in a container with no database
# credentials and no internet access (see docker-compose.yml).
FROM debian:bookworm-slim

RUN apt-get update \
 && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
      libreoffice-impress libreoffice-calc tesseract-ocr tesseract-ocr-eng poppler-utils python3 \
      fonts-dejavu fonts-liberation fonts-crosextra-carlito fonts-crosextra-caladea \
 && rm -rf /var/lib/apt/lists/*

RUN useradd -m converter
USER converter
WORKDIR /home/converter
COPY server.py .

ENV CONVERTER_WORKERS=4
# One thread per OCR run: parallel conversions use the cores better than
# Tesseract's own threading does.
ENV OMP_THREAD_LIMIT=1
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s CMD python3 -c "import urllib.request; urllib.request.urlopen('http://localhost:8080/health')"
CMD ["python3", "-u", "server.py"]
