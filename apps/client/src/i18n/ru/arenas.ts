import type { ArenaId } from "@smash/content";

/** Each arena's name and description in Russian (packages/content/src/arenas.ts). */
export const RU_ARENAS: Readonly<Record<ArenaId, { name: string; description: string }>> = {
  thunder: {
    name: "Двор грома",
    description: "Удар по барабану запускает волну от второго через сферу. Уклонитесь или отскочите на волне.",
  },
  classic: {
    name: "Каменная арена",
    description: "Изгороди скрывают бойцов, но пропускают выстрелы. Площадки перебрасывают через изгороди. Сфера в центре.",
  },
  forge: {
    name: "Кузня",
    description: "Огненные желоба у сферы вспыхивают по очереди. На флангах и у старта — шипы.",
  },
  frost: {
    name: "Ледяные врата",
    description: "На льду легко скользить. Угловые врата ведут в противоположный угол. По краям — шипы.",
  },
  press: {
    name: "Пресс",
    description: "Во внезапной смерти стены с шипами сходятся к центру и давят бойцов.",
  },
  quay: {
    name: "Мельничная набережная",
    description: "Каналы уносят бойцов в разные стороны. На берегах — осколки и площадки для прыжка к сфере.",
  },
};
