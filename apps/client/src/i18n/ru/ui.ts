// The interface in Russian (ADR 0037), keyed by its English text (i18n/t.ts). i18n.test.ts holds it to the client:
// every text marked with `t`/`tKey` has a line here, no line is left over, and both sides fill the same {{placeholders}}.
// Names stay English: champions, abilities, companions and status tags.

export const RU_UI: Readonly<Record<string, string>> = {
  // App.tsx
  Arena: "Арена",
  "Training range": "Полигон",
  "Waiting for the team-mate": "Ждём напарника",
  "Waiting for the opponent": "Ждём соперника",
  "Team-mate disconnected": "Напарник отключился",
  "Opponent disconnected": "Соперник отключился",
  "The connection to the team-mate was lost.": "Соединение с напарником потеряно.",
  "The connection to the opponent was lost.": "Соединение с соперником потеряно.",
  "Back to menu": "В меню",

  // game/Game.ts
  "Round {{n}}": "Раунд {{n}}",
  "Training: 1–6 are the range commands; 6 switches between the mechanics lab and the arena":
    "Полигон: 1–6 — команды полигона; 6 переключает между лабораторией механик и ареной",

  // game/Hud.ts
  bot: "бот",
  "{{ex}} + key EX · Tab kit and score · C cancel wind-up · Esc or P menu · M sound · Enter chat":
    "{{ex}} + клавиша — EX · Tab — способности и счёт · C — отмена подготовки · Esc или P — меню · M — звук · Enter — чат",
  "{{ex}} + key EX · Tab kit and score · C cancel wind-up · Esc or P pause · M sound · Enter chat":
    "{{ex}} + клавиша — EX · Tab — способности и счёт · C — отмена подготовки · Esc или P — пауза · M — звук · Enter — чат",
  "You are down: WASD or a drag looks round the arena, the wheel zooms": "Вы выбыли: WASD или перетаскивание — обзор арены, колесо — масштаб",
  "{{ex}}: EX versions": "{{ex}} — EX-версии",
  "{{ms}} ms": "{{ms}} мс",
  Training: "Полигон",
  "Round won": "Раунд за вами",
  "Round lost": "Раунд проигран",
  "Match point": "Матч-пойнт",
  "Final round": "Решающий раунд",

  // game/render/GameView.ts
  "Fight!": "В бой!",
  "Draw: the round is replayed": "Ничья: раунд переигрывается",
  cancel: "отмена",
  "Countered!": "Контрудар!",
  "Blocked!": "Блок!",
  "Broken!": "Пробит!",
  // A double popped by a hit.
  pop: "хлоп",
  "Wall slam!": "Об стену!",
  "Your companion is back in {{n}} s": "Ваш компаньон вернётся через {{n}} с",
  "Enemy companion down": "Вражеский компаньон повержен",
  "Fake out!": "Обманка!",
  "+{{n}} energy": "+{{n}} энергии",
  "An orb has appeared in the middle": "В центре появилась сфера",
  "Orb is yours: +{{heal}} health, +{{energy}} energy": "Сфера ваша: +{{heal}} здоровья, +{{energy}} энергии",
  "The opponent took the orb": "Соперник забрал сферу",
  "Sudden death!": "Внезапная смерть!",
  "Jinxed!": "Сглаз!",
  "nothing to give back": "нечего вернуть",

  // i18n/t.ts (examples in its comment) and the menu
  Fight: "В бой",
  "Vs bot": "С ботом",

  // net/useOnlineRoom.ts
  "There are already two players in this room.": "В этой комнате уже два игрока.",
  "This room is full.": "В этой комнате нет свободных мест.",
  "Could not open a direct P2P connection (possibly a strict NAT or firewall).":
    "Не удалось открыть прямое P2P-соединение (возможно, строгий NAT или файрвол).",
  "Network error: {{msg}}": "Ошибка сети: {{msg}}",
  "Wrong room code (it has 4 characters).": "Неверный код комнаты (в нём 4 символа).",

  // settings/settings.ts
  Bloom: "Свечение",
  "Fire, lanterns and spells glow. Costs a little on a laptop's built-in graphics.":
    "Огонь, фонари и заклинания светятся. Немного нагружает встроенную графику ноутбука.",
  "Status on screen": "Статусы на экране",
  "A stun, a sleep, a blind and the like on your champion, or standing outside the sudden-death zone, tint the edge of the screen; a stun sways it.":
    "Оглушение, сон, ослепление и подобное на вашем чемпионе, а также пребывание вне зоны внезапной смерти подкрашивают края экрана; оглушение его покачивает.",
  "Frame time": "Время кадра",
  "Shows frames a second and what a frame costs, in a corner of the fight.": "Показывает в углу боя кадры в секунду и цену кадра.",
  "Network stats": "Сетевая статистика",
  "Copy log": "Копировать лог",
  "Could not copy": "Не удалось скопировать",
  "In an online fight, shows the ping and how the updates and commands between the two players are doing, in a corner.":
    "В онлайн-бою показывает в углу пинг и то, как идут обновления и команды между игроками.",
  Sound: "Звук",
  "Turns off everything the game plays, the music too. Key: M.": "Выключает всё, что звучит в игре, и музыку тоже. Клавиша: M.",
  Music: "Музыка",
  "The menu's and the fight's music. Key: N.": "Музыка меню и боя. Клавиша: N.",
  "Master volume": "Общая громкость",
  "Everything the game plays, the music included.": "Всё, что звучит в игре, включая музыку.",
  "Effects volume": "Громкость эффектов",
  "Hits, spells, the interface and the round's cues.": "Удары, заклинания, интерфейс и сигналы раунда.",
  "Voice volume": "Громкость голосов",
  "What the champions and the announcer say.": "Реплики чемпионов и комментатора.",
  "Music volume": "Громкость музыки",
  "The menu's and the fight's music.": "Музыка меню и боя.",
  Announcer: "Комментатор",
  "The voice that calls the round, the fight, a fall and the end.": "Голос, который объявляет раунд, начало боя, павших и итог.",
  Male: "Мужской",
  Female: "Женский",

  // ui/Chat.tsx
  All: "Все",
  Team: "Команда",
  "Switch channel (Tab)": "Сменить канал (Tab)",
  "Message… (Tab: channel, Esc: close)": "Сообщение… (Tab — канал, Esc — закрыть)",
  "Message… (Esc: close)": "Сообщение… (Esc — закрыть)",
  "Chat message": "Сообщение в чат",

  // ui/EndScreen.tsx
  "There is no room {{code}}: check the code, or make a room of your own.": "Комнаты {{code}} нет: проверьте код или создайте свою комнату.",
  "The game server has been updated: reload the page.": "Игровой сервер обновился: перезагрузите страницу.",
  "Lost the connection to the game server.": "Соединение с игровым сервером потеряно.",
  "Connection lost. Reconnecting…": "Соединение потеряно. Переподключаемся…",
  "Disconnected from the game server": "Нет связи с игровым сервером",
  "Pause: connection lost, reconnecting…": "Пауза: соединение потеряно, переподключаемся…",
  "Pause: the opponent lost the connection. Waiting {{s}} s": "Пауза: соперник потерял соединение. Ждём {{s}} с",
  "Pause: the team-mate lost the connection. Waiting {{s}} s": "Пауза: напарник потерял соединение. Ждём {{s}} с",
  "Pause: the opponent is coming back": "Пауза: соперник возвращается",
  "Opponent lost the connection: waiting {{s}} s": "Соперник потерял соединение: ждём {{s}} с",
  "Team-mate lost the connection: waiting {{s}} s": "Напарник потерял соединение: ждём {{s}} с",
  "That match is no longer waiting for you.": "Этот матч вас больше не ждёт.",
  "The match was taken over by another tab.": "Матч продолжен в другой вкладке.",
  "Pause: the team-mate is coming back": "Пауза: напарник возвращается",
  "Your match in room {{code}} is waiting for you": "Ваш матч в комнате {{code}} ждёт вас",
  "Return to the match": "Вернуться в матч",
  "Opponent lost the connection: waiting for them": "Соперник потерял соединение: ждём его",
  "Team-mate lost the connection: waiting for them": "Напарник потерял соединение: ждём его",
  "Could not reach the game server. Try again in a minute.": "Не удалось связаться с игровым сервером. Попробуйте через минуту.",
  Victory: "Победа",
  Defeat: "Поражение",
  "Score {{us}} to {{them}}": "Счёт {{us}}:{{them}}",
  "The team-mate left the room.": "Напарник покинул комнату.",
  "The opponent left the room.": "Соперник покинул комнату.",
  "Champion for the rematch": "Чемпион для реванша",
  "ready for a rematch": "готов к реваншу",
  picking: "выбирает",
  Menu: "Меню",
  "Back to score": "К счёту",
  "Change champion": "Сменить чемпиона",
  Cancel: "Отмена",
  "Team-mate is waiting: Rematch!": "Напарник ждёт: реванш!",
  "Opponent is waiting: Rematch!": "Соперник ждёт: реванш!",
  Rematch: "Реванш",
  "Waiting for the team-mate to confirm…": "Ждём подтверждения напарника…",
  "Waiting for the opponent to confirm…": "Ждём подтверждения соперника…",
  "Score of the match or of one round": "Счёт матча или одного раунда",
  Match: "Матч",
  "R{{n}} won": "Р{{n}} победа",
  "R{{n}} lost": "Р{{n}} поражение",
  "R{{n}} draw": "Р{{n}} ничья",
  damage: "урон",
  protection: "защита",
  "{{n}} a second of control": "{{n}} за секунду контроля",
  "{{n}} a kill": "{{n}} за убийство",
  Player: "Игрок",
  "Kills / deaths": "Убийства / смерти",
  "K/D": "У/С",
  "Damage dealt to enemy champions": "Урон по вражеским чемпионам",
  Damage: "Урон",
  "Healing on yourself and allies, plus damage your shields, guards and stances took off a hit":
    "Лечение себя и союзников плюс урон, который сняли ваши щиты, защиты и стойки",
  Protection: "Защита",
  "Seconds of control on enemies; a slow counts for less than a stun": "Секунды контроля на врагах; замедление ценится меньше оглушения",
  Control: "Контроль",
  Score: "Очки",
  you: "вы",
  "{{n}} s": "{{n}} с",

  // ui/HowToPlay.tsx
  Mouse: "Мышь",
  LMB: "ЛКМ",
  RMB: "ПКМ",
  Space: "Пробел",
  Wheel: "Колесо",
  move: "движение",
  aim: "прицел",
  "basic attack (can be held) and the signature skill": "базовая атака (можно зажать) и фирменный приём",
  "mobility and defence": "мобильность и защита",
  "control: holds, moves or shuts down the enemy": "контроль: держит, двигает или выключает врага",
  "put your champion's own thing on the field at the cursor (a companion, a spirit, a totem): {{cost}} energy, a quarter of the bar":
    "выставить на поле у курсора то, что есть только у вашего чемпиона (компаньон, дух, тотем): {{cost}} энергии, четверть шкалы",
  "ultimate: the whole bar, {{max}} energy": "ультимейт: вся шкала, {{max}} энергии",
  "held with a button that has an EX mark: its EX version, for {{cost}} energy":
    "вместе с кнопкой со значком EX: её EX-версия за {{cost}} энергии",
  "cancel a wind-up; the cooldown is not spent": "отменить подготовку; перезарядка не тратится",
  "held: what every button does (with Shift: the EX versions); or rest the pointer on a button":
    "удерживать: что делает каждая кнопка (с Shift — EX-версии); или наведите курсор на кнопку",
  pause: "пауза",
  "chat to your team; Shift+Enter: to everyone, Tab switches the channel (a duel has only the chat to everyone)":
    "чат команды; Shift+Enter — чат для всех, Tab меняет канал (в дуэли есть только чат для всех)",
  sound: "звук",
  music: "музыка",
  "How to play": "Как играть",
  Close: "Закрыть",
  Controls: "Управление",
  "A 1v1 duel or a 2v2 fight (with bots), first to {{rounds}} rounds. In 2v2 a round goes on while anyone on a team is alive.":
    "Дуэль 1 на 1 или бой 2 на 2 (с ботами) до {{rounds}} побед в раундах. В 2 на 2 раунд идёт, пока в команде жив хоть кто-то.",
  "What R puts on the field (a companion, a spirit, a totem) is not there until it is called: it appears, does its one thing and leaves, and the champion's other buttons play off it while it is out. A round starts with no energy: the first call is earned, by landing hits or holding the dais. Killed, it cannot be called again for {{respawn}} s.":
    "То, что ставит R (компаньон, дух, тотем), появляется только по вызову: приходит, делает своё дело и уходит, а остальные кнопки чемпиона работают в связке с ним, пока он на поле. Раунд начинается без энергии: первый вызов надо заработать попаданиями или удерживая помост. Если его убили, вызвать снова можно только через {{respawn}} с.",
  "Every attack has a wind-up: it shows as a strip on the ground, and you can step out of it.":
    "У каждой атаки есть подготовка: она видна полосой на земле, и из неё можно выйти.",
  "Energy comes from landing hits, and from the stone dais in the middle: while only one team stands on it, each of its fighters there charges {{rate}} energy a second. With both teams on it, nobody charges.":
    "Энергия копится от попаданий и на каменном помосте в центре: пока на нём стоит только одна команда, каждый её боец на помосте получает {{rate}} энергии в секунду. Если на нём обе команды, не копит никто.",
  "Away from the middle lie shards, from {{first}} s on: walk over a green one for {{health}} health, a gold one for {{energy}} energy. One comes back {{respawn}} s after it is taken. A green one is left lying by a fighter who is missing less than it gives, a gold one only by a full bar.":
    "Вдали от центра с {{first}}-й секунды лежат осколки: зелёный даёт {{health}} здоровья, золотой — {{energy}} энергии. Подобранный осколок возвращается через {{respawn}} с. Зелёный не подбирает боец, которому не хватает меньше, чем он даёт, золотой — только боец с полной шкалой.",
  "Damage wears health down for good: a heal brings it back only to {{margin}} above the lowest it has been this round, the faint part of the bar after the health. The orb and the shards are not held back by this.":
    "Урон снижает здоровье надолго: лечение возвращает его не выше чем на {{margin}} над минимумом за раунд — это бледная часть полоски после здоровья. На сферу и осколки это не распространяется.",
  "At {{at}} s an orb appears in the middle. Whoever breaks it gets {{heal}} health and {{energy}} energy. Shoves push the orb and hooks pull it: an orb going fast knocks an enemy off their feet.":
    "На {{at}}-й секунде в центре появляется сфера. Разбивший её получает {{heal}} здоровья и {{energy}} энергии. Толчки двигают сферу, а крюки тянут: разогнанная сфера сбивает врага с ног.",
  "From {{at}} s sudden death begins: the safe zone shrinks, and whoever is outside it takes damage.":
    "С {{at}}-й секунды начинается внезапная смерть: безопасная зона сжимается, и все, кто за ней, получают урон.",
  "The Forge: troughs of fire run out from the orb like spokes. Each throws sparks for {{warn}} s, then erupts and burns everyone standing on it. They erupt in turn for the whole match: shove your foe across one into the anvil wall along it.":
    "Кузня: огненные желоба расходятся от сферы, как спицы. Каждый {{warn}} с сыплет искрами, а потом извергается и обжигает всех, кто на нём стоит. Желоба извергаются по очереди весь матч: толкните врага через желоб в стену-наковальню вдоль него.",
  "The Mill Quay: a canal runs along each side of the street, one each way. The water is knee-deep and carries whoever is in it at {{flow}} m/s. Past each canal lies a narrow bank: the shards are there, and a jump pad that throws back over the water onto the orb.":
    "Мельничная набережная: по обе стороны улицы текут каналы, в разные стороны. Вода по колено и уносит всех, кто в ней, со скоростью {{flow}} м/с. За каждым каналом узкий берег: там лежат осколки и прыжковая площадка, которая перебрасывает обратно через воду к сфере.",
  "Knocked back into something hard (stone, concrete, the arena wall, a raised wall or a companion lying as cover), a fighter is slammed: stunned for {{stun}} s and hurt for {{damage}}, more only where a kit is built on it (Hystrix's quills and Long Quill). Wood gives: knocked into a barrier or a crate, a fighter is not stunned, only slowed for a moment and hurt for {{bump}}. A weak shove does neither: it is only stopped there, and it does not interrupt a wind-up. Where you stand relative to the walls matters as much as your health.":
    "Отброшенный во что-то твёрдое (камень, бетон, стену арены, поднятую стену или компаньона-укрытие) боец бьётся о стену: оглушение на {{stun}} с и {{damage}} урона, больше — только у тех, чей набор на этом построен (иглы Hystrix и Long Quill). Дерево поддаётся: врезавшись в барьер или ящик, боец не оглушается, а лишь ненадолго замедляется и получает {{bump}} урона. Слабый толчок не даёт ни того, ни другого: боец просто останавливается у преграды, а его подготовка не прерывается. Где вы стоите относительно стен, важно не меньше, чем запас здоровья.",
  "Stone and concrete never break. Everything wooden does: a barrier is cover until it is chopped or shot down, crates can also be pushed and thrown at the enemy. What breaks is gone until the round ends.":
    "Камень и бетон не ломаются никогда. Всё деревянное ломается: барьер — укрытие, пока его не разрубят или не расстреляют, а ящики можно ещё и толкать, и бросать во врага. Сломанное пропадает до конца раунда.",
  "Fog of war. Behind a concrete wall the enemy can't be seen: they vanish, and a mark stays briefly where they were last seen. Projectiles and strike areas are always visible. Whoever dealt or took damage stays visible for {{reveal}} s. Wooden barriers don't block sight.":
    "Туман войны. За бетонной стеной врага не видно: он исчезает, а там, где его видели последний раз, ненадолго остаётся метка. Снаряды и зоны ударов видны всегда. Кто нанёс или получил урон, остаётся видимым {{reveal}} с. Деревянные барьеры обзор не закрывают.",
  "Old prototype": "Старый прототип",

  // ui/LoadingScreen.tsx
  Loading: "Загрузка",
  "Click to start": "Нажмите, чтобы начать",

  // ui/Lobby.tsx
  "1v1": "1 на 1",
  "You against your friend": "Вы против друга",
  "2v2 vs bots": "2 на 2 против ботов",
  "You and your friend together against two bots": "Вы с другом вместе против двух ботов",
  "Room mode": "Режим комнаты",
  "Bot difficulty": "Сложность ботов",
  "Create room": "Создать комнату",
  "Room code": "Код комнаты",
  Join: "Войти",
  "You and a friend against two bots, over a link, no server": "Вы с другом против двух ботов, по ссылке, без сервера",
  "You play directly, over a link, no server": "Игра напрямую, по ссылке, без сервера",
  Room: "Комната",
  "Waiting for a team-mate: send a friend the link": "Ждём напарника: отправьте другу ссылку",
  "Waiting for an opponent: send a friend the link": "Ждём соперника: отправьте другу ссылку",
  "Team-mate connected": "Напарник подключился",
  "Opponent connected": "Соперник подключился",
  ready: "готов",
  "you, host": "вы, хост",
  host: "хост",
  Copied: "Скопировано",
  "Copy link": "Копировать ссылку",
  Leave: "Выйти",
  "Not ready": "Не готов",
  Ready: "Готов",
  "Together against two bots: the match starts when both are ready": "Вместе против двух ботов: матч начнётся, когда оба будут готовы",
  "The match starts when both are ready": "Матч начнётся, когда оба будут готовы",

  // ui/MatchLoading.tsx
  "Loading the match": "Загрузка матча",
  versus: "против",

  // ui/Menu.tsx
  Easy: "Лёгкий",
  Normal: "Средний",
  Hard: "Сложный",
  Champion: "Чемпион",
  "Hold {{key}} for its EX version:": "Зажмите {{key}} для EX-версии:",
  "Game mode": "Режим игры",
  "Dummy, damage meter and balance sliders": "Манекен, счётчик урона и ползунки баланса",
  "To the range": "На полигон",

  // ui/PauseMenu.tsx
  Paused: "Пауза",
  "The match goes on in the background": "Матч продолжается в фоне",
  Resume: "Продолжить",
  "Leave match": "Покинуть матч",
  resume: "продолжить",

  // ui/Settings.tsx
  Audio: "Звук",
  Graphics: "Графика",
  Interface: "Интерфейс",
  Language: "Язык",
  "The interface and the champions' texts. Names stay in English.": "Интерфейс и тексты чемпионов. Имена остаются на английском.",
  "Set by this page's address (?{{query}}) for this visit.": "На этот визит задано адресом страницы (?{{query}}).",
  On: "Вкл",
  Off: "Выкл",
  Settings: "Настройки",
  "Kept in this browser. They change only how the game looks and sounds on this machine, never the fight.":
    "Хранятся в этом браузере. Меняют только то, как игра выглядит и звучит на этом устройстве, но не сам бой.",

  // ui/SoundToggle.tsx
  "Sound (M)": "Звук (M)",
  Mute: "Выключить звук",
  "Sound off": "Звук выкл",
  "Sound on": "Звук вкл",

  // ui/TrainingPanel.tsx
  Move: "Движение",
  "Run speed": "Скорость бега",
  "Every champion's and companion's run speed.": "Скорость бега всех чемпионов и компаньонов.",
  Acceleration: "Разгон",
  "Time to reach full speed from a stand.": "Время разгона до полной скорости с места.",
  Deceleration: "Торможение",
  "Time to stop once the keys are let go.": "Время до остановки после отпускания клавиш.",
  Turn: "Поворот",
  "How fast the champion turns to the cursor while walking (share of the angle a second).":
    "Как быстро чемпион поворачивается к курсору на ходу (доля угла в секунду).",
  "Turn, wind-up": "Поворот при подготовке",
  "How fast it turns to the cursor during a wind-up.": "Как быстро он поворачивается к курсору во время подготовки.",
  Combat: "Бой",
  "Wind-up": "Подготовка",
  "Every wind-up, as a share of its time in content.": "Все подготовки, в долях от их времени в данных.",
  Cooldown: "Перезарядка",
  "Every cooldown, as a share of its time in content.": "Все перезарядки, в долях от их времени в данных.",
  "Projectile speed": "Скорость снарядов",
  "Every projectile's speed.": "Скорость всех снарядов.",
  "All damage dealt, by everyone.": "Весь наносимый урон, от всех.",
  Knockback: "Отбрасывание",
  "The distance of every shove (a charge's carry keeps pace with the charge).": "Дальность всех толчков (снос при рывке идёт в ногу с рывком).",
  "Slam stun": "Оглушение об стену",
  "The stun of a slam into something hard ({{stun}} s by default), and of Hystrix's quills driven in by a slam or a bump.":
    "Оглушение при ударе о твёрдое (по умолчанию {{stun}} с) и от игл Hystrix, вбитых ударом о стену или об дерево.",
  Camera: "Камера",
  "Hit kick: your own big hits": "Толчок от ваших сильных ударов",
  Kick: "Толчок",
  "How far a big hit of yours (see Big hit from) knocks the picture, before damage is counted.":
    "Насколько ваш сильный удар (см. «Сильный удар от») сдвигает картинку без учёта урона.",
  "Per damage": "За урон",
  "Added to the kick for every point of damage dealt.": "Добавляется к толчку за каждую единицу урона.",
  "Max kick": "Макс. толчок",
  "The most the picture is knocked, however many hits land at once.": "Наибольший сдвиг картинки, сколько бы ударов ни прошло разом.",
  Return: "Возврат",
  "How fast it springs back: the spring's frequency.": "Как быстро картинка возвращается: частота пружины.",
  Bounce: "Отскок",
  "The spring's damping: 1 settles without going past, lower bounces past the rest point.":
    "Демпфирование пружины: 1 — успокаивается без перелёта, меньше — проскакивает точку покоя.",
  Shake: "Тряска",
  "Every shake: a big hit dealt or taken, slams, falling ultimates, the orb.": "Вся тряска: сильные удары, удары о стену, падающие ультимейты, сфера.",
  "Big hit from": "Сильный удар от",
  "A hit you deal or take shakes the view, and one you deal kicks it, only from this much damage on.":
    "Нанесённый или полученный удар трясёт камеру, а нанесённый ещё и толкает её, только начиная с такого урона.",
  "Shake decay": "Затухание тряски",
  "How fast a shake dies down.": "Как быстро стихает тряска.",
  Follow: "Слежение",
  "How fast the camera catches up with the champion.": "Как быстро камера догоняет чемпиона.",
  "Look-ahead": "Упреждение",
  "How far the camera leans toward the cursor, as a share of the distance to it.": "Насколько камера смещается к курсору, в долях от расстояния до него.",
  "Look-ahead max": "Макс. упреждение",
  "The most it leans toward the cursor.": "Наибольшее смещение к курсору.",
  Distance: "Дистанция",
  "The camera's height and distance: more sees more of the arena.": "Высота и удаление камеры: больше — видно больше арены.",
  Death: "Смерть",
  "When any champion dies, in any mode, the whole game runs slow, then eases back. The death that ends the round is slower and longer (the Final rows).":
    "Когда погибает любой чемпион, в любом режиме, игра идёт в замедлении и плавно разгоняется. Смерть, которая заканчивает раунд, медленнее и дольше (строки «Финал»).",
  Freeze: "Стоп-кадр",
  "How long everything stands still the moment a champion dies, before the slow motion.": "Сколько всё стоит на месте в момент смерти чемпиона, до замедления.",
  "Slow to": "Замедление до",
  "How fast the game runs after a death: 100% is no slow motion.": "Скорость игры после смерти: 100% — без замедления.",
  Hold: "Удержание",
  "How long it stays that slow.": "Сколько держится замедление.",
  "Ease back": "Разгон",
  "How long it takes to get back to full speed.": "Сколько времени нужно, чтобы вернуться к полной скорости.",
  "Final: slow to": "Финал: замедление до",
  "How fast the game runs after the death that ends the round.": "Скорость игры после смерти, которая заканчивает раунд.",
  "Final: hold": "Финал: удержание",
  "How long the round's last death stays that slow.": "Сколько держится замедление после последней смерти раунда.",
  "Final: ease back": "Финал: разгон",
  "How long it takes to get back to full speed after it.": "Сколько времени нужно после неё, чтобы вернуться к полной скорости.",
  "Kill the opponent": "Убить противника",
  "Strike the opponent (the dummy or the sparring bot) down on the spot, to see the death again":
    "Мгновенно сразить противника (манекен или спарринг-бота), чтобы снова посмотреть на смерть",
  Bumpers: "Отбойники",
  "Touch one and it kicks you {{kick}} m away; a fighter thrown into it bounces {{bounce}} m instead of a wall slam.":
    "Коснитесь — и он отшвырнёт вас на {{kick}} м; брошенный в него боец отскакивает на {{bounce}} м вместо удара о стену.",
  Spikes: "Шипы",
  "A slam into spikes: +{{damage}} damage on top of the wall slam.": "Удар о шипы: +{{damage}} урона сверх удара о стену.",
  "Powder barrels": "Пороховые бочки",
  "Hit one and it catches: it blows up {{burn}} s later, sooner if hit again, at once if hit hard enough. {{damage}} damage and a shove to everyone within {{radius}} m.":
    "Побейте бочку, и она загорится: взорвётся через {{burn}} с, от новых ударов раньше, от сильного удара сразу. {{damage}} урона и толчок всем в {{radius}} м.",
  Portal: "Портал",
  "In through one ring, out of the other. Projectiles and crates too.": "Вход в одно кольцо, выход из другого. Снаряды и ящики тоже.",
  "Jump pads": "Прыжковые площадки",
  "Throw you to the blue circle.": "Забрасывают в синий круг.",
  Rift: "Разлом",
  "Glows for {{warn}} s, then erupts: {{damage}} damage every {{tick}} s to whoever stands on it.":
    "Светится {{warn}} с, затем извергается: {{damage}} урона каждые {{tick}} с всем, кто на нём стоит.",
  "No CD": "Без КД",
  "Every button but the basic attack ready again right away (LMB keeps its cooldown, and Tala's drum still reloads), on or off":
    "Все кнопки, кроме базовой атаки, сразу готовы снова (у ЛКМ перезарядка остаётся, барабан Tala всё так же перезаряжается); вкл/выкл",
  "Full energy": "Полная энергия",
  "The energy bar always full: ultimates and EX whenever you like, on or off": "Шкала энергии всегда полна: ультимейты и EX когда угодно; вкл/выкл",
  Strafe: "Стрейф",
  "The dummy walks from side to side": "Манекен ходит из стороны в сторону",
  Shoots: "Стрельба",
  "The dummy shoots at you whenever you are within its reach ({{range}} m): a slow shot to learn to step out of": "Манекен стреляет в вас, пока вы в пределах его дальности ({{range}} м): медленный выстрел, чтобы учиться уходить от него",
  "Death zone": "Зона смерти",
  "The sudden death zone, on or off": "Зона внезапной смерти; вкл/выкл",
  "Reset arena": "Сброс арены",
  "Put the arena back as it was: crates, barrels, walls": "Вернуть арену как было: ящики, бочки, стены",
  Lab: "Лаборатория",
  "The mechanics lab (floor surfaces, bumpers, portals) or the arena": "Лаборатория механик (покрытия пола, отбойники, порталы) или арена",
  "LMB reach": "Зона ЛКМ",
  "Basic attacks drawn on the floor (the wind-up and the reach of the blow), as no fight draws them, on or off":
    "Базовые атаки на полу (подготовка и зона удара), которых нет ни в одном бою; вкл/выкл",
  "Whose kit the table shows: yours, or the sparring bot's (or any other, for the next range)":
    "Чей набор показывает таблица: ваш, спарринг-бота (или любой другой — для следующего захода на полигон)",
  "Every number of the kit, live. Health counts from the next Reset arena (5). Copy changes gives them as path: before → after.":
    "Все числа набора, вживую. Здоровье применяется со следующего сброса арены (5). «Копировать изменения» выдаёт их как путь: было → стало.",
  "Which way the picture jumps when your hit lands.": "Куда дёргается картинка, когда ваш удар попадает.",
  Direction: "Направление",
  "With the blow": "По удару",
  Against: "Против",
  Range: "Полигон",
  "Damage per second to the opponent, the last hit, the total, and the damage you have taken":
    "Урон в секунду по противнику, последний удар, всего и полученный вами урон",
  dps: "урон/с",
  last: "посл.",
  total: "всего",
  taken: "получено",
  "Unfold the panel": "Развернуть панель",
  "Fold the panel": "Свернуть панель",
  Unfold: "Развернуть",
  Fold: "Свернуть",
  "Who stands across: the dummy, or a bot that fights back (the range restarts)": "Кто стоит напротив: манекен или бот, который даёт сдачи (полигон перезапустится)",
  You: "Вы",
  "The champion you play (the range restarts with it, its settings kept)": "Чемпион, за которого вы играете (полигон перезапустится с ним, настройки сохранятся)",
  Ally: "Союзник",
  None: "Нет",
  "A dummy on your side too: for heals, shields and what passes through an ally (the range restarts)": "Манекен и на вашей стороне: для лечения, щитов и того, что проходит сквозь союзника (полигон перезапустится)",
  Opponent: "Противник",
  Dummy: "Манекен",
  Kit: "Набор",
  changed: "изменено",
  "Reset tab": "Сбросить вкладку",
  "Reset all": "Сбросить всё",
  "Copy the changed values as JSON, to write the ones worth keeping into the code":
    "Скопировать изменённые значения как JSON, чтобы удачные перенести в код",
  "Copy changes": "Копировать изменения",
  "Click to type a value (the raw number)": "Нажмите, чтобы ввести значение (само число)",
  "Reset {{what}}": "Сбросить: {{what}}",
  "Back to the default": "Вернуть по умолчанию",

  // ui/abilityText.ts
  "Works with:": "Работает с:",
  "full energy bar": "вся шкала энергии",
  "{{n}} energy": "{{n}} энергии",
  "{{n}} s cooldown": "перезарядка {{n}} с",

  // ui/loading.ts: in the markup of the descriptions, its numbers filled in
  "Tip: knock a foe into stone and they are [stun] for {{{stun}} s} and take {{{damage}} damage}.":
    "Совет: отбросьте врага в камень — он получит [stun] на {{{stun}} с} и {{{damage}} урона}.",
  "Tip: wood gives. A foe knocked into it is not stunned, only [slow], and takes {{{damage}} damage}.":
    "Совет: дерево поддаётся. Отброшенный в него враг не оглушён, только [slow], и получает {{{damage}} урона}.",
  "Tip: every attack shows its wind-up on the ground. Step out of it.": "Совет: подготовка каждой атаки видна на земле. Выйдите из неё.",
  "Tip: hold the stone dais alone and each of you on it charges {{{rate}} energy} a second.":
    "Совет: удерживайте каменный помост без врагов — каждый из вас на нём получает {{{rate}} энергии} в секунду.",
  "Tip: hold Shift with a button that has an EX mark to play its EX version for {{{cost}} energy}.":
    "Совет: зажмите Shift с кнопкой со значком EX, чтобы применить EX-версию за {{{cost}} энергии}.",
  "Tip: press C to cancel a wind-up. Its cooldown is not spent.": "Совет: нажмите C, чтобы отменить подготовку. Перезарядка не тратится.",
  "Tip: behind a concrete wall the enemy loses sight of you.": "Совет: за бетонной стеной враг вас не видит.",
  "Tip: wood breaks, stone does not. Crates can be pushed and thrown at the enemy.": "Совет: дерево ломается, камень — нет. Ящики можно толкать и бросать во врага.",
  "Tip: break the orb in the middle for {{{heal}} health} and {{{energy}} energy}.":
    "Совет: разбейте сферу в центре — получите {{{heal}} здоровья} и {{{energy}} энергии}.",
  "Tip: E is control: it holds, moves or shuts down your foe.": "Совет: E — это контроль: держит, двигает или выключает врага.",

  // App.tsx
  "Online · {{format}} against bots ({{level}})": "Онлайн · {{format}} против ботов ({{level}})",
  "Online · {{format}}": "Онлайн · {{format}}",
  "{{format}} against bots ({{level}})": "{{format}} против ботов ({{level}})",
  "Waiting for the other players": "Ждём остальных игроков",

  // net/useServerRoom.ts
  "That team is full.": "В этой команде нет мест.",
  "The room is in a match: change it when it is over.": "В комнате идёт матч: меняйте её, когда он закончится.",

  // ui/EndScreen.tsx (rematch)
  "Everyone is waiting: Rematch!": "Все ждут: реванш!",
  "Waiting for the others to confirm…": "Ждём, пока подтвердят остальные…",

  // ui/Menu.tsx (home)
  "Quick match": "Быстрый матч",
  "Direct rooms: no quick match": "Комнаты по ссылке: без быстрого матча",
  "{{count}} online": "{{count}} в сети",
  "{{count}} searching": "{{count}} в поиске",
  "{{count}} rooms": "комнат: {{count}}",
  "Server offline: trying again": "Сервер недоступен: пробуем снова",
  "Connecting to the server…": "Подключаемся к серверу…",
  Searching: "Поиск",
  "{{count}} searching {{format}}": "{{count}} ищут {{format}}",
  "The quick match needs the game server": "Для быстрого матча нужен игровой сервер",
  "{{count}} open · create or join": "открыто: {{count}} · создать или войти",
  "Create or join": "Создать или войти",
  "Vs bots · training range": "Против ботов · полигон",

  // ui/MatchFound.tsx
  "Match found": "Матч найден",
  "Starts in {{n}}": "Начало через {{n}}",

  // ui/NameField.tsx
  "Your name, as other players see it": "Ваше имя, каким его видят другие игроки",
  "Your name": "Ваше имя",

  // ui/Practice.tsx
  Practice: "Тренировка",
  Back: "Назад",
  "You against a bot": "Вы против бота",
  "You and a bot ally against two bots": "Вы и бот-союзник против двух ботов",
  "You and two bot allies against three bots": "Вы и два бота-союзника против трёх ботов",
  "Opens on the mechanics lab: 6 switches to the arena": "Открывается в лаборатории механик: 6 переключает на арену",

  // ui/RoomLobby.tsx
  "Starting…": "Начинаем…",
  Private: "Закрытая",
  Public: "Открытая",
  Spectators: "Зрители",
  "Nobody watching": "Никто не смотрит",
  "Seats taken": "Занято мест",
  "{{name}} is the host and sets the room up": "{{name}} — хост и настраивает комнату",
  "Your team": "Ваша команда",
  "Team 1": "Команда 1",
  "Team 2": "Команда 2",
  "{{count}} ready": "готовы: {{count}}",
  "Open seat: a bot ally plays it": "Свободное место: за него играет бот-союзник",
  "Sit here": "Сесть сюда",
  "Move here": "Пересесть",
  Away: "Отошёл",
  Picking: "Выбирает",
  Bot: "Бот",
  "Picked at the start": "Выбирается при старте",
  "A match is being played: the room waits for it to end.": "Идёт матч: комната ждёт его конца.",
  "Every seat is taken: you watch until one is free.": "Все места заняты: вы смотрите, пока одно не освободится.",
  "Take a seat": "Занять место",
  Start: "Начать",
  "{{name}} starts the match.": "Матч начинает {{name}}.",
  "Ready ✓": "Готов ✓",
  "Waiting for {{count}} more to take a seat": "Ждём, пока сядут ещё {{count}}",
  "Starts when everyone is ready": "Начнётся, когда все будут готовы",
  "Room chat": "Чат комнаты",
  "Say hello: everyone in the room reads it.": "Поздоровайтесь: это прочтут все в комнате.",
  "Say something…": "Напишите что-нибудь…",

  // ui/Rooms.tsx
  Rooms: "Комнаты",
  "Vs bots": "Против ботов",
  Bots: "Боты",
  Watch: "Смотреть",
  Players: "Игроки",
  "Open seat": "Свободное место",
  "{{name}}'s room": "Комната {{name}}",
  "{{count}} open": "открыто: {{count}}",
  "Server offline": "Сервер недоступен",
  "Hide full": "Скрыть полные",
  "No open rooms yet": "Открытых комнат пока нет",
  "Make the first one, or join a friend's room by its code.": "Создайте первую или войдите в комнату друга по её коду.",
  "Join by code": "Войти по коду",
  Show: "Показать",
  "Any format": "Любой формат",
  "Any opponent": "Любой соперник",
  "{{taken}} of {{seats}} seats": "мест: {{taken}} из {{seats}}",
  "No room matches these filters.": "Под эти фильтры комнат нет.",
  "Host: {{name}}": "Хост: {{name}}",
  "vs bots": "против ботов",
  "vs players": "против игроков",
  "{{count}} watching": "смотрят: {{count}}",
  Playing: "Идёт матч",
  "Every seat is taken: you would watch": "Все места заняты: вы будете зрителем",
  "Room name": "Название комнаты",
  "Vs players": "Против игроков",
  "Private room": "Закрытая комната",
  "Not in the list: friends come in by its code or its link": "Её нет в списке: друзья входят по коду или по ссылке",
  Create: "Создать",
  Code: "Код",

  // ui/RichText.tsx (a status's popup)
  Debuff: "Ослабление",
  Buff: "Усиление",
  Stance: "Стойка",

  // ui/menuParts.tsx
  Format: "Формат",
  "Any arena": "Любая арена",
  "{{count}} arenas": "арен: {{count}}",
  "Arenas you accept": "Арены, на которых готовы играть",
  Choose: "Выбрать",
  "The match is played on one of them. None picked: any arena.": "Матч пройдёт на одной из них. Ни одна не выбрана — любая арена.",
  Done: "Готово",
  Random: "Случайный",
  "A champion drawn when the match starts": "Чемпион выпадет при старте матча",

  // ui/Menu.tsx (the random pick)
  "Random pick": "Случайный выбор",
  "A champion is drawn when the match starts. Until then nobody knows who it is, you included.":
    "Чемпион выпадет при старте матча. До тех пор никто не знает, кто это, даже вы.",
};
