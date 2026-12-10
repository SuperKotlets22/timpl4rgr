#!/usr/bin/env bash
# =====================================================================
# Generate self-signed SSL certificate for Nginx (HTTPS :443 -> :6223)
# =====================================================================
set -euo pipefail

OUT_DIR="${1:-./deploy/ssl}"
SERVER_IP="${2:-217.71.129.139}"

mkdir -p "$OUT_DIR"

openssl req -x509 -nodes -days 365 -newkey rsa:2048 \
  -keyout "$OUT_DIR/secops.key" \
  -out "$OUT_DIR/secops.crt" \
  -subj "/C=RU/ST=Novosibirsk/L=Novosibirsk/O=SecOps Lab/OU=InfoSec/CN=$SERVER_IP" \
  -addext "subjectAltName=IP:$SERVER_IP,DNS:localhost"

chmod 600 "$OUT_DIR/secops.key"
chmod 644 "$OUT_DIR/secops.crt"

echo "[SSL] Self-signed certificate created:"
echo "  Cert: $OUT_DIR/secops.crt"
echo "  Key : $OUT_DIR/secops.key"
