#!/usr/bin/env python3
"""Зразки голосів і тонів вчителя (Налаштування → Вчитель): Gemini TTS через функцію tts → audio/voices, audio/tones (.m4a).
Запуск: SPEAKAVO_JWT=<токен учня> python3 scripts/voice-samples.py  (пропускає готові файли; потрібен ffmpeg)."""
import json, os, subprocess, sys, tempfile, urllib.request
URL = 'https://uxqdklwnxdtyifksphoz.supabase.co/functions/v1/tts'
KEY = 'sb_publishable_whFEQwtTif6542v-nDGEdg_nPPEqbpc'
VOICES = ['Kore', 'Aoede', 'Leda', 'Zephyr', 'Puck', 'Charon', 'Orus', 'Fenrir']
VOICE_TEXT = "Hi! I'm your English teacher. Let's practise together — you can do it!"
# стильові вказівки («Say warmly: …») Gemini TTS читає вголос (перевірено 2026-12-14) — тон передає сам текст.
# та сама помилка учня («I goed to the shop yesterday») — відповідь у кожному тоні; js/pages/settings.js TONE_SAMPLE — ті самі тексти
TONES = {
  'demanding': ('Say in a friendly but firm, demanding teacher tone', 'Almost! It\'s "went", not "goed". Say the whole sentence again.'),
  'patient': ('Say in a warm, gentle, patient and encouraging tone', 'Nice try! The past of "go" is "went": I went to the shop. You\'re doing great.'),
  'strict': ('Say in a strict, dry, very concise tone', '"Went". Again.'),
  'humor': ('Say playfully, with a smile and light humour', '"Goed"? Your shop trip sounds creative! It\'s "went". Try again!'),
}
ROOT = os.path.join(os.path.dirname(__file__), '..', 'audio')
def get(text, voice, out):
  if os.path.exists(out): return
  req = urllib.request.Request(URL, json.dumps({'text': text, 'voice': voice}).encode(), {
    'apikey': KEY, 'Authorization': 'Bearer ' + os.environ['SPEAKAVO_JWT'], 'Content-Type': 'application/json'})
  wav = urllib.request.urlopen(req, timeout=120).read()
  with tempfile.NamedTemporaryFile(suffix='.wav') as f:
    f.write(wav); f.flush()
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', f.name, '-ac', '1', '-c:a', 'aac', '-b:a', '48k',
                    '-metadata', 'comment=AI-generated voice sample (Gemini TTS)', out], check=True)
  print(out)
for v in VOICES: get(VOICE_TEXT, v, f'{ROOT}/voices/{v}.m4a')
for k, (style, line) in TONES.items():
  for v in VOICES: get(line, v, f'{ROOT}/tones/{k}-{v}.m4a')
