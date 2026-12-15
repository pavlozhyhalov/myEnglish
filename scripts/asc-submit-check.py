#!/usr/bin/env python3
"""Додає версію застосунку в чернетку подачі (reviewSubmission) і друкує точну відповідь Apple.
На перевірку НЕ подає (Submit for Review — власник у панелі). Запуск — .github/workflows/asc-submit.yml.
Привід (2026-12-15): у панелі «Add for Review → Draft Submission» мовчки не додає версію 1.0 —
Apple: у 6 мовах опису бракує privacyPolicyUrl; скрипт вписує його, де порожньо."""
import json, os, time, urllib.error, urllib.request
import jwt  # pyjwt[crypto]

API = 'https://api.appstoreconnect.apple.com'
APP_ID = os.environ.get('APP_ID', '6846474987')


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


st, d = call('GET', f'/v1/apps/{APP_ID}/appStoreVersions?filter[platform]=IOS&include=build&limit=5')
print('versions', st)
ver = None
for v in d.get('data') or []:
    a = v['attributes']
    print('VERSION', v['id'], a.get('versionString'), a.get('appStoreState'), a.get('appVersionState'))
    if a.get('appStoreState') in ('PREPARE_FOR_SUBMISSION', 'DEVELOPER_REJECTED', 'REJECTED', 'METADATA_REJECTED'):
        ver = v['id']
for b in d.get('included') or []:
    print('BUILD', b['attributes'].get('version'), b['attributes'].get('processingState'))

st, d = call('GET', f'/v1/apps/{APP_ID}/reviewSubmissions?filter[platform]=IOS&include=items&limit=10')
print('reviewSubmissions', st)
sub = None
for s in d.get('data') or []:
    print('SUBMISSION', s['id'], s['attributes'].get('state'), s['attributes'].get('platform'))
    if s['attributes'].get('state') == 'READY_FOR_REVIEW':
        sub = s['id']
for it in d.get('included') or []:
    rel = {k: (v.get('data') or {}).get('type') for k, v in (it.get('relationships') or {}).items() if isinstance(v.get('data'), dict)}
    print('ITEM', it['id'], it['attributes'].get('state'), rel)

PRIVACY = 'https://speakavo.com/#/about/privacy'  # docs/appstore/connect.md
st, d = call('GET', f'/v1/apps/{APP_ID}/appInfos?include=appInfoLocalizations&limit=5')
for loc in d.get('included') or []:
    if loc['type'] == 'appInfoLocalizations' and not loc['attributes'].get('privacyPolicyUrl'):
        st2, _ = call('PATCH', f"/v1/appInfoLocalizations/{loc['id']}", {'data': {'type': 'appInfoLocalizations', 'id': loc['id'],
                                                                                 'attributes': {'privacyPolicyUrl': PRIVACY}}})
        print('PRIVACY URL', loc['attributes'].get('locale'), st2)

if ver and sub:
    st, d = call('POST', '/v1/reviewSubmissionItems', {'data': {'type': 'reviewSubmissionItems', 'relationships': {
        'reviewSubmission': {'data': {'type': 'reviewSubmissions', 'id': sub}},
        'appStoreVersion': {'data': {'type': 'appStoreVersions', 'id': ver}}}}})
    print('ADD VERSION', st)
    print(json.dumps(d, indent=1, ensure_ascii=False)[:6000])
else:
    print('no version or submission', ver, sub)
