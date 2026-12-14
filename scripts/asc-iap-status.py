#!/usr/bin/env python3
"""Діагностика покупок у App Store Connect (лише читання): ID і стан кожної підписки й разової покупки,
ціни, локалізації, знімок для рецензії. Запуск — .github/workflows/asc-iap.yml (ubuntu).
Привід (2026-12-14): у TestFlight «Ціни не завантажились» — StoreKit не віддав жодного продукту."""
import json, os, time, urllib.error, urllib.request
import jwt  # pyjwt[crypto]

API = 'https://api.appstoreconnect.apple.com'
APP_ID = os.environ.get('APP_ID', '6846474987')


def token():
    now = int(time.time())
    return jwt.encode({'iss': os.environ['ASC_ISSUER_ID'], 'iat': now, 'exp': now + 1100, 'aud': 'appstoreconnect-v1'},
                      os.environ['ASC_KEY_P8'], algorithm='ES256', headers={'kid': os.environ['ASC_KEY_ID'], 'typ': 'JWT'})


def get(path):
    req = urllib.request.Request(API + path, headers={'Authorization': 'Bearer ' + token()})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return r.status, json.loads(r.read() or b'{}')
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read() or b'{}')


def count(path):
    st, d = get(path)
    return len(d.get('data') or []) if st == 200 else f'HTTP {st}'


st, d = get(f'/v1/apps/{APP_ID}/subscriptionGroups?include=subscriptions&limit=50')
print('subscriptionGroups', st)
for g in d.get('data') or []:
    print('GROUP', g['attributes'].get('referenceName'), g['id'])
for s in d.get('included') or []:
    if s['type'] != 'subscriptions':
        continue
    a = s['attributes']
    print('SUB', a.get('productId'), '|', a.get('state'), '|', a.get('subscriptionPeriod'), '| name', a.get('name'),
          '| loc', count(f"/v1/subscriptions/{s['id']}/subscriptionLocalizations"),
          '| prices', count(f"/v1/subscriptions/{s['id']}/prices?limit=200"),
          '| availability', get(f"/v1/subscriptions/{s['id']}/subscriptionAvailability")[0],
          '| review screenshot', get(f"/v1/subscriptions/{s['id']}/appStoreReviewScreenshot")[0])

st, d = get(f'/v1/apps/{APP_ID}/inAppPurchasesV2?limit=50')
print('inAppPurchasesV2', st)
for p in d.get('data') or []:
    a = p['attributes']
    print('IAP', a.get('productId'), '|', a.get('state'), '|', a.get('inAppPurchaseType'), '| name', a.get('name'))

st, d = get(f'/v1/apps/{APP_ID}/subscriptionGroups?include=subscriptionGroupLocalizations')
for x in d.get('included') or []:
    print('GROUP LOC', x['attributes'].get('locale'), x['attributes'].get('state'))
