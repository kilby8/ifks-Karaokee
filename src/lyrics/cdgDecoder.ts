/**
 * CD+G (karaoke graphics) decoder.
 *
 * A .cdg file is a stream of 24-byte packets played at 300 packets a second.
 * Each packet draws on a 300x216 screen of 4-bit colour indexes with a
 * 16-colour palette. The decoder keeps that screen as state and replays
 * packets up to the song position; seeking backwards replays from the start.
 */

export const CDG_WIDTH = 300;
export const CDG_HEIGHT = 216;
export const CDG_PACKETS_PER_SECOND = 300;
const PACKET_SIZE = 24;
const TILE_W = 6;
const TILE_H = 12;
const CDG_COMMAND = 0x09;

const MEMORY_PRESET = 1;
const BORDER_PRESET = 2;
const TILE_NORMAL = 6;
const SCROLL_PRESET = 20;
const SCROLL_COPY = 24;
const DEFINE_TRANSPARENT = 28;
const COLORS_LOW = 30;
const COLORS_HIGH = 31;
const TILE_XOR = 38;

/** Number of packets that should have been played at a song position. */
export function packetsAt(positionMs: number) {
  return Math.max(0, Math.floor((positionMs * CDG_PACKETS_PER_SECOND) / 1000));
}

export class CdgDecoder {
  /** Colour index (0-15) for each pixel, row by row. */
  readonly pixels = new Uint8Array(CDG_WIDTH * CDG_HEIGHT);
  /** 16 colours as [r, g, b] 0-255. */
  readonly palette = new Uint8Array(16 * 3);
  /** Fine scroll offsets in pixels, applied when drawing the visible area. */
  hOffset = 0;
  vOffset = 0;
  /** Packets applied so far. */
  position = 0;
  /** Bumped whenever the picture may have changed. */
  version = 0;
  private readonly count: number;

  constructor(private readonly data: Uint8Array) {
    this.count = Math.floor(data.length / PACKET_SIZE);
  }

  get packetCount() {
    return this.count;
  }

  get durationMs() {
    return (this.count * 1000) / CDG_PACKETS_PER_SECOND;
  }

  reset() {
    this.pixels.fill(0);
    this.palette.fill(0);
    this.hOffset = 0;
    this.vOffset = 0;
    this.position = 0;
    this.version += 1;
  }

  /** Brings the screen to the given song position. Returns true if it changed. */
  seekTo(positionMs: number): boolean {
    const target = Math.min(this.count, packetsAt(positionMs));
    if (target === this.position) return false;
    if (target < this.position) this.reset();
    const before = this.version;
    for (let i = this.position; i < target; i += 1) this.applyPacket(i);
    this.position = target;
    return this.version !== before;
  }

  private applyPacket(index: number) {
    const base = index * PACKET_SIZE;
    const d = this.data;
    if ((d[base] & 0x3f) !== CDG_COMMAND) return;
    const instruction = d[base + 1] & 0x3f;
    const at = (n: number) => d[base + 4 + n] & 0x3f;
    switch (instruction) {
      case MEMORY_PRESET:
        // Discs repeat this packet several times for safety; only the first matters.
        if ((at(1) & 0x0f) === 0) {
          this.pixels.fill(at(0) & 0x0f);
          this.version += 1;
        }
        break;
      case BORDER_PRESET:
        this.fillBorder(at(0) & 0x0f);
        break;
      case TILE_NORMAL:
      case TILE_XOR:
        this.drawTile(base + 4, instruction === TILE_XOR);
        break;
      case SCROLL_PRESET:
      case SCROLL_COPY:
        this.scroll(at(0) & 0x0f, at(1), at(2), instruction === SCROLL_COPY);
        break;
      case COLORS_LOW:
      case COLORS_HIGH:
        this.loadColors(base + 4, instruction === COLORS_HIGH ? 8 : 0);
        break;
      case DEFINE_TRANSPARENT:
      default:
        break;
    }
  }

  private fillBorder(color: number) {
    const p = this.pixels;
    for (let y = 0; y < CDG_HEIGHT; y += 1) {
      const row = y * CDG_WIDTH;
      if (y < TILE_H || y >= CDG_HEIGHT - TILE_H) {
        p.fill(color, row, row + CDG_WIDTH);
      } else {
        p.fill(color, row, row + TILE_W);
        p.fill(color, row + CDG_WIDTH - TILE_W, row + CDG_WIDTH);
      }
    }
    this.version += 1;
  }

