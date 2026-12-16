FROM python:3.12-slim

WORKDIR /app

# System deps for psycopg2
RUN (sed -i 's|deb.debian.org|mirrors.aliyun.com|g' /etc/apt/sources.list.d/debian.sources 2>/dev/null || true) \
    && (sed -i 's|deb.debian.org|mirrors.aliyun.com|g' /etc/apt/sources.list 2>/dev/null || true) \
    && apt-get update && apt-get install -y --no-install-recommends \
    libpq-dev \
    && rm -rf /var/lib/apt/lists/*

# Install Python dependencies
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt -i https://mirrors.aliyun.com/pypi/simple/

# Production uses Browser Fabric (cloud) via BROWSERFABRIC_API_KEY. Without a
# key the backend falls back to a LOCAL Playwright Chromium (app/browser.py,
# `_ensure_local_browser`), which is what a self-hosted deployment uses — so
# the browser and its shared libraries have to be in the image. Chromium comes
# from the npmmirror binary mirror; CJK fonts are installed because otherwise
# every Chinese page renders as boxes.
ENV PLAYWRIGHT_DOWNLOAD_HOST=https://cdn.npmmirror.com/binaries/playwright
RUN (sed -i 's|deb.debian.org|mirrors.aliyun.com|g' /etc/apt/sources.list.d/debian.sources 2>/dev/null || true) \
    && (sed -i 's|deb.debian.org|mirrors.aliyun.com|g' /etc/apt/sources.list 2>/dev/null || true) \
    && apt-get update \
    && apt-get install -y --no-install-recommends fonts-noto-cjk libatomic1 \
    && rm -rf /var/lib/apt/lists/* \
    && playwright install --with-deps chromium \
    && rm -rf /var/lib/apt/lists/*

# The local Playwright Chromium runs headed inside a virtual display (see
# entrypoint.sh): bot protection treats headless far more harshly than a real
# window. Kept in its own layer so the Chromium download above stays cached.
RUN (sed -i 's|deb.debian.org|mirrors.aliyun.com|g' /etc/apt/sources.list.d/debian.sources 2>/dev/null || true) \
    && (sed -i 's|deb.debian.org|mirrors.aliyun.com|g' /etc/apt/sources.list 2>/dev/null || true) \
    && apt-get update \
    && apt-get install -y --no-install-recommends xvfb \
    && rm -rf /var/lib/apt/lists/*

# Copy application code
COPY . .

RUN sed -i 's/\r$//' entrypoint.sh 2>/dev/null; chmod +x entrypoint.sh

ENV PYTHONPATH=/app

EXPOSE 8000
ENTRYPOINT ["./entrypoint.sh"]

