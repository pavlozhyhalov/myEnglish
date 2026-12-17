// Шаблони листів розсилки 7 мовами (docs/launch/email-plan.md): HTML (600 px, стиль застосунку, темна тема поштових клієнтів) + текстова версія.
// Мова — settings.lang учня. Без особистого з розмов: лише ім'я для звертання, числа занять і назва теми. Ліміти AI не згадуються.
// Тексти: українська — база; ru — для російськомовних українців і всіх, крім Росії (scripts/i18n-guide.md).
import type { UiLang } from '../_shared/prompts.ts';
import type { MailKind as Kind } from './logic.ts';

export const SITE = 'https://speakavo.com/';
export const FROM = { email: 'hello@speakavo.com', name: 'Speakavo' };
export const REPLY_TO = { email: 'support@speakavo.com', name: 'Speakavo' };

type T = { s: string; p: string; h: string; b: string[]; l?: string[]; c: string };
type Common = {
  hi: string; hiName: string; whyMkt: string; whySrv: string; unsub: string; manage: string;
  st: { min: string; days: string; words: string; fixed: string; level: string }; noTopic: string; dueLine: string; dueNone: string;
};

// {name} {min} {days} {words} {fixed} {due} {level} {next} {topic} {month}
const C: Record<UiLang, Common> = {
  uk: { hi: 'Вітаємо!', hiName: 'Вітаємо, {name}!', whyMkt: 'Ви отримали цей лист, бо дозволили листи про навчання в Speakavo.', whySrv: 'Це службовий лист про ваш акаунт Speakavo.',
    unsub: 'Відписатися', manage: 'Налаштування листів', st: { min: 'Хвилини занять', days: 'Дні занять', words: 'Нові слова', fixed: 'Виправлені помилки', level: 'Рівень' },
    noTopic: 'Поговоримо англійською?', dueLine: 'Слів на повторення: {due}.', dueNone: 'Почніть з п\'яти хвилин — далі піде легше.' },
  en: { hi: 'Hi there!', hiName: 'Hi {name}!', whyMkt: 'You are receiving this email because you allowed learning emails from Speakavo.', whySrv: 'This is a service email about your Speakavo account.',
    unsub: 'Unsubscribe', manage: 'Email settings', st: { min: 'Minutes of practice', days: 'Days of practice', words: 'New words', fixed: 'Mistakes fixed', level: 'Level' },
    noTopic: 'Shall we talk in English?', dueLine: 'Words waiting for review: {due}.', dueNone: 'Start with five minutes — the rest gets easier.' },
  de: { hi: 'Hallo!', hiName: 'Hallo {name}!', whyMkt: 'Du erhältst diese E-Mail, weil du Lern-E-Mails von Speakavo erlaubt hast.', whySrv: 'Dies ist eine Service-E-Mail zu deinem Speakavo-Konto.',
    unsub: 'Abmelden', manage: 'E-Mail-Einstellungen', st: { min: 'Lernminuten', days: 'Lerntage', words: 'Neue Wörter', fixed: 'Korrigierte Fehler', level: 'Niveau' },
    noTopic: 'Wollen wir Englisch sprechen?', dueLine: 'Wörter zur Wiederholung: {due}.', dueNone: 'Fang mit fünf Minuten an — danach wird es leichter.' },
  es: { hi: '¡Hola!', hiName: '¡Hola, {name}!', whyMkt: 'Recibes este correo porque aceptaste recibir correos de aprendizaje de Speakavo.', whySrv: 'Este es un correo de servicio sobre tu cuenta de Speakavo.',
    unsub: 'Darme de baja', manage: 'Ajustes de correo', st: { min: 'Minutos de práctica', days: 'Días de práctica', words: 'Palabras nuevas', fixed: 'Errores corregidos', level: 'Nivel' },
    noTopic: '¿Hablamos en inglés?', dueLine: 'Palabras por repasar: {due}.', dueNone: 'Empieza con cinco minutos: lo demás será más fácil.' },
  pt: { hi: 'Olá!', hiName: 'Olá, {name}!', whyMkt: 'Você recebeu este e-mail porque permitiu e-mails de aprendizado do Speakavo.', whySrv: 'Este é um e-mail de serviço sobre sua conta Speakavo.',
    unsub: 'Cancelar inscrição', manage: 'Configurações de e-mail', st: { min: 'Minutos de prática', days: 'Dias de prática', words: 'Palavras novas', fixed: 'Erros corrigidos', level: 'Nível' },
    noTopic: 'Vamos conversar em inglês?', dueLine: 'Palavras para revisar: {due}.', dueNone: 'Comece com cinco minutos — o resto fica mais fácil.' },
  tr: { hi: 'Merhaba!', hiName: 'Merhaba {name}!', whyMkt: 'Bu e-postayı, Speakavo\'dan öğrenme e-postaları almayı kabul ettiğiniz için alıyorsunuz.', whySrv: 'Bu, Speakavo hesabınızla ilgili bir hizmet e-postasıdır.',
    unsub: 'Abonelikten çık', manage: 'E-posta ayarları', st: { min: 'Pratik dakikası', days: 'Pratik günü', words: 'Yeni kelime', fixed: 'Düzeltilen hata', level: 'Seviye' },
    noTopic: 'İngilizce konuşalım mı?', dueLine: 'Tekrar bekleyen kelime: {due}.', dueNone: 'Beş dakikayla başlayın — gerisi kolaylaşır.' },
  pl: { hi: 'Cześć!', hiName: 'Cześć, {name}!', whyMkt: 'Otrzymujesz tę wiadomość, bo zgodziłeś(-aś) się na e-maile o nauce w Speakavo.', whySrv: 'To wiadomość serwisowa dotycząca twojego konta Speakavo.',
    unsub: 'Wypisz się', manage: 'Ustawienia e-maili', st: { min: 'Minuty nauki', days: 'Dni nauki', words: 'Nowe słowa', fixed: 'Poprawione błędy', level: 'Poziom' },
    noTopic: 'Pogadamy po angielsku?', dueLine: 'Słowa do powtórki: {due}.', dueNone: 'Zacznij od pięciu minut — potem pójdzie łatwiej.' },
  ru: { hi: 'Здравствуйте!', hiName: 'Здравствуйте, {name}!', whyMkt: 'Вы получили это письмо, потому что разрешили письма об обучении в Speakavo.', whySrv: 'Это служебное письмо о вашем аккаунте Speakavo.',
    unsub: 'Отписаться', manage: 'Настройки писем', st: { min: 'Минуты занятий', days: 'Дни занятий', words: 'Новые слова', fixed: 'Исправленные ошибки', level: 'Уровень' },
    noTopic: 'Поговорим по-английски?', dueLine: 'Слов на повторение: {due}.', dueNone: 'Начните с пяти минут — дальше пойдёт легче.' },
};

