# syntax=docker/dockerfile:1.7
# Modelo horneado y verificado por SHA-256 antes de entrar en la imagen final.
FROM python:3.12-slim AS model
ARG MODEL_NAME=isnet-general-use
ARG MODEL_SHA256=60920e99c45464f2ba57bee2ad08c919a52bbf852739e96947fbb4358c0d964a
RUN python - <<'PY'
import hashlib
import os
import urllib.request
from pathlib import Path

name = os.environ["MODEL_NAME"]
expected = os.environ["MODEL_SHA256"]
target = Path("/opt/rembg/models") / name / f"{name}.onnx"
target.parent.mkdir(parents=True, exist_ok=True)
url = f"https://github.com/danielgatis/rembg/releases/download/v0.0.0/{name}.onnx"
urllib.request.urlretrieve(url, target)
digest = hashlib.sha256()
with target.open("rb") as handle:
    for chunk in iter(lambda: handle.read(1024 * 1024), b""):
        digest.update(chunk)
actual = digest.hexdigest()
if actual != expected:
    raise SystemExit(f"SHA-256 mismatch for {name}: {actual} != {expected}")
print(f"model {name} verified: {actual}")
PY

FROM python:3.12-slim AS runtime
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    PATH="/app/.venv/bin:$PATH" \
    HOME=/tmp \
    REMBG_HOME=/opt/rembg \
    CUTLY_AI_REMBG_HOME=/opt/rembg \
    OMP_NUM_THREADS=2
WORKDIR /app

COPY --from=ghcr.io/astral-sh/uv:0.13.9 /uv /uvx /bin/
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project --no-cache \
    && groupadd --system --gid 10001 cutly \
    && useradd --system --uid 10001 --gid cutly --no-create-home \
        --home-dir /nonexistent --shell /usr/sbin/nologin cutly

COPY app ./app
COPY --from=model /opt/rembg/models /opt/rembg/models

USER 10001:10001
EXPOSE 8000

HEALTHCHECK --interval=15s --timeout=3s --start-period=10s --retries=3 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=2)"

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
