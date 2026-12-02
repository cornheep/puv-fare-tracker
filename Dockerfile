FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    DATABASE_PATH=/data/puv_fare_tracker.db

WORKDIR /app

COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt \
    && useradd --system --uid 10001 --create-home appuser \
    && mkdir /data \
    && chown appuser:appuser /data

COPY --chown=appuser:appuser app ./app
COPY --chown=appuser:appuser run.py ./run.py

USER appuser
EXPOSE 4000

CMD ["gunicorn", "--bind", "0.0.0.0:4000", "--workers", "2", "--access-logfile", "-", "--error-logfile", "-", "run:app"]