const TX: Record<Kind, Record<UiLang, T>> = {
  welcome: {
    uk: { s: 'Ласкаво просимо до Speakavo', p: 'Три кроки, щоб почати говорити англійською', h: 'Ласкаво просимо!', b: ['Ви вже в Speakavo. Ось три кроки до першої розмови англійською:'],
      l: ['Визначте рівень — і навчання одразу буде під вас.', 'Відкрийте «Мій день» — план на сьогодні вже готовий.', 'Поговоріть із вчителем — голосом чи текстом, у своєму темпі.'], c: 'Почати' },
    en: { s: 'Welcome to Speakavo', p: 'Three steps to start speaking English', h: 'Welcome!', b: ['You\'re in. Here are three steps to your first conversation in English:'],
      l: ['Find your level — so lessons match you from day one.', 'Open “My day” — today\'s plan is ready.', 'Talk to the teacher — by voice or text, at your own pace.'], c: 'Get started' },
    de: { s: 'Willkommen bei Speakavo', p: 'Drei Schritte, um Englisch zu sprechen', h: 'Willkommen!', b: ['Du bist dabei. Hier sind drei Schritte zu deinem ersten Gespräch auf Englisch:'],
      l: ['Finde dein Niveau — dann passen die Lektionen vom ersten Tag an zu dir.', 'Öffne „Mein Tag“ — der Plan für heute ist fertig.', 'Sprich mit dem KI-Lehrer — per Stimme oder Text, in deinem Tempo.'], c: 'Loslegen' },
    es: { s: 'Te damos la bienvenida a Speakavo', p: 'Tres pasos para empezar a hablar inglés', h: '¡Bienvenido/a!', b: ['Ya estás en Speakavo. Estos son tres pasos para tu primera conversación en inglés:'],
      l: ['Descubre tu nivel: así las lecciones se adaptan a ti desde el primer día.', 'Abre «Mi día»: el plan de hoy ya está listo.', 'Habla con el profesor: por voz o por texto, a tu ritmo.'], c: 'Empezar' },
    pt: { s: 'Boas-vindas ao Speakavo', p: 'Três passos para começar a falar inglês', h: 'Boas-vindas!', b: ['Você já está no Speakavo. Veja três passos para a sua primeira conversa em inglês:'],
      l: ['Descubra seu nível — assim as aulas se ajustam a você desde o primeiro dia.', 'Abra “Meu dia” — o plano de hoje já está pronto.', 'Converse com o professor — por voz ou texto, no seu ritmo.'], c: 'Começar' },
    tr: { s: 'Speakavo\'ya hoş geldiniz', p: 'İngilizce konuşmaya başlamak için üç adım', h: 'Hoş geldiniz!', b: ['Artık Speakavo\'dasınız. İlk İngilizce sohbetinize üç adım kaldı:'],
      l: ['Seviyenizi belirleyin — dersler ilk günden size göre olsun.', '“Günüm”ü açın — bugünün planı hazır.', 'Öğretmenle konuşun — sesli ya da yazılı, kendi hızınızda.'], c: 'Başla' },
    pl: { s: 'Witamy w Speakavo', p: 'Trzy kroki, by zacząć mówić po angielsku', h: 'Witamy!', b: ['Jesteś już w Speakavo. Oto trzy kroki do pierwszej rozmowy po angielsku:'],
      l: ['Sprawdź swój poziom — nauka od razu będzie dopasowana do ciebie.', 'Otwórz „Mój dzień” — plan na dziś jest gotowy.', 'Porozmawiaj z nauczycielem — głosem lub tekstem, w swoim tempie.'], c: 'Zaczynam' },
    ru: { s: 'Добро пожаловать в Speakavo', p: 'Три шага, чтобы начать говорить по-английски', h: 'Добро пожаловать!', b: ['Вы уже в Speakavo. Вот три шага к первому разговору по-английски:'],
      l: ['Определите уровень — и обучение сразу будет под вас.', 'Откройте «Мой день» — план на сегодня уже готов.', 'Поговорите с учителем — голосом или текстом, в своём темпе.'], c: 'Начать' },
  },
  day1: {
    uk: { s: '5 хвилин голосом — і перша розмова позаду', p: 'Вчитель підлаштується під ваш рівень', h: 'Спробуйте першу розмову', b: ['Англійська найшвидше оживає в розмові. П\'ять хвилин голосом — і вчитель підлаштується під ваш рівень: говоритиме повільніше, підкаже слово, м\'яко виправить.', 'Помилятися можна — для цього вчитель і є.'], c: 'Почати розмову' },
    en: { s: '5 minutes of speaking — and your first conversation is done', p: 'The teacher adapts to your level', h: 'Try your first conversation', b: ['English comes alive fastest in conversation. Five minutes of speaking — and the teacher adapts to your level: speaks more slowly, suggests a word, corrects you gently.', 'Mistakes are fine — that\'s what the teacher is for.'], c: 'Start talking' },
    de: { s: '5 Minuten Sprechen — und dein erstes Gespräch ist geschafft', p: 'Der KI-Lehrer passt sich deinem Niveau an', h: 'Probier dein erstes Gespräch', b: ['Englisch wird am schnellsten im Gespräch lebendig. Fünf Minuten Sprechen — und der KI-Lehrer passt sich dir an: spricht langsamer, hilft mit einem Wort, korrigiert behutsam.', 'Fehler sind okay — genau dafür ist der KI-Lehrer da.'], c: 'Gespräch starten' },
    es: { s: '5 minutos hablando y tu primera conversación está hecha', p: 'El profesor se adapta a tu nivel', h: 'Prueba tu primera conversación', b: ['El inglés cobra vida más rápido en una conversación. Cinco minutos hablando y el profesor se adapta a tu nivel: habla más despacio, te sugiere palabras y te corrige con tacto.', 'Equivocarse está bien: para eso está el profesor.'], c: 'Empezar a hablar' },
    pt: { s: '5 minutos falando — e a primeira conversa está feita', p: 'O professor se adapta ao seu nível', h: 'Experimente sua primeira conversa', b: ['O inglês ganha vida mais rápido na conversa. Cinco minutos falando — e o professor se adapta ao seu nível: fala mais devagar, sugere palavras e corrige com cuidado.', 'Errar faz parte — o professor está aí para isso.'], c: 'Começar a conversar' },
    tr: { s: '5 dakika sesli pratik — ilk sohbetiniz tamam', p: 'Öğretmen seviyenize uyum sağlar', h: 'İlk sohbetinizi deneyin', b: ['İngilizce en hızlı sohbette canlanır. Beş dakika konuşun; öğretmen seviyenize uyum sağlar: daha yavaş konuşur, kelime önerir, nazikçe düzeltir.', 'Hata yapmak sorun değil — öğretmen bunun için var.'], c: 'Konuşmaya başla' },
    pl: { s: '5 minut mówienia — i pierwsza rozmowa za tobą', p: 'Nauczyciel dopasuje się do twojego poziomu', h: 'Spróbuj pierwszej rozmowy', b: ['Angielski najszybciej ożywa w rozmowie. Pięć minut mówienia — i nauczyciel dopasuje się do twojego poziomu: będzie mówić wolniej, podpowie słowo, delikatnie poprawi.', 'Błędy są w porządku — od tego jest nauczyciel.'], c: 'Zacznij rozmowę' },
    ru: { s: '5 минут голосом — и первый разговор позади', p: 'Учитель подстроится под ваш уровень', h: 'Попробуйте первый разговор', b: ['Английский быстрее всего оживает в разговоре. Пять минут голосом — и учитель подстроится под ваш уровень: будет говорить медленнее, подскажет слово, мягко поправит.', 'Ошибаться можно — для этого учитель и нужен.'], c: 'Начать разговор' },
  },
  day3: {
    uk: { s: '10 хвилин на день — і англійська стає звичкою', p: 'Як не втратити темп у перші дні', h: 'Звичка важливіша за марафон', b: ['Десять хвилин щодня дають більше, ніж година раз на тиждень: слова повторюються вчасно, і пам\'ять тримає їх надовго.', 'Увімкніть нагадування в застосунку — воно прийде в зручний для вас час.'], c: 'Заняття на 10 хвилин' },
    en: { s: '10 minutes a day — and English becomes a habit', p: 'How to keep your pace in the first days', h: 'A habit beats a marathon', b: ['Ten minutes every day give you more than an hour once a week: words come back right on time, and your memory keeps them for longer.', 'Turn on reminders in the app — they arrive at a time that suits you.'], c: '10-minute session' },
    de: { s: '10 Minuten am Tag — und Englisch wird zur Gewohnheit', p: 'So hältst du in den ersten Tagen dein Tempo', h: 'Gewohnheit schlägt Marathon', b: ['Zehn Minuten täglich bringen mehr als eine Stunde pro Woche: Wörter kommen genau rechtzeitig wieder, und dein Gedächtnis behält sie länger.', 'Schalte in der App Erinnerungen ein — sie kommen zu einer Zeit, die dir passt.'], c: '10-Minuten-Einheit' },
    es: { s: '10 minutos al día y el inglés se vuelve un hábito', p: 'Cómo no perder el ritmo los primeros días', h: 'Un hábito vale más que un maratón', b: ['Diez minutos al día rinden más que una hora a la semana: las palabras se repasan a tiempo y la memoria las guarda por más tiempo.', 'Activa los recordatorios en la app: llegarán a la hora que te venga bien.'], c: 'Sesión de 10 minutos' },
    pt: { s: '10 minutos por dia — e o inglês vira hábito', p: 'Como manter o ritmo nos primeiros dias', h: 'Hábito vale mais que maratona', b: ['Dez minutos todo dia rendem mais que uma hora por semana: as palavras voltam na hora certa e a memória as guarda por mais tempo.', 'Ative os lembretes no app — eles chegam no horário que for melhor para você.'], c: 'Sessão de 10 minutos' },
    tr: { s: 'Günde 10 dakika — İngilizce alışkanlık olur', p: 'İlk günlerde temponuzu nasıl korursunuz', h: 'Alışkanlık maratondan iyidir', b: ['Her gün on dakika, haftada bir saatten daha fazlasını verir: kelimeler tam zamanında tekrar edilir ve hafıza onları daha uzun süre tutar.', 'Uygulamada hatırlatıcıları açın — size uygun saatte gelir.'], c: '10 dakikalık ders' },
    pl: { s: '10 minut dziennie — i angielski staje się nawykiem', p: 'Jak nie stracić tempa w pierwszych dniach', h: 'Nawyk jest ważniejszy niż maraton', b: ['Dziesięć minut codziennie daje więcej niż godzina raz w tygodniu: słowa wracają w porę, a pamięć zatrzymuje je na dłużej.', 'Włącz przypomnienia w aplikacji — przyjdą o dogodnej dla ciebie porze.'], c: 'Lekcja na 10 minut' },
    ru: { s: '10 минут в день — и английский становится привычкой', p: 'Как не потерять темп в первые дни', h: 'Привычка важнее марафона', b: ['Десять минут каждый день дают больше, чем час раз в неделю: слова повторяются вовремя, и память держит их дольше.', 'Включите напоминания в приложении — они придут в удобное для вас время.'], c: 'Занятие на 10 минут' },
  },
  week1: {
    uk: { s: 'Ваш перший тиждень у Speakavo', p: 'Підсумок тижня й що далі', h: 'Перший тиждень позаду!', b: ['Ось що вам вдалося за сім днів:', 'Далі — та сама мета: трохи щодня. План на сьогодні вже чекає.'], c: 'Відкрити «Мій день»' },
    en: { s: 'Your first week with Speakavo', p: 'Your week in numbers and what\'s next', h: 'Your first week is done!', b: ['Here\'s what you did in seven days:', 'Next — the same goal: a little every day. Today\'s plan is waiting.'], c: 'Open “My day”' },
    de: { s: 'Deine erste Woche mit Speakavo', p: 'Deine Woche in Zahlen und wie es weitergeht', h: 'Deine erste Woche ist geschafft!', b: ['Das hast du in sieben Tagen erreicht:', 'Weiter mit demselben Ziel: jeden Tag ein bisschen. Der Plan für heute wartet.'], c: '„Mein Tag“ öffnen' },
    es: { s: 'Tu primera semana en Speakavo', p: 'Resumen de la semana y lo que sigue', h: '¡Primera semana completada!', b: ['Esto es lo que lograste en siete días:', 'Lo siguiente: la misma meta, un poco cada día. El plan de hoy te espera.'], c: 'Abrir «Mi día»' },
    pt: { s: 'Sua primeira semana no Speakavo', p: 'Resumo da semana e próximos passos', h: 'Primeira semana concluída!', b: ['Veja o que você fez em sete dias:', 'Agora, a mesma meta: um pouco todo dia. O plano de hoje está esperando.'], c: 'Abrir “Meu dia”' },
    tr: { s: 'Speakavo\'daki ilk haftanız', p: 'Haftanın özeti ve sırada ne var', h: 'İlk hafta tamam!', b: ['Yedi günde yaptıklarınız:', 'Sırada aynı hedef var: her gün biraz. Bugünün planı sizi bekliyor.'], c: '“Günüm”ü aç' },
    pl: { s: 'Twój pierwszy tydzień w Speakavo', p: 'Podsumowanie tygodnia i co dalej', h: 'Pierwszy tydzień za tobą!', b: ['Oto co udało ci się w siedem dni:', 'Dalej ten sam cel: trochę każdego dnia. Plan na dziś już czeka.'], c: 'Otwórz „Mój dzień”' },
    ru: { s: 'Ваша первая неделя в Speakavo', p: 'Итоги недели и что дальше', h: 'Первая неделя позади!', b: ['Вот что вам удалось за семь дней:', 'Дальше — та же цель: понемногу каждый день. План на сегодня уже ждёт.'], c: 'Открыть «Мой день»' },
  },
  back3: {
    uk: { s: 'Ваша серія чекає', p: 'Одне коротке завдання — і ви знову в ритмі', h: 'Повернімося до англійської?', b: ['Кілька днів без занять — не біда. Щоб повернутися в ритм, вистачить одного короткого завдання.'], c: 'Коротке завдання' },
    en: { s: 'Your streak is waiting', p: 'One short task — and you\'re back on track', h: 'Back to English?', b: ['A few days off is no big deal. One short task is enough to get back into the rhythm.'], c: 'Short task' },
    de: { s: 'Deine Serie wartet', p: 'Eine kurze Aufgabe — und du bist wieder im Rhythmus', h: 'Zurück zum Englisch?', b: ['Ein paar Tage Pause sind kein Problem. Eine kurze Aufgabe reicht, um wieder in den Rhythmus zu kommen.'], c: 'Kurze Aufgabe' },
    es: { s: 'Tu racha te espera', p: 'Una tarea corta y vuelves al ritmo', h: '¿Volvemos al inglés?', b: ['Unos días sin practicar no son un problema. Basta una tarea corta para recuperar el ritmo.'], c: 'Tarea corta' },
    pt: { s: 'Sua sequência está esperando', p: 'Uma tarefa curta — e você volta ao ritmo', h: 'Vamos voltar ao inglês?', b: ['Alguns dias sem praticar não são problema. Uma tarefa curta basta para retomar o ritmo.'], c: 'Tarefa curta' },
    tr: { s: 'Seriniz sizi bekliyor', p: 'Kısa bir görev — ve yeniden ritimdesiniz', h: 'İngilizceye dönelim mi?', b: ['Birkaç gün ara vermek sorun değil. Ritme dönmek için kısa bir görev yeter.'], c: 'Kısa görev' },
    pl: { s: 'Twoja seria czeka', p: 'Jedno krótkie zadanie — i znów jesteś w rytmie', h: 'Wracamy do angielskiego?', b: ['Kilka dni przerwy to nic strasznego. Żeby wrócić do rytmu, wystarczy jedno krótkie zadanie.'], c: 'Krótkie zadanie' },
    ru: { s: 'Ваша серия ждёт', p: 'Одно короткое задание — и вы снова в ритме', h: 'Вернёмся к английскому?', b: ['Несколько дней без занятий — не беда. Чтобы вернуться в ритм, хватит одного короткого задания.'], c: 'Короткое задание' },
  },
  back7: {
    uk: { s: 'Тема для розмови: {topic}', p: 'Вчитель підготував тему саме для вас', h: 'Саме час повернутися', b: ['Почніть з легкої розмови на тему «{topic}». Кілька хвилин — і слова згадаються самі.'], c: 'Поговорити' },
    en: { s: 'A topic to talk about: {topic}', p: 'The teacher picked a topic just for you', h: 'A good time to come back', b: ['Start with an easy conversation about “{topic}”. A few minutes — and the words will come back on their own.'], c: 'Let\'s talk' },
    de: { s: 'Ein Gesprächsthema: {topic}', p: 'Der KI-Lehrer hat ein Thema für dich ausgesucht', h: 'Ein guter Moment für ein Comeback', b: ['Starte mit einem leichten Gespräch über „{topic}“. Ein paar Minuten — und die Wörter kommen von selbst zurück.'], c: 'Los geht’s' },
    es: { s: 'Un tema para conversar: {topic}', p: 'El profesor eligió un tema para ti', h: 'Buen momento para volver', b: ['Empieza con una conversación sencilla sobre «{topic}». Unos minutos y las palabras volverán solas.'], c: 'Conversar' },
    pt: { s: 'Um tema para conversar: {topic}', p: 'O professor escolheu um tema para você', h: 'Uma boa hora para voltar', b: ['Comece com uma conversa leve sobre “{topic}”. Alguns minutos — e as palavras voltam sozinhas.'], c: 'Conversar' },
    tr: { s: 'Sohbet için bir konu: {topic}', p: 'Öğretmen sizin için bir konu seçti', h: 'Geri dönmek için iyi bir zaman', b: ['“{topic}” üzerine kolay bir sohbetle başlayın. Birkaç dakika — ve kelimeler kendiliğinden geri gelir.'], c: 'Konuşalım' },
    pl: { s: 'Temat do rozmowy: {topic}', p: 'Nauczyciel wybrał temat specjalnie dla ciebie', h: 'Dobry moment, żeby wrócić', b: ['Zacznij od łatwej rozmowy na temat „{topic}”. Kilka minut — i słowa same wrócą.'], c: 'Porozmawiaj' },
    ru: { s: 'Тема для разговора: {topic}', p: 'Учитель подготовил тему специально для вас', h: 'Самое время вернуться', b: ['Начните с лёгкого разговора на тему «{topic}». Несколько минут — и слова вспомнятся сами.'], c: 'Поговорить' },
  },
  back21: {
    uk: { s: 'Що нового в Speakavo', p: 'Коротко про зміни — повертайтеся, коли зручно', h: 'Ми не стояли на місці', b: ['Тим часом у Speakavo з\'явилися нові уроки, слова й теми для розмов. Повертайтеся, коли буде зручно: прогрес збережено, почнете з того місця, де зупинилися.', 'Не хочете отримувати листи? Відписатися можна одним дотиком — посилання внизу.'], c: 'Відкрити Speakavo' },
    en: { s: 'What\'s new in Speakavo', p: 'A quick update — come back whenever it suits you', h: 'We\'ve been busy', b: ['Meanwhile, Speakavo has new lessons, words and conversation topics. Come back whenever it suits you: your progress is saved, and you\'ll pick up right where you left off.', 'Don\'t want these emails? You can unsubscribe with one tap — the link is below.'], c: 'Open Speakavo' },
    de: { s: 'Neues bei Speakavo', p: 'Kurz zusammengefasst — komm zurück, wann es dir passt', h: 'Wir waren fleißig', b: ['Inzwischen gibt es bei Speakavo neue Lektionen, Wörter und Gesprächsthemen. Komm zurück, wann es dir passt: Dein Fortschritt ist gespeichert, und du machst genau dort weiter, wo du aufgehört hast.', 'Keine solchen E-Mails mehr? Mit einem Tipp abmelden — der Link ist unten.'], c: 'Speakavo öffnen' },
    es: { s: 'Novedades en Speakavo', p: 'Un breve resumen: vuelve cuando te venga bien', h: 'No nos hemos quedado quietos', b: ['Mientras tanto, Speakavo tiene nuevas lecciones, palabras y temas de conversación. Vuelve cuando te venga bien: tu progreso está guardado y seguirás donde lo dejaste.', '¿No quieres recibir correos? Puedes darte de baja con un toque: el enlace está abajo.'], c: 'Abrir Speakavo' },
    pt: { s: 'Novidades no Speakavo', p: 'Um resumo rápido — volte quando quiser', h: 'Não ficamos parados', b: ['Enquanto isso, o Speakavo ganhou novas aulas, palavras e temas de conversa. Volte quando quiser: seu progresso está salvo e você continua de onde parou.', 'Não quer receber e-mails? Dá para cancelar com um toque — o link está abaixo.'], c: 'Abrir o Speakavo' },
    tr: { s: 'Speakavo\'da yenilikler', p: 'Kısa bir özet — size uygun olduğunda dönün', h: 'Boş durmadık', b: ['Bu arada Speakavo\'ya yeni dersler, kelimeler ve sohbet konuları eklendi. Size uygun olduğunda dönün: ilerlemeniz kayıtlı, kaldığınız yerden devam edersiniz.', 'E-posta almak istemiyor musunuz? Tek dokunuşla abonelikten çıkabilirsiniz — bağlantı aşağıda.'], c: 'Speakavo\'yu aç' },
    pl: { s: 'Co nowego w Speakavo', p: 'Krótko o zmianach — wróć, kiedy zechcesz', h: 'Nie staliśmy w miejscu', b: ['W międzyczasie w Speakavo pojawiły się nowe lekcje, słowa i tematy rozmów. Wróć, kiedy ci wygodnie: postępy są zapisane, zaczniesz tam, gdzie skończyłeś(-aś).', 'Nie chcesz dostawać e-maili? Wypiszesz się jednym dotknięciem — link jest na dole.'], c: 'Otwórz Speakavo' },
    ru: { s: 'Что нового в Speakavo', p: 'Коротко об изменениях — возвращайтесь, когда удобно', h: 'Мы не стояли на месте', b: ['Тем временем в Speakavo появились новые уроки, слова и темы для разговоров. Возвращайтесь, когда будет удобно: прогресс сохранён, начнёте с того места, где остановились.', 'Не хотите получать письма? Отписаться можно одним касанием — ссылка внизу.'], c: 'Открыть Speakavo' },
  },
  monthly: {
    uk: { s: 'Підсумок місяця: {month}', p: 'Хвилини, дні занять і ваш рівень', h: 'Підсумок місяця', b: ['Ось як минув ваш {month}:', 'Повний звіт із графіками — у застосунку, його можна зберегти в PDF.'], c: 'Відкрити звіт' },
    en: { s: 'Your month in review: {month}', p: 'Minutes, days of practice and your level', h: 'Your month in review', b: ['Here\'s how your {month} went:', 'The full report with charts is in the app — you can save it as a PDF.'], c: 'Open report' },
    de: { s: 'Dein Monatsrückblick: {month}', p: 'Minuten, Lerntage und dein Niveau', h: 'Dein Monatsrückblick', b: ['So lief dein {month}:', 'Der vollständige Bericht mit Diagrammen ist in der App — du kannst ihn als PDF speichern.'], c: 'Bericht öffnen' },
    es: { s: 'Resumen del mes: {month}', p: 'Minutos, días de práctica y tu nivel', h: 'Resumen del mes', b: ['Así fue tu mes de {month}:', 'El informe completo con gráficos está en la app y puedes guardarlo en PDF.'], c: 'Abrir informe' },
    pt: { s: 'Resumo do mês: {month}', p: 'Minutos, dias de prática e seu nível', h: 'Resumo do mês', b: ['Veja como foi o seu mês de {month}:', 'O relatório completo com gráficos está no app — dá para salvar em PDF.'], c: 'Abrir relatório' },
    tr: { s: 'Ayın özeti: {month}', p: 'Dakikalar, pratik günleri ve seviyeniz', h: 'Ayın özeti', b: ['{month} ayınız böyle geçti:', 'Grafikli tam rapor uygulamada — PDF olarak kaydedebilirsiniz.'], c: 'Raporu aç' },
    pl: { s: 'Podsumowanie miesiąca: {month}', p: 'Minuty, dni nauki i twój poziom', h: 'Podsumowanie miesiąca', b: ['Tak minął twój miesiąc ({month}):', 'Pełny raport z wykresami jest w aplikacji — możesz zapisać go jako PDF.'], c: 'Otwórz raport' },
    ru: { s: 'Итоги месяца: {month}', p: 'Минуты, дни занятий и ваш уровень', h: 'Итоги месяца', b: ['Вот как прошёл ваш месяц ({month}):', 'Полный отчёт с графиками — в приложении, его можно сохранить в PDF.'], c: 'Открыть отчёт' },
  },
  exam: {
    uk: { s: 'Готові до іспиту {level}?', p: 'Рівень майже опановано — перевірте себе', h: 'Рівень {level} майже опановано', b: ['Ви пройшли більшу частину уроків і слів рівня {level}. Іспит рівня триває близько 10 хвилин; складете — і план перейде на {next}.'], c: 'Скласти іспит' },
    en: { s: 'Ready for the {level} exam?', p: 'You\'ve almost mastered your level — test yourself', h: 'You\'ve almost mastered {level}', b: ['You\'ve completed most of the {level} lessons and words. The level exam takes about 10 minutes; pass it — and your plan moves up to {next}.'], c: 'Take the exam' },
    de: { s: 'Bereit für die Prüfung {level}?', p: 'Du hast dein Niveau fast geschafft — teste dich', h: '{level} fast geschafft', b: ['Du hast die meisten Lektionen und Wörter von {level} abgeschlossen. Die Niveauprüfung dauert etwa 10 Minuten; bestehst du sie, geht dein Plan auf {next} weiter.'], c: 'Zur Prüfung' },
    es: { s: '¿Listo/a para el examen {level}?', p: 'Ya casi dominas el nivel: ponte a prueba', h: 'Ya casi dominas el {level}', b: ['Has completado la mayor parte de las lecciones y palabras del nivel {level}. El examen dura unos 10 minutos; si lo apruebas, tu plan pasa a {next}.'], c: 'Hacer el examen' },
    pt: { s: 'Pronto para o exame {level}?', p: 'Você quase domina o nível — teste-se', h: 'Você quase domina o {level}', b: ['Você concluiu a maior parte das aulas e palavras do nível {level}. O exame leva uns 10 minutos; passando, seu plano sobe para {next}.'], c: 'Fazer o exame' },
    tr: { s: '{level} sınavına hazır mısınız?', p: 'Seviyenizi neredeyse tamamladınız — kendinizi sınayın', h: '{level} seviyesi neredeyse tamam', b: ['{level} seviyesinin derslerinin ve kelimelerinin çoğunu tamamladınız. Seviye sınavı yaklaşık 10 dakika sürer; geçerseniz planınız {next} seviyesine geçer.'], c: 'Sınava gir' },
    pl: { s: 'Gotowy(-a) na egzamin {level}?', p: 'Prawie opanowałeś(-aś) poziom — sprawdź się', h: 'Poziom {level} prawie opanowany', b: ['Masz za sobą większość lekcji i słów poziomu {level}. Egzamin trwa około 10 minut; zdasz — i plan przejdzie na {next}.'], c: 'Zdaj egzamin' },
    ru: { s: 'Готовы к экзамену {level}?', p: 'Уровень почти освоен — проверьте себя', h: 'Уровень {level} почти освоен', b: ['Вы прошли большую часть уроков и слов уровня {level}. Экзамен длится около 10 минут; сдадите — и план перейдёт на {next}.'], c: 'Сдать экзамен' },
  },
  news: {
    uk: { s: 'Новинки Speakavo', p: 'Кілька нових можливостей', h: 'Що нового', b: ['Кілька нових можливостей, які варто спробувати:'], c: 'Спробувати' },
    en: { s: 'New in Speakavo', p: 'A few new features', h: 'What\'s new', b: ['A few new features worth trying:'], c: 'Try it' },
    de: { s: 'Neu bei Speakavo', p: 'Ein paar neue Funktionen', h: 'Was ist neu', b: ['Ein paar neue Funktionen, die sich lohnen:'], c: 'Ausprobieren' },
    es: { s: 'Novedades de Speakavo', p: 'Algunas funciones nuevas', h: 'Novedades', b: ['Algunas funciones nuevas que vale la pena probar:'], c: 'Probar' },
    pt: { s: 'Novidades do Speakavo', p: 'Alguns recursos novos', h: 'O que há de novo', b: ['Alguns recursos novos que valem a pena experimentar:'], c: 'Experimentar' },
    tr: { s: 'Speakavo\'da yeni', p: 'Birkaç yeni özellik', h: 'Yenilikler', b: ['Denemeye değer birkaç yeni özellik:'], c: 'Dene' },
    pl: { s: 'Nowości w Speakavo', p: 'Kilka nowych możliwości', h: 'Co nowego', b: ['Kilka nowych możliwości, które warto wypróbować:'], c: 'Wypróbuj' },
    ru: { s: 'Новинки Speakavo', p: 'Несколько новых возможностей', h: 'Что нового', b: ['Несколько новых возможностей, которые стоит попробовать:'], c: 'Попробовать' },
  },
  support_reply: {
    uk: { s: 'Розробник відповів на ваше повідомлення', p: 'Відповідь чекає в застосунку', h: 'Є відповідь', b: ['Розробник Speakavo відповів на ваше повідомлення. Відповідь — у застосунку, у розділі «Написати розробнику».'], c: 'Прочитати відповідь' },
    en: { s: 'The developer replied to your message', p: 'The reply is waiting in the app', h: 'You have a reply', b: ['The Speakavo developer replied to your message. You can read it in the app, under “Write to the developer”.'], c: 'Read the reply' },
    de: { s: 'Der Entwickler hat auf deine Nachricht geantwortet', p: 'Die Antwort wartet in der App', h: 'Du hast eine Antwort', b: ['Der Speakavo-Entwickler hat auf deine Nachricht geantwortet. Du findest sie in der App unter „Dem Entwickler schreiben“.'], c: 'Antwort lesen' },
    es: { s: 'El desarrollador respondió a tu mensaje', p: 'La respuesta te espera en la app', h: 'Tienes una respuesta', b: ['El desarrollador de Speakavo respondió a tu mensaje. Puedes leerla en la app, en «Escribir al desarrollador».'], c: 'Leer la respuesta' },
    pt: { s: 'O desenvolvedor respondeu à sua mensagem', p: 'A resposta está esperando no app', h: 'Você tem uma resposta', b: ['O desenvolvedor do Speakavo respondeu à sua mensagem. Você pode lê-la no app, em “Escrever ao desenvolvedor”.'], c: 'Ler a resposta' },
    tr: { s: 'Geliştirici mesajınızı yanıtladı', p: 'Yanıt uygulamada sizi bekliyor', h: 'Bir yanıtınız var', b: ['Speakavo geliştiricisi mesajınızı yanıtladı. Yanıtı uygulamada, “Geliştiriciye yaz” bölümünde okuyabilirsiniz.'], c: 'Yanıtı oku' },
    pl: { s: 'Deweloper odpowiedział na twoją wiadomość', p: 'Odpowiedź czeka w aplikacji', h: 'Masz odpowiedź', b: ['Deweloper Speakavo odpowiedział na twoją wiadomość. Przeczytasz ją w aplikacji, w sekcji „Napisz do dewelopera”.'], c: 'Przeczytaj odpowiedź' },
    ru: { s: 'Разработчик ответил на ваше сообщение', p: 'Ответ ждёт в приложении', h: 'Есть ответ', b: ['Разработчик Speakavo ответил на ваше сообщение. Ответ — в приложении, в разделе «Написать разработчику».'], c: 'Прочитать ответ' },
  },
  account_deleted: {
    uk: { s: 'Ваш акаунт Speakavo видалено', p: 'Акаунт і дані видалено на ваш запит', h: 'Акаунт видалено', b: ['Ваш акаунт Speakavo і всі дані в ньому видалено на ваш запит. Зашифровані резервні копії стираються автоматично протягом 35 днів і не використовуються.', 'Якщо акаунт видалили не ви — напишіть нам на support@speakavo.com. Дякуємо, що були з нами.'], c: '' },
    en: { s: 'Your Speakavo account has been deleted', p: 'Your account and data were deleted at your request', h: 'Account deleted', b: ['Your Speakavo account and all its data were deleted at your request. Encrypted backups are erased automatically within 35 days and are not used.', 'If you did not delete the account, write to us at support@speakavo.com. Thank you for learning with us.'], c: '' },
    de: { s: 'Dein Speakavo-Konto wurde gelöscht', p: 'Dein Konto und deine Daten wurden auf deinen Wunsch gelöscht', h: 'Konto gelöscht', b: ['Dein Speakavo-Konto und alle zugehörigen Daten wurden auf deinen Wunsch gelöscht. Verschlüsselte Sicherungskopien werden innerhalb von 35 Tagen automatisch gelöscht und nicht verwendet.', 'Falls du das Konto nicht gelöscht hast, schreib uns an support@speakavo.com. Danke, dass du mit uns gelernt hast.'], c: '' },
    es: { s: 'Tu cuenta de Speakavo ha sido eliminada', p: 'Tu cuenta y tus datos se eliminaron a tu solicitud', h: 'Cuenta eliminada', b: ['Tu cuenta de Speakavo y todos sus datos se eliminaron a tu solicitud. Las copias de seguridad cifradas se borran automáticamente en un plazo de 35 días y no se utilizan.', 'Si no fuiste tú quien eliminó la cuenta, escríbenos a support@speakavo.com. Gracias por aprender con nosotros.'], c: '' },
    pt: { s: 'Sua conta Speakavo foi excluída', p: 'Sua conta e seus dados foram excluídos a seu pedido', h: 'Conta excluída', b: ['Sua conta Speakavo e todos os dados dela foram excluídos a seu pedido. Os backups criptografados são apagados automaticamente em até 35 dias e não são usados.', 'Se não foi você quem excluiu a conta, escreva para support@speakavo.com. Obrigado por aprender com a gente.'], c: '' },
    tr: { s: 'Speakavo hesabınız silindi', p: 'Hesabınız ve verileriniz isteğiniz üzerine silindi', h: 'Hesap silindi', b: ['Speakavo hesabınız ve içindeki tüm veriler isteğiniz üzerine silindi. Şifreli yedekler 35 gün içinde otomatik olarak silinir ve kullanılmaz.', 'Hesabı siz silmediyseniz bize support@speakavo.com adresinden yazın. Bizimle öğrendiğiniz için teşekkürler.'], c: '' },
    pl: { s: 'Twoje konto Speakavo zostało usunięte', p: 'Konto i dane usunięto na twoją prośbę', h: 'Konto usunięte', b: ['Twoje konto Speakavo i wszystkie jego dane zostały usunięte na twoją prośbę. Zaszyfrowane kopie zapasowe są automatycznie kasowane w ciągu 35 dni i nie są używane.', 'Jeśli to nie ty usunąłeś(-ęłaś) konto, napisz do nas: support@speakavo.com. Dziękujemy, że uczyłeś(-aś) się z nami.'], c: '' },
    ru: { s: 'Ваш аккаунт Speakavo удалён', p: 'Аккаунт и данные удалены по вашему запросу', h: 'Аккаунт удалён', b: ['Ваш аккаунт Speakavo и все данные в нём удалены по вашему запросу. Зашифрованные резервные копии стираются автоматически в течение 35 дней и не используются.', 'Если аккаунт удалили не вы — напишите нам на support@speakavo.com. Спасибо, что были с нами.'], c: '' },
  },
};
/** Куди веде кнопка листа */
export const ROUTE: Record<Kind, string> = {
  welcome: '#/home', day1: '#/tutor', day3: '#/today', week1: '#/home', back3: '#/today', back7: '#/tutor', back21: '#/home', monthly: '#/report', exam: '#/tests/level', news: '#/home',
  support_reply: '#/feedback', account_deleted: '',
};
const LOCALE: Record<UiLang, string> = { uk: 'uk-UA', en: 'en-GB', es: 'es-ES', pt: 'pt-BR', tr: 'tr-TR', pl: 'pl-PL', ru: 'ru-UA', de: 'de-DE' };
const NEXT: Record<string, string> = { A0: 'A1', A1: 'A2', A2: 'B1', B1: 'B2', B2: 'C1' };
export const levelLabel = (lv: string) => (lv === 'A0' ? 'Pre-A1' : lv);
export const nextLevel = (lv: string) => NEXT[lv] || '';
/** Назва місяця в називному відмінку ('2026-11' → «листопад») */
export function monthName(month: string, lang: UiLang) {
  const d = new Date(`${month}-15T12:00:00Z`);
  try { return new Intl.DateTimeFormat(LOCALE[lang], { month: 'long', timeZone: 'UTC' }).format(d); } catch { return month; }
}

