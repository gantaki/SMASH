import type { SurfaceKind } from "@smash/content";

/** Each floor surface's name and description in Russian (packages/content/src/lab.ts). Its numbers are the content's: change them together. */
export const RU_SURFACES: Readonly<Record<SurfaceKind, { name: string; description: string }>> = {
  stone: { name: "Камень", description: "Обычный пол." },
  ice: {
    name: "Лёд",
    description: "Разгон и остановка занимают в шесть раз дольше, толчок уносит на 75% дальше и продолжает скользить, ящики скользят.",
  },
  water: { name: "Мелководье", description: "Замедляет на 15%, гасит горение, толчки короче." },
  mud: { name: "Грязь", description: "Замедляет на 40%, толчки вдвое короче." },
  hot: { name: "Раскалённый камень", description: "Поджигает: 4 урона в секунду, пока стоите на нём, и ещё секунду после." },
  conveyor: { name: "Конвейер", description: "Везёт всё, что на нём, по стрелкам со скоростью 2,5 м/с." },
  canal: {
    name: "Канал",
    description: "Вода по колено и течёт: уносит всё вниз по течению со скоростью 2,5 м/с, замедляет на 15%, гасит горение, толчки короче.",
  },
  grass: { name: "Высокая трава", description: "Враги не видят вас в траве, если не подошли вплотную." },
};
