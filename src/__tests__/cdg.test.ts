import { CDG_HEIGHT, CDG_WIDTH, CdgDecoder, packetsAt } from '../lyrics/cdgDecoder';

function packet(instruction: number, data: number[]) {
  const p = new Uint8Array(24);
  p[0] = 0x09;
  p[1] = instruction;
  data.forEach((v, i) => (p[4 + i] = v));
  return p;
}
const join = (packets: Uint8Array[]) => {
  const out = new Uint8Array(packets.length * 24);
  packets.forEach((p, i) => out.set(p, i * 24));
  return out;
};
/** Colour table entry for 4-bit r, g, b. */
const color = (r: number, g: number, b: number) => [(r << 2) | (g >> 2), ((g & 3) << 4) | b];
const empty = () => new Uint8Array(24); // a non-CDG packet (does nothing)

const palette = packet(30, [...color(0, 0, 0), ...color(15, 0, 0), ...color(0, 15, 0), ...color(0, 0, 15), ...Array(8).fill(0)]);
const px = (d: CdgDecoder, x: number, y: number) => d.pixels[y * CDG_WIDTH + x];

describe('CDG decoder', () => {
  it('maps song time to packets (300 a second)', () => {
    expect(packetsAt(0)).toBe(0);
    expect(packetsAt(1000)).toBe(300);
    expect(packetsAt(10)).toBe(3);
  });

  it('loads colours, clears the screen and draws a tile', () => {
    const tileRows = [0b100000, 0b010000, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0b111111];
    const data = join([palette, packet(1, [2, 0]), packet(6, [2, 1, 3, 4, ...tileRows])]);
    const d = new CdgDecoder(data);
    expect(d.seekTo(10)).toBe(true); // 3 packets
    const x0 = 4 * 6;
    const y0 = 3 * 12;
    expect(px(d, 0, 0)).toBe(2);
    expect(px(d, x0, y0)).toBe(1);
    expect(px(d, x0 + 1, y0)).toBe(2);
    expect(px(d, x0 + 1, y0 + 1)).toBe(1);
    expect(px(d, x0 + 5, y0 + 11)).toBe(1);
    const rgba = d.toRGBA();
    const o = (y0 * CDG_WIDTH + x0) * 4;
    expect(Array.from(rgba.slice(o, o + 4))).toEqual([255, 0, 0, 255]);
    expect(Array.from(rgba.slice(0, 4))).toEqual([0, 255, 0, 255]);
  });

  it('xors tiles and fills the border', () => {
    const all = Array(12).fill(0b111111);
    const data = join([packet(1, [1, 0]), packet(38, [0, 2, 1, 1, ...all]), packet(2, [3])]);
    const d = new CdgDecoder(data);
    d.seekTo(10);
    expect(px(d, 6, 12)).toBe(3); // 1 xor 2
    expect(px(d, 20, 20)).toBe(1);
    expect(px(d, 0, 100)).toBe(3); // left border
    expect(px(d, 150, CDG_HEIGHT - 1)).toBe(3); // bottom border
    expect(px(d, 150, 100)).toBe(1);
  });

  it('ignores repeated memory presets and non-CDG packets', () => {
    const d = new CdgDecoder(join([packet(1, [5, 0]), empty(), packet(1, [7, 1])]));
    expect(d.seekTo(10)).toBe(true);
    expect(px(d, 100, 100)).toBe(5);
  });

  it('scrolls with preset fill and with wrap-around copy', () => {
    const tile = (c: number) => packet(6, [0, c, 1, 1, ...Array(12).fill(0b111111)]);
    const preset = new CdgDecoder(join([tile(4), packet(20, [9, 0x10, 0])]));
    preset.seekTo(10);
    expect(px(preset, 12, 12)).toBe(4); // moved right by one tile
    expect(px(preset, 0, 0)).toBe(9); // vacated column filled

    const copy = new CdgDecoder(join([packet(6, [0, 4, 0, 0, ...Array(12).fill(0b111111)]), packet(24, [0, 0, 0x20])]));
    copy.seekTo(10);
    expect(px(copy, 0, CDG_HEIGHT - 12)).toBe(4); // scrolled up and wrapped to the bottom
  });

  it('replays from the start when seeking backwards', () => {
    const d = new CdgDecoder(join([packet(1, [1, 0]), packet(1, [2, 0])]));
    d.seekTo(10);
    expect(px(d, 50, 50)).toBe(2);
    d.seekTo(4); // only the first packet
    expect(px(d, 50, 50)).toBe(1);
    expect(d.seekTo(4)).toBe(false);
    expect(d.packetCount).toBe(2);
  });
});
