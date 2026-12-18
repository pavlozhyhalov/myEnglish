#!/usr/bin/env python3
"""Шаблони листів Supabase Auth 8 мовами (2026-11-29). Мова — user_metadata.lang (js/supa.js syncUserLang).
Запуск: python3 scripts/email-templates.py → docs/owner/email-templates/*.html і subjects.txt.
Вставляє власник: Supabase → Authentication → Emails → Templates (тема — subjects.txt, тіло — файл .html)."""
import os, html
OUT = os.path.join(os.path.dirname(__file__), '..', 'docs', 'owner', 'email-templates')
LANGS = ['uk', 'ru', 'pl', 'es', 'pt', 'tr', 'de', 'en']   # en — запасна (немає мови)
Q = {'uk': 'Питання? Напишіть', 'ru': 'Вопросы? Напишите', 'pl': 'Pytania? Napisz', 'es': '¿Preguntas? Escribe a', 'pt': 'Dúvidas? Escreva para', 'tr': 'Sorunuz mu var? Yazın:', 'en': 'Questions? Write to', 'de': 'Fragen? Schreib an'}
T = {
 'recovery': {
  'uk': ('Speakavo: новий пароль', 'Новий пароль', 'Ми отримали запит на зміну пароля. Натисніть кнопку й задайте новий пароль. Посилання діє 1 годину.', 'Задати новий пароль', 'Якщо ви цього не просили, просто проігноруйте лист — пароль не зміниться.'),
  'ru': ('Speakavo: новый пароль', 'Новый пароль', 'Мы получили запрос на смену пароля. Нажмите кнопку и задайте новый пароль. Ссылка действует 1 час.', 'Задать новый пароль', 'Если вы этого не просили, просто проигнорируйте письмо — пароль не изменится.'),
  'pl': ('Speakavo: nowe hasło', 'Nowe hasło', 'Otrzymaliśmy prośbę o zmianę hasła. Kliknij przycisk i ustaw nowe hasło. Link jest ważny 1 godzinę.', 'Ustaw nowe hasło', 'Jeśli to nie ty, po prostu zignoruj tę wiadomość — hasło się nie zmieni.'),
  'es': ('Speakavo: nueva contraseña', 'Nueva contraseña', 'Recibimos una solicitud para cambiar tu contraseña. Pulsa el botón y elige una nueva. El enlace es válido 1 hora.', 'Crear nueva contraseña', 'Si no lo has pedido tú, ignora este correo: tu contraseña no cambiará.'),
  'pt': ('Speakavo: nova senha', 'Nova senha', 'Recebemos um pedido para trocar sua senha. Toque no botão e crie uma nova. O link vale por 1 hora.', 'Criar nova senha', 'Se não foi você, ignore este e-mail — sua senha não vai mudar.'),
  'tr': ('Speakavo: yeni şifre', 'Yeni şifre', 'Şifrenizi değiştirme isteği aldık. Düğmeye basın ve yeni bir şifre belirleyin. Bağlantı 1 saat geçerlidir.', 'Yeni şifre belirle', 'Bu isteği siz yapmadıysanız bu e-postayı yok sayın — şifreniz değişmez.'),
  'de': ('Speakavo: neues Passwort', 'Neues Passwort', 'Wir haben eine Anfrage zum Ändern deines Passworts erhalten. Tippe auf die Schaltfläche und wähle ein neues. Der Link ist 1 Stunde gültig.', 'Neues Passwort festlegen', 'Wenn du das nicht angefordert hast, ignoriere diese E-Mail einfach — dein Passwort bleibt unverändert.'),
  'en': ('Speakavo: new password', 'New password', 'We received a request to change your password. Tap the button and choose a new one. The link is valid for 1 hour.', 'Set a new password', 'If you didn’t ask for this, just ignore this email — your password won’t change.'),
 },
 'confirmation': {
  'uk': ('Speakavo: підтвердьте email', 'Підтвердьте email', 'Щоб завершити реєстрацію в Speakavo, підтвердьте, що ця адреса ваша.', 'Підтвердити email', 'Якщо ви не реєструвались у Speakavo, просто проігноруйте лист.'),
  'ru': ('Speakavo: подтвердите email', 'Подтвердите email', 'Чтобы завершить регистрацию в Speakavo, подтвердите, что этот адрес ваш.', 'Подтвердить email', 'Если вы не регистрировались в Speakavo, просто проигнорируйте письмо.'),
  'pl': ('Speakavo: potwierdź e-mail', 'Potwierdź e-mail', 'Aby dokończyć rejestrację w Speakavo, potwierdź, że to twój adres.', 'Potwierdź e-mail', 'Jeśli nie rejestrowałeś(-aś) się w Speakavo, zignoruj tę wiadomość.'),
  'es': ('Speakavo: confirma tu correo', 'Confirma tu correo', 'Para terminar el registro en Speakavo, confirma que esta dirección es tuya.', 'Confirmar correo', 'Si no te has registrado en Speakavo, ignora este correo.'),
  'pt': ('Speakavo: confirme seu e-mail', 'Confirme seu e-mail', 'Para concluir o cadastro no Speakavo, confirme que este endereço é seu.', 'Confirmar e-mail', 'Se você não se cadastrou no Speakavo, ignore este e-mail.'),
  'tr': ('Speakavo: e-postanızı onaylayın', 'E-postanızı onaylayın', 'Speakavo kaydını tamamlamak için bu adresin size ait olduğunu onaylayın.', 'E-postayı onayla', 'Speakavo’ya kaydolmadıysanız bu e-postayı yok sayın.'),
  'de': ('Speakavo: bestätige deine E-Mail', 'Bestätige deine E-Mail', 'Um die Registrierung bei Speakavo abzuschließen, bestätige, dass diese Adresse dir gehört.', 'E-Mail bestätigen', 'Wenn du dich nicht bei Speakavo registriert hast, ignoriere diese E-Mail einfach.'),
  'en': ('Speakavo: confirm your email', 'Confirm your email', 'To finish signing up for Speakavo, confirm that this address is yours.', 'Confirm email', 'If you didn’t sign up for Speakavo, just ignore this email.'),
 },
 'email_change': {
  'uk': ('Speakavo: підтвердьте нову адресу', 'Нова адреса email', 'Ви змінюєте email акаунта Speakavo на {{ .NewEmail }}. Підтвердьте, що ця адреса ваша.', 'Підтвердити адресу', 'Якщо ви цього не робили, проігноруйте лист і напишіть нам.'),
  'ru': ('Speakavo: подтвердите новый адрес', 'Новый адрес email', 'Вы меняете email аккаунта Speakavo на {{ .NewEmail }}. Подтвердите, что этот адрес ваш.', 'Подтвердить адрес', 'Если это были не вы, проигнорируйте письмо и напишите нам.'),
  'pl': ('Speakavo: potwierdź nowy adres', 'Nowy adres e-mail', 'Zmieniasz e-mail konta Speakavo na {{ .NewEmail }}. Potwierdź, że to twój adres.', 'Potwierdź adres', 'Jeśli to nie ty, zignoruj tę wiadomość i napisz do nas.'),
  'es': ('Speakavo: confirma la nueva dirección', 'Nueva dirección de correo', 'Estás cambiando el correo de tu cuenta de Speakavo a {{ .NewEmail }}. Confirma que esta dirección es tuya.', 'Confirmar dirección', 'Si no fuiste tú, ignora este correo y escríbenos.'),
  'pt': ('Speakavo: confirme o novo endereço', 'Novo endereço de e-mail', 'Você está trocando o e-mail da sua conta Speakavo para {{ .NewEmail }}. Confirme que este endereço é seu.', 'Confirmar endereço', 'Se não foi você, ignore este e-mail e fale com a gente.'),
  'tr': ('Speakavo: yeni adresi onaylayın', 'Yeni e-posta adresi', 'Speakavo hesabınızın e-postasını {{ .NewEmail }} olarak değiştiriyorsunuz. Bu adresin size ait olduğunu onaylayın.', 'Adresi onayla', 'Bunu siz yapmadıysanız bu e-postayı yok sayın ve bize yazın.'),
  'de': ('Speakavo: bestätige die neue Adresse', 'Neue E-Mail-Adresse', 'Du änderst die E-Mail deines Speakavo-Kontos zu {{ .NewEmail }}. Bestätige, dass diese Adresse dir gehört.', 'Adresse bestätigen', 'Wenn du das nicht warst, ignoriere diese E-Mail und schreib uns.'),
  'en': ('Speakavo: confirm your new email', 'New email address', 'You are changing your Speakavo account email to {{ .NewEmail }}. Confirm that this address is yours.', 'Confirm address', 'If this wasn’t you, ignore this email and write to us.'),
 },
}
LANGVAR = '{{ $l := "en" }}{{ with .Data }}{{ with .lang }}{{ $l = . }}{{ end }}{{ end }}'
def switch(fn):
    parts = []
    for i, L in enumerate([x for x in LANGS if x != 'en']):
        parts.append(('{{ if' if i == 0 else '{{ else if') + f' eq $l "{L}" }}}}' + fn(L))
    parts.append('{{ else }}' + fn('en') + '{{ end }}')
    return ''.join(parts)
