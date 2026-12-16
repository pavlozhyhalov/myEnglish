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

# після випуску (2026-12-17): стан версій, країни застосунку й підписок, вступні пропозиції
st, d = get(f'/v1/apps/{APP_ID}/appStoreVersions?limit=5')
for v in d.get('data') or []:
    a = v['attributes']
    print('VERSION', a.get('versionString'), '|', a.get('appStoreState'), '|', a.get('appVersionState'), '|', a.get('releaseType'), '| created', a.get('createdDate'))
st, d = get(f'/v2/appAvailabilities/{APP_ID}?include=territoryAvailabilities&limit[territoryAvailabilities]=200')
if st != 200:
    st, d = get(f'/v1/apps/{APP_ID}/appAvailabilityV2?include=territoryAvailabilities&limit[territoryAvailabilities]=200')
terr = d.get('included') or []
by = {}
for t in terr:
    a = t['attributes']; k = (a.get('available'), a.get('contentStatuses') and ','.join(a['contentStatuses']))
    by.setdefault(k, []).append((t.get('relationships', {}).get('territory', {}).get('data') or {}).get('id') or t['id'][-8:])
print('APP AVAILABILITY HTTP', st)
for k, v in by.items():
    print('  ', k, len(v), ' '.join(sorted(map(str, v)))[:900])
st, d = get(f'/v1/apps/{APP_ID}/subscriptionGroups?include=subscriptions&limit=50')
for s in d.get('included') or []:
    if s['type'] != 'subscriptions':
        continue
    pid = s['attributes'].get('productId')
    st2, av = get(f"/v1/subscriptions/{s['id']}/subscriptionAvailability?include=availableTerritories&limit[availableTerritories]=200")
    n = len([x for x in (av.get('included') or []) if x['type'] == 'territories'])
    st3, io = get(f"/v1/subscriptions/{s['id']}/introductoryOffers?limit=200")
    modes = {}
    for o in io.get('data') or []:
        k = (o['attributes'].get('offerMode'), o['attributes'].get('duration'))
        modes[k] = modes.get(k, 0) + 1
    print('SUB AVAIL', pid, '| territories', n if st2 == 200 else f'HTTP {st2}', '| newTerritories', (av.get('data') or {}).get('attributes', {}).get('availableInNewTerritories'), '| intro', modes if st3 == 200 else f'HTTP {st3}')
