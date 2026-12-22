# The fonts checker's container (app#1145): OTS and fontTools behind a small
# web server on port 8080 (server.py). Built and run by Cloudflare
# Containers from fonts-checker/wrangler.jsonc.
FROM python:3.13-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY check_font.py server.py ./
RUN useradd --system checker
USER checker
EXPOSE 8080
CMD ["python", "server.py"]