def body(kind):
    d = T[kind]
    def one(L):
        _, h1, p, btn, ign = d[L]
        e = lambda s: html.escape(s, quote=False).replace('{{ .NewEmail }}', '<b>{{ .NewEmail }}</b>')
        return (f'<h1 style="font-size:22px;margin:0 0 14px;color:#0F1A2E">{e(h1)}</h1>'
                f'<p style="font-size:16px;line-height:1.5;margin:0 0 22px;color:#2A3449">{e(p)}</p>'
                f'<p style="margin:0 0 26px"><a href="{{{{ .ConfirmationURL }}}}" style="display:inline-block;background:#1E40AF;color:#ffffff;text-decoration:none;font-weight:600;font-size:16px;padding:13px 22px;border-radius:12px">{e(btn)}</a></p>'
                f'<p style="font-size:14px;line-height:1.5;margin:0 0 22px;color:#55617A">{e(ign)}</p>'
                f'<p style="font-size:13px;margin:0;color:#55617A">{e(Q[L])} <a href="mailto:support@speakavo.com" style="color:#1E40AF">support@speakavo.com</a></p>')
    return (LANGVAR + '<div style="font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;background:#F1F4F9;padding:24px 12px">'
            '<div style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:16px;padding:28px 24px">'
            '<p style="margin:0 0 20px;font-size:20px;font-weight:700;color:#1E40AF">Speakavo</p>'
            + switch(one) +
            '</div><p style="text-align:center;font-size:12px;color:#8A93A6;margin:14px 0 0">speakavo.com</p></div>\n')
