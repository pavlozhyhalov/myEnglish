#!/usr/bin/env python3
"""Увімкнути «Sign in with Apple» для App ID com.speakavo.app (2026-12-18, вхід через Apple).

Запускає .github/workflows/ios.yml перед архівом: без можливості в App ID профіль App Store не дасть право
com.apple.developer.applesignin. Повторний запуск нічого не змінює. Збій — лише попередження (експорт з
-allowProvisioningUpdates теж уміє ввімкнути можливість).
Змінні: ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_P8 (секрети), BUNDLE (за замовчуванням com.speakavo.app).
"""
import json, os, sys, time, urllib.error, urllib.request

import jwt  # pyjwt[crypto]

API = 'https://api.appstoreconnect.apple.com/v1'
BUNDLE = os.environ.get('BUNDLE', 'com.speakavo.app')


def token():
    now = int(time.time())
    return jwt.encode({'iss': os.environ['ASC_ISSUER_ID'], 'iat': now, 'exp': now + 1100, 'aud': 'appstoreconnect-v1'},
                      os.environ['ASC_KEY_P8'], algorithm='ES256', headers={'kid': os.environ['ASC_KEY_ID'], 'typ': 'JWT'})


def call(method, path, body=None):
    req = urllib.request.Request(API + path, method=method, data=json.dumps(body).encode() if body else None,
                                 headers={'Authorization': 'Bearer ' + token(), 'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return r.status, json.loads(r.read() or b'{}')
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read() or b'{}')


st, d = call('GET', f'/bundleIds?filter[identifier]={BUNDLE}&include=bundleIdCapabilities&limit=5')
ids = [b for b in d.get('data', []) if b['attributes'].get('identifier') == BUNDLE]
if st != 200 or not ids:
    print(f'::warning::App ID {BUNDLE} не знайдено ({st})'); sys.exit(0)
bid = ids[0]['id']
caps = [c['attributes'].get('capabilityType') for c in d.get('included', []) if c['type'] == 'bundleIdCapabilities']
print('можливості:', caps)
if 'APPLE_ID_AUTH' in caps:
    print('Sign in with Apple уже ввімкнено'); sys.exit(0)
st, d = call('POST', '/bundleIdCapabilities', {'data': {'type': 'bundleIdCapabilities', 'attributes': {
    'capabilityType': 'APPLE_ID_AUTH',
    'settings': [{'key': 'APPLE_ID_AUTH_APP_CONSENT', 'options': [{'key': 'PRIMARY_APP_CONSENT'}]}]},
    'relationships': {'bundleId': {'data': {'type': 'bundleIds', 'id': bid}}}}})
print('увімкнено' if st in (200, 201) else f'::warning::не вдалося ввімкнути Sign in with Apple ({st}): {json.dumps(d)[:400]}')
