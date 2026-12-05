// The distance words of a Russian description (packages/content/src/rich.ts: DISTANCE_WORDS), each standing for the
// English word whose band it names. A Russian phrase is declined to fit its sentence, so a band has several forms;
// i18n.test.ts holds a translated description to the same bands as the English one. A new form goes in here.

import type { DistanceWord } from "@smash/content";

export const RU_DISTANCE: Readonly<Record<string, DistanceWord>> = {
  // How far: a shot, a blink or a dash, a point it can be cast at.
  "ближняя дистанция": "short range",
  "ближней дистанции": "short range",
  "ближнюю дистанцию": "short range",
  недалеко: "a short way",
  "короткий рывок": "a short way",
  "небольшое расстояние": "a short way",
  "средняя дистанция": "mid range",
  "средней дистанции": "mid range",
  "среднюю дистанцию": "mid range",
  "приличное расстояние": "a fair way",
  "приличном расстоянии": "a fair way",
  "дальняя дистанция": "long range",
  "дальней дистанции": "long range",
  "дальнюю дистанцию": "long range",
  далеко: "long range",
  "очень дальняя дистанция": "very long range",
  "очень дальней дистанции": "very long range",
  "очень дальнюю дистанцию": "very long range",
  "очень далеко": "very long range",
  // How big: an area round the caster or a point, a wall's length.
  вплотную: "close",
  "совсем рядом": "close",
  "малый круг": "a small circle",
  "малом круге": "a small circle",
  "малого круга": "a small circle",
  вокруг: "around",
  поблизости: "nearby",
  "широкий круг": "a wide circle",
  "широком круге": "a wide circle",
  "широкого круга": "a wide circle",
  широкая: "wide",
  широкую: "wide",
  широкий: "wide",
  широкой: "wide",
  // How hard a shove.
  лёгкий: "light",
  лёгкое: "light",
  мощный: "heavy",
  мощное: "heavy",
  мощным: "heavy",
};
