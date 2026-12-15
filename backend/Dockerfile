FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    DJANGO_SETTINGS_MODULE=config.settings.prod

WORKDIR /app
COPY requirements ./requirements
RUN pip install --no-cache-dir -r requirements/prod.txt

COPY . .
# Uploaded files (when DOCUMENT_STORAGE=local) live on a mounted volume, not in the image.
RUN useradd --create-home app && mkdir -p /data/private_files && chown -R app /app /data
USER app

EXPOSE 8000
# Each worker holds one database connection: keep this low while the database is a small pooler.
CMD ["gunicorn", "config.wsgi:application", "--bind", "0.0.0.0:8000", "--workers", "3", "--timeout", "60", "--access-logfile", "-"]
