import { ABILITY_SLOTS, getChampion, type AbilitySlot } from "@smash/content";
import type { PlayerInput } from "@smash/sim";

const KEY_SLOTS: Record<string, AbilitySlot> = { Space: "mobility", KeyQ: "q", KeyE: "e", KeyR: "companion", KeyX: "ultimate" };
const MOVE_KEYS = new Set(["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]);
// PointerEvent.button uses left / middle / right. PointerEvent.buttons uses bits left / right / middle.
const BUTTONS: readonly [number, AbilitySlot][] = [[1, "primary"], [4, "companion"], [2, "secondary"]];

export class MatchInput {
  // F sends the same slot and EX bit as Shift + its button. This avoids Firefox's Shift + RMB menu.
  private readonly exSlot?: AbilitySlot;

  constructor(champion?: string) {
    if (champion) {
      const kit = getChampion(champion).abilities;
      this.exSlot = ABILITY_SLOTS.find(slot => kit[slot]?.ex && !kit[slot]?.ex?.shiftOnly);
    }
  }

  private slotFor(code: string): AbilitySlot | undefined {
    return code === "KeyF" ? this.exSlot : KEY_SLOTS[code];
  }

  private readonly keys = new Set<string>();
  private readonly presses: { slot: AbilitySlot; ex: boolean }[] = [];
  // Keep physical button state across focus changes. Only presses made on the canvas may count as held.
  private buttons = 0;
  private activeButtons = 0;
  private cancel = false;
  private suspended = false;

  get menuOpen(): boolean { return this.suspended; }

  setMenuOpen(open: boolean): void {
    this.suspended = open;
    if (open) this.clear();
  }

  clear(): void {
    this.keys.clear();
    this.presses.length = 0;
    this.cancel = false;
    this.activeButtons = 0;
  }

  /**
   * Forgets the presses and the cancel made so far, keeping what is held: a pause for a lost connection (ADR 0055)
   * does not save up casts for the instant the fight goes on, while a key still held walks on as it did.
   */
  dropEdges(): void {
    this.presses.length = 0;
    this.cancel = false;
  }

  keyDown(code: string, repeat: boolean, shift = false): void {
    if (this.suspended) return;
    if (MOVE_KEYS.has(code)) this.keys.add(code);
    if (repeat) return;
    if (code === "KeyC") this.cancel = true;
    const slot = this.slotFor(code);
    if (slot) {
      this.keys.add(code);
      this.presses.push({ slot, ex: shift || code === "KeyF" });
    }
  }

  keyUp(code: string): void { this.keys.delete(code); }

  pointer(buttons: number, overCanvas: boolean, button?: number, shift = false): void {
    const down = (buttons & ~this.buttons) | (button === undefined ? 0 : BUTTONS[button]?.[0] ?? 0);
    this.buttons = buttons;
    this.activeButtons &= buttons;
    if (!overCanvas || this.suspended) return;
    this.activeButtons |= down;
    for (const [bit, slot] of BUTTONS) {
      if (down & bit) this.presses.push({ slot, ex: shift });
    }
  }

  /**
   * The movement keys held, as a world direction of length 1 (or 0): what the champion walks, and what moves the camera
   * in free look. `turned`: the view is turned half round (turnedView.ts), so W is toward the top of the screen, +z.
   */
  moveDir(turned = false): { x: number; z: number } {
    const k = this.keys;
    const way = turned ? -1 : 1;
    const x = way * (Number(k.has("KeyD") || k.has("ArrowRight")) - Number(k.has("KeyA") || k.has("ArrowLeft"))) || 0;
    const z = way * (Number(k.has("KeyS") || k.has("ArrowDown")) - Number(k.has("KeyW") || k.has("ArrowUp"))) || 0;
    const length = Math.hypot(x, z);
    return length ? { x: x / length, z: z / length } : { x: 0, z: 0 };
  }

  /** `turned`: as for `moveDir`. */
  read(aim: PlayerInput["aim"], turned = false): PlayerInput {
    const k = this.keys;
    const made = this.presses.splice(0);
    const cancel = this.cancel;
    this.cancel = false;
    const held: AbilitySlot[] = [];
    for (const code of k) {
      const slot = this.slotFor(code);
      if (slot && !held.includes(slot)) held.push(slot);
    }
    for (const [bit, slot] of BUTTONS) if (this.activeButtons & bit && !held.includes(slot)) held.push(slot);
    return {
      move: this.moveDir(turned),
      aim: { ...aim }, press: made.map((p) => p.slot), ex: made.filter((p) => p.ex).map((p) => p.slot),
      holdPrimary: (this.activeButtons & 1) !== 0, held, cancel,
    };
  }
}
