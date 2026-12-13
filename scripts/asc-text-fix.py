#!/usr/bin/env python3
"""Точкові заміни тексту в App Store Connect через API (аудит 13.12: власнику не переписувати опис 8 мовами вручну).

Для версії застосунку, що готується до подання (APP_VERSION, за замовчуванням 1.0): опис і рекламний текст кожної мови
та нотатки для рецензента (App Review Information). Замінює лише точні фрагменти з scripts/asc-text-fix.json
(«старе» → «нове»); чого немає — пропускає. Запуск: Actions → «ASC text» → Run workflow (.github/workflows/asc-text.yml).
"""
import json, os, sys, time, urllib.error, urllib.request

import jwt  # pyjwt[crypto]

API = 'https://api.appstoreconnect.apple.com/v1'
APP_ID = os.environ.get('APP_ID', '6846474987')
VERSION = os.environ.get('APP_VERSION', '1.0')
REPL = json.load(open(os.path.join(os.path.dirname(__file__), 'asc-text-fix.json')))['replace']
DRY = os.environ.get('DRY_RUN') == '1'


def token():
    now = int(time.time())
    return jwt.encode({'iss': os.environ['ASC_ISSUER_ID'], 'iat': now, 'exp': now + 1100, 'aud': 'appstoreconnect-v1'},
                      os.environ['ASC_KEY_P8'], algorithm='ES256', headers={'kid': os.environ['ASC_KEY_ID'], 'typ': 'JWT'})


def call(method, path, body=None):
    req = urllib.request.Request(path if path.startswith('http') else API + path, method=method,
                                 data=json.dumps(body).encode() if body else None,
                                 headers={'Authorization': 'Bearer ' + token(), 'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            raw = r.read()
            return r.status, (json.loads(raw) if raw else {})
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read() or b'{}')


def fix(text):
    out, n = text or '', 0
    for a, b in REPL.items():
        if a in out:
            out, n = out.replace(a, b), n + 1
    return out, n


st, d = call('GET', f'/apps/{APP_ID}/appStoreVersions?filter[versionString]={VERSION}&filter[platform]=IOS&limit=5')
vers = d.get('data') or []
if not vers:
    sys.exit(f'Версію {VERSION} не знайдено ({st}): {json.dumps(d)[:300]}')
ver = vers[0]
print('version', VERSION, ver['attributes'].get('appStoreState') or ver['attributes'].get('appVersionState'))

total = 0
st, d = call('GET', f"/appStoreVersions/{ver['id']}/appStoreVersionLocalizations?limit=50")
for loc in d.get('data') or []:
    attrs, patch = loc['attributes'], {}
    for field in ('description', 'promotionalText'):
        new, n = fix(attrs.get(field))
        if n:
            patch[field] = new
            total += n
    if patch:
        print(loc['attributes']['locale'], 'змінюю', list(patch))
        if not DRY:
            st2, d2 = call('PATCH', f"/appStoreVersionLocalizations/{loc['id']}", {'data': {'type': 'appStoreVersionLocalizations', 'id': loc['id'], 'attributes': patch}})
            if st2 != 200:
                sys.exit(f"{loc['attributes']['locale']}: {st2} {json.dumps(d2)[:300]}")
    else:
        print(loc['attributes']['locale'], 'без змін')

st, d = call('GET', f"/appStoreVersions/{ver['id']}/appStoreReviewDetail")
rd = d.get('data')
if rd:
    new, n = fix(rd['attributes'].get('notes'))
    if n:
        total += n
        print('review notes: змінюю')
        if not DRY:
            st2, d2 = call('PATCH', f"/appStoreReviewDetails/{rd['id']}", {'data': {'type': 'appStoreReviewDetails', 'id': rd['id'], 'attributes': {'notes': new}}})
            if st2 != 200:
                sys.exit(f'review notes: {st2} {json.dumps(d2)[:300]}')
    else:
        print('review notes: без змін')
print('замін:', total, '(пробний запуск)' if DRY else '')
