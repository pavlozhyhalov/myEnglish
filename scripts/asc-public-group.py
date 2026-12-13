#!/usr/bin/env python3
"""Нова збірка → зовнішня група TestFlight «Public» автоматично (власник 2026-12-13: «Нову збірку вибирати кожного разу?»).

Запускає .github/workflows/ios.yml (job public-group, ubuntu — дешеві хвилини) після завантаження збірки:
чекає, поки Apple обробить збірку (VALID), додає її в групу й подає на бета-перевірку (наступні збірки тієї ж версії
Apple зазвичай пропускає одразу). Помилка тут не валить збірку — лише попередження: збірку можна додати вручну.

Змінні: ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_P8 (секрети), BUILD_NO, APP_ID, GROUP (за замовчуванням Public).
"""
import json, os, sys, time, urllib.error, urllib.request

import jwt  # pyjwt[crypto]

API = 'https://api.appstoreconnect.apple.com/v1'
APP_ID = os.environ.get('APP_ID', '6846474987')
GROUP = os.environ.get('GROUP', 'Public')
BUILD_NO = os.environ['BUILD_NO']


def token():
    now = int(time.time())
    return jwt.encode({'iss': os.environ['ASC_ISSUER_ID'], 'iat': now, 'exp': now + 1100, 'aud': 'appstoreconnect-v1'},
                      os.environ['ASC_KEY_P8'], algorithm='ES256', headers={'kid': os.environ['ASC_KEY_ID'], 'typ': 'JWT'})


def call(method, path, body=None):
    req = urllib.request.Request(API + path, method=method, data=json.dumps(body).encode() if body else None,
                                 headers={'Authorization': 'Bearer ' + token(), 'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            raw = r.read()
            return r.status, (json.loads(raw) if raw else {})
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read() or b'{}')


def warn(msg):
    print(f'::warning::{msg}')
    sys.exit(0)


# 1) збірка з'являється в API за кілька хвилин після altool; обробка — до ~30 хв
build = None
for _ in range(90):  # до 45 хв
    st, d = call('GET', f'/builds?filter[app]={APP_ID}&filter[version]={BUILD_NO}&limit=1')
    items = (d.get('data') or []) if st == 200 else []
    if items:
        build = items[0]
        state = build['attributes'].get('processingState')
        print('build', BUILD_NO, state)
        if state == 'VALID':
            break
        if state in ('FAILED', 'INVALID'):
            warn(f'Збірка {BUILD_NO}: {state} — у групу не додано')
    time.sleep(30)
else:
    warn(f'Збірка {BUILD_NO} не оброблена за 45 хв — додайте в групу {GROUP} вручну')

# 2) група
st, d = call('GET', f'/betaGroups?filter[app]={APP_ID}&filter[name]={GROUP}&limit=5')
groups = [g for g in (d.get('data') or []) if g['attributes'].get('name') == GROUP]
if not groups:
    warn(f'Групи {GROUP} не знайдено ({st})')
gid = groups[0]['id']

# 3) додати збірку в групу
st, d = call('POST', f'/betaGroups/{gid}/relationships/builds', {'data': [{'type': 'builds', 'id': build['id']}]})
if st not in (200, 204):
    warn(f'Не вдалося додати збірку в {GROUP}: {st} {json.dumps(d)[:300]}')
print(f'Збірку {BUILD_NO} додано в групу {GROUP}')

# 4) бета-перевірка (для зовнішньої групи); 409 — вже подано або не потрібно
st, d = call('POST', '/betaAppReviewSubmissions', {'data': {'type': 'betaAppReviewSubmissions',
             'relationships': {'build': {'data': {'type': 'builds', 'id': build['id']}}}}})
print('beta review submission:', st, '' if st in (200, 201) else json.dumps(d)[:300])
