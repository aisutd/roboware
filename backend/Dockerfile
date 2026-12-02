FROM python:3.13-slim

WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    ROBOWARE_DATA_DIR=/var/lib/roboware

COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt \
    && install -d -o 10001 -g 10001 "$ROBOWARE_DATA_DIR"

COPY pytest.ini ./
COPY app ./app
USER 10001:10001
EXPOSE 8080
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8080"]