def subject(kind):
    # Supabase: тема ≤ 255 символів. Відправник і так «Speakavo», тож у темі — лише суть; мови за пріоритетом,
    # скільки влізе (решта — англійською; тіло листа однаково мовою учня).
    # capitalize() зменшує решту літер — для tr (İ) і de (іменники з великої) лише перша літера
    t = lambda L: T[kind][L][0].split(': ', 1)[1].capitalize() if L not in ('tr', 'de') else T[kind][L][0].split(': ', 1)[1][:1].upper() + T[kind][L][0].split(': ', 1)[1][1:]
    def build(ls):
        out = '{{$l:=.Data.lang}}'
        for i, L in enumerate(ls):
            out += ('{{if' if i == 0 else '{{else if') + f' eq $l "{L}"}}}}' + t(L)
        return out + '{{else}}' + t('en') + '{{end}}'
    ls = []
    for L in ['uk', 'ru', 'pl', 'es', 'pt', 'de', 'tr']:   # de раніше tr: Туреччина — після KVKK (18.12)
        if len(build(ls + [L])) <= 255: ls.append(L)
    SUBJ_LANGS[kind] = ls
    return build(ls)
SUBJ_LANGS = {}
os.makedirs(OUT, exist_ok=True)
names = {'recovery': 'Reset password', 'confirmation': 'Confirm signup', 'email_change': 'Change email address'}
with open(os.path.join(OUT, 'subjects.txt'), 'w', encoding='utf-8') as f:
    for k in T:
        open(os.path.join(OUT, f'{k}.html'), 'w', encoding='utf-8').write(body(k))
        f.write(f'# {names[k]}\n{subject(k)}\n\n')
        open(os.path.join(OUT, f'{k}.subject.txt'), 'w', encoding='utf-8').write(subject(k))
print('ok', SUBJ_LANGS)