export type Vars = {
  name?: string | null; due?: number; level?: string; topic?: string; month?: string; news?: string[];
  stats?: { min?: number; days?: number; words?: number; fixed?: number; level?: string };
};
export type Mail = { subject: string; html: string; text: string };

const esc = (s: string) => s.replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;' }[ch]!));
function fill(s: string, v: Record<string, string>) { return s.replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m)); }

/** Перелік «назва — число» без нулів (порожні стани без нулів) */
function statRows(lang: UiLang, st: Vars['stats'] = {}) {
  const L = C[lang].st;
  const rows: [string, string][] = [];
  if (st.min) rows.push([L.min, String(st.min)]);
  if (st.days) rows.push([L.days, String(st.days)]);
  if (st.words) rows.push([L.words, String(st.words)]);
  if (st.fixed) rows.push([L.fixed, String(st.fixed)]);
  if (st.level) rows.push([L.level, levelLabel(st.level)]);
  return rows;
}

/** Готовий лист: тема, HTML, текст. unsubUrl — лише для навчальних листів (службові — без відписки) */
export function render(kind: Kind, lang: UiLang, vars: Vars, links: { unsubUrl?: string; service: boolean }): Mail {
  const t = TX[kind][lang] || TX[kind].en, c = C[lang];
  const lv = vars.level || '';
  const v: Record<string, string> = {
    name: vars.name || '', due: String(vars.due || 0), level: levelLabel(lv), next: levelLabel(nextLevel(lv)), topic: vars.topic || '', month: vars.month || '',
  };
  const subject = kind === 'back7' && !vars.topic ? c.noTopic : fill(t.s, v);
  const greet = vars.name ? fill(c.hiName, v) : c.hi;
  let paras = t.b.map(p => fill(p, v));
  if (kind === 'back7' && !vars.topic) paras = [c.dueNone];
  if (kind === 'back3') paras.push(vars.due ? fill(c.dueLine, v) : c.dueNone);
  const list = kind === 'news' ? (vars.news || []).slice(0, 3) : (t.l || []);
  const stats = kind === 'week1' || kind === 'monthly' ? statRows(lang, vars.stats) : [];
  // абзац після статистики (week1, monthly) — після таблиці
  const before = stats.length && paras.length > 1 ? paras.slice(0, 1) : paras;
  const after = stats.length && paras.length > 1 ? paras.slice(1) : [];
  const url = `${SITE}${ROUTE[kind]}`;
  const manageUrl = `${SITE}#/settings`;

  // ---------- текст ----------
  const text = [
    greet, '',
    ...before.flatMap(p => [p, '']),
    ...(list.length ? [...list.map((x, i) => `${kind === 'news' ? '•' : `${i + 1}.`} ${x}`), ''] : []),
    ...(stats.length ? [...stats.map(([k, n]) => `${k}: ${n}`), ''] : []),
    ...after.flatMap(p => [p, '']),
    ...(t.c ? [`${t.c}: ${url}`, ''] : []), '—',
    links.service ? c.whySrv : c.whyMkt,
    ...(links.service ? [] : [`${c.unsub}: ${links.unsubUrl}`, `${c.manage}: ${manageUrl}`]),
    'Speakavo · speakavo.com · support@speakavo.com',
  ].join('\n');

  // ---------- HTML ----------
  const P = (s: string) => `<p class="tx" style="margin:0 0 16px;font-size:16px;line-height:1.55;color:#2A3449">${esc(s)}</p>`;
  const listHtml = list.length ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 18px">${list.map((x, i) =>
    `<tr><td valign="top" class="num" style="width:30px;padding:0 0 10px;font:600 15px/1.5 Onest,-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#1E40AF">${kind === 'news' ? '•' : `${i + 1}.`}</td><td class="tx" style="padding:0 0 10px;font-size:16px;line-height:1.5;color:#2A3449">${esc(x)}</td></tr>`).join('')}</table>` : '';
  const statHtml = stats.length ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 18px;border-collapse:separate;border-spacing:0 8px">${stats.map(([k, n]) =>
    `<tr><td class="tile tx" style="padding:12px 16px;background:#F1F4F9;border-radius:12px 0 0 12px;font-size:15px;color:#2A3449">${esc(k)}</td><td class="tile num" align="right" style="padding:12px 16px;background:#F1F4F9;border-radius:0 12px 12px 0;font:600 18px 'Days One',Onest,-apple-system,Arial,sans-serif;color:#1E40AF">${esc(n)}</td></tr>`).join('')}</table>` : '';
  const foot = links.service
    ? `<p class="dim" style="margin:0;font-size:12px;line-height:1.5;color:#55617A">${esc(c.whySrv)}</p>`
    : `<p class="dim" style="margin:0 0 6px;font-size:12px;line-height:1.5;color:#55617A">${esc(c.whyMkt)}</p><p style="margin:0;font-size:12px"><a href="${esc(links.unsubUrl || '')}" class="lnk" style="color:#1E40AF">${esc(c.unsub)}</a> · <a href="${manageUrl}" class="lnk" style="color:#1E40AF">${esc(c.manage)}</a></p>`;
  const html = `<!doctype html>
<html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark">
<title>${esc(subject)}</title>
<style>
@font-face{font-family:Onest;font-weight:400;src:url(${SITE}fonts/onest-latin-400-normal.woff2) format('woff2')}
@font-face{font-family:Onest;font-weight:400;src:url(${SITE}fonts/onest-cyrillic-400-normal.woff2) format('woff2');unicode-range:U+0400-04FF}
@font-face{font-family:Onest;font-weight:400;src:url(${SITE}fonts/onest-latin-ext-400-normal.woff2) format('woff2');unicode-range:U+0100-024F}
@font-face{font-family:Onest;font-weight:600;src:url(${SITE}fonts/onest-latin-600-normal.woff2) format('woff2')}
@font-face{font-family:Onest;font-weight:600;src:url(${SITE}fonts/onest-cyrillic-600-normal.woff2) format('woff2');unicode-range:U+0400-04FF}
@font-face{font-family:'Days One';src:url(${SITE}fonts/days-one-latin-400-normal.woff2) format('woff2')}
@font-face{font-family:'Days One';src:url(${SITE}fonts/days-one-cyrillic-400-normal.woff2) format('woff2');unicode-range:U+0400-04FF}
body{margin:0;padding:0}
@media (prefers-color-scheme:dark){
 .bg{background:#070B15!important}.card{background:#121A2E!important}.tile{background:#1A2440!important}
 .ink{color:#E8ECF5!important}.tx{color:#C9D1E3!important}.dim{color:#9AA6C0!important}.num,.lnk,.brand{color:#8FB0FF!important}
 .btn{background:#8FB0FF!important;color:#0B1226!important}
}
[data-ogsc] .card{background:#121A2E!important}[data-ogsc] .ink{color:#E8ECF5!important}[data-ogsc] .tx{color:#C9D1E3!important}
@media (max-width:620px){.card{padding:24px 18px!important}}
</style></head>
<body class="bg" style="margin:0;padding:0;background:#E1E6EF">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(fill(t.p, v))}&#8199;&#65279;&#847;&#8199;&#65279;&#847;</div>
<table role="presentation" class="bg" width="100%" cellpadding="0" cellspacing="0" style="background:#E1E6EF"><tr><td align="center" style="padding:24px 10px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px">
<tr><td style="padding:0 6px 14px"><a href="${SITE}" class="brand" style="font:400 22px 'Days One',Onest,-apple-system,Arial,sans-serif;color:#1E40AF;text-decoration:none">Speakavo</a></td></tr>
<tr><td class="card" style="background:#ffffff;border-radius:20px;padding:30px 28px;font-family:Onest,-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
<p class="dim" style="margin:0 0 8px;font-size:15px;color:#55617A">${esc(greet)}</p>
<h1 class="ink" style="margin:0 0 18px;font:400 24px/1.3 'Days One',Onest,-apple-system,Arial,sans-serif;color:#0F1A2E">${esc(fill(t.h, v))}</h1>
${before.map(P).join('\n')}
${listHtml}${statHtml}
${after.map(P).join('\n')}
${t.c ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 4px"><tr><td class="btn" style="border-radius:14px;background:#1E40AF">
<a href="${url}" class="btn" style="display:inline-block;padding:14px 26px;font:600 16px Onest,-apple-system,'Segoe UI',Roboto,Arial,sans-serif;color:#ffffff;text-decoration:none;border-radius:14px">${esc(t.c)}</a></td></tr></table>` : ''}
</td></tr>
<tr><td style="padding:18px 8px 0;font-family:Onest,-apple-system,'Segoe UI',Roboto,Arial,sans-serif">${foot}
<p class="dim" style="margin:10px 0 0;font-size:12px;color:#55617A">Speakavo · <a href="${SITE}" class="lnk" style="color:#1E40AF">speakavo.com</a> · <a href="mailto:support@speakavo.com" class="lnk" style="color:#1E40AF">support@speakavo.com</a></p>
</td></tr></table></td></tr></table></body></html>`;
  return { subject, html, text };
}

/** Тексти всіх видів і мов — для перевірки повноти в тестах */
export const _TX = TX, _C = C;
