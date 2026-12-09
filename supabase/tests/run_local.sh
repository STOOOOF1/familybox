#!/usr/bin/env bash
# يشغّل الـ migration والاختبارات على Postgres محلي: ./supabase/tests/run_local.sh
set -euo pipefail
cd "$(dirname "$0")/.."
DB=familybox_test
psql -q -U postgres -c "drop database if exists $DB" -c "create database $DB"
psql -q -v ON_ERROR_STOP=1 -U postgres -d $DB -f tests/stub_auth.sql
for f in migrations/*.sql; do psql -q -v ON_ERROR_STOP=1 -U postgres -d $DB -f "$f"; done
psql -q -v ON_ERROR_STOP=1 -U postgres -d $DB -f tests/test_phase1.sql