  private drawTile(at: number, xor: boolean) {
    const d = this.data;
    const color0 = d[at] & 0x0f;
    const color1 = d[at + 1] & 0x0f;
    const row = d[at + 2] & 0x1f;
    const col = d[at + 3] & 0x3f;
    const x0 = col * TILE_W;
    const y0 = row * TILE_H;
    if (x0 + TILE_W > CDG_WIDTH || y0 + TILE_H > CDG_HEIGHT) return;
    for (let y = 0; y < TILE_H; y += 1) {
      const bits = d[at + 4 + y] & 0x3f;
      const offset = (y0 + y) * CDG_WIDTH + x0;
      for (let x = 0; x < TILE_W; x += 1) {
        const on = (bits >> (5 - x)) & 1;
        const color = on ? color1 : color0;
        const i = offset + x;
        this.pixels[i] = xor ? (this.pixels[i] ^ color) & 0x0f : color;
      }
    }
    this.version += 1;
  }

  private loadColors(at: number, first: number) {
    for (let i = 0; i < 8; i += 1) {
      const high = this.data[at + i * 2] & 0x3f;
      const low = this.data[at + i * 2 + 1] & 0x3f;
      const r = (high & 0x3c) >> 2;
      const g = ((high & 0x03) << 2) | ((low & 0x30) >> 4);
      const b = low & 0x0f;
      const o = (first + i) * 3;
      this.palette[o] = r * 17;
      this.palette[o + 1] = g * 17;
      this.palette[o + 2] = b * 17;
    }
    this.version += 1;
  }

  private scroll(fill: number, hScroll: number, vScroll: number, copy: boolean) {
    const hCmd = (hScroll & 0x30) >> 4;
    const vCmd = (vScroll & 0x30) >> 4;
    this.hOffset = Math.min(hScroll & 0x07, TILE_W - 1);
    this.vOffset = Math.min(vScroll & 0x0f, TILE_H - 1);
    const dx = hCmd === 1 ? TILE_W : hCmd === 2 ? -TILE_W : 0;
    const dy = vCmd === 1 ? TILE_H : vCmd === 2 ? -TILE_H : 0;
    if (dx !== 0 || dy !== 0) {
      const src = this.pixels.slice();
      for (let y = 0; y < CDG_HEIGHT; y += 1) {
        for (let x = 0; x < CDG_WIDTH; x += 1) {
          let sx = x - dx;
          let sy = y - dy;
          let color: number;
          if (copy) {
            sx = (sx + CDG_WIDTH) % CDG_WIDTH;
            sy = (sy + CDG_HEIGHT) % CDG_HEIGHT;
            color = src[sy * CDG_WIDTH + sx];
          } else if (sx < 0 || sx >= CDG_WIDTH || sy < 0 || sy >= CDG_HEIGHT) {
            color = fill;
          } else {
            color = src[sy * CDG_WIDTH + sx];
          }
          this.pixels[y * CDG_WIDTH + x] = color;
        }
      }
    }
    this.version += 1;
  }

  /**
   * Writes the screen as opaque RGBA (300x216x4 bytes). The border stays put
   * and the inner area is shifted by the fine scroll offsets.
   */
  toRGBA(out = new Uint8Array(CDG_WIDTH * CDG_HEIGHT * 4)): Uint8Array {
    const p = this.pixels;
    const pal = this.palette;
    for (let y = 0; y < CDG_HEIGHT; y += 1) {
      const inner = y >= TILE_H && y < CDG_HEIGHT - TILE_H;
      for (let x = 0; x < CDG_WIDTH; x += 1) {
        let src = y * CDG_WIDTH + x;
        if (inner && x >= TILE_W && x < CDG_WIDTH - TILE_W) {
          const sx = Math.min(x + this.hOffset, CDG_WIDTH - 1);
          const sy = Math.min(y + this.vOffset, CDG_HEIGHT - 1);
          src = sy * CDG_WIDTH + sx;
        }
        const c = p[src] * 3;
        const o = (y * CDG_WIDTH + x) * 4;
        out[o] = pal[c];
        out[o + 1] = pal[c + 1];
        out[o + 2] = pal[c + 2];
        out[o + 3] = 255;
      }
    }
    return out;
  }
}
