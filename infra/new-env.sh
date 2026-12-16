#!/bin/sh
# Cria o .env com senhas aleatórias. Nunca troca um que já existe.
set -eu
cd "$(dirname "$0")/.."
if [ -e .env ]; then
  echo "O arquivo .env já existe. Nada foi mudado."
  exit 0
fi
umask 077
while IFS= read -r line; do
  case "$line" in
    POSTGRES_PASSWORD= | S3_ACCESS_KEY= | S3_SECRET_KEY= | SESSION_SECRET=) echo "$line$(openssl rand -hex 32)" ;;
    *) echo "$line" ;;
  esac
done < .env.example > .env
echo "Arquivo .env criado."
