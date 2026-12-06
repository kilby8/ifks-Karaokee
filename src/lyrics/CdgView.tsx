import React, { useEffect, useMemo, useRef, useState } from 'react';
import { LayoutChangeEvent, View } from 'react-native';
import { AlphaType, Canvas, ColorType, Image, Skia, SkImage } from '@shopify/react-native-skia';
import { CDG_HEIGHT, CDG_WIDTH, CdgDecoder } from './cdgDecoder';

// The border (6 px each side, 12 px top and bottom) is usually blank, so only
// the 288x192 picture area is shown, scaled up to the view's width.
const VISIBLE_W = 288;
const VISIBLE_H = 192;
const BORDER_X = 6;
const BORDER_Y = 12;
// Mitchell cubic filtering smooths the low-resolution CDG pixels when scaled up.
const SMOOTH = { B: 1 / 3, C: 1 / 3 };

type Props = {
  /** The decoded .cdg file. */
  decoder: CdgDecoder;
  /** Current song position in milliseconds. Read about 20 times a second. */
  getPositionMs: () => number;
};

const FRAME_MS = 50;

/**
 * Draws CD+G karaoke graphics in sync with the song. It redraws on its own
 * timer, so the rest of the console does not re-render 20 times a second.
 */
export function CdgView({ decoder, getPositionMs }: Props) {
  const [width, setWidth] = useState(0);
  const [image, setImage] = useState<SkImage | null>(null);
  const rgba = useMemo(() => new Uint8Array(CDG_WIDTH * CDG_HEIGHT * 4), []);
  const getPosition = useRef(getPositionMs);
  getPosition.current = getPositionMs;

  useEffect(() => {
    decoder.reset();
    const draw = () => {
      if (!decoder.seekTo(getPosition.current()) && decoder.position > 0) return;
      decoder.toRGBA(rgba);
      const data = Skia.Data.fromBytes(rgba);
      const next = Skia.Image.MakeImage(
        { width: CDG_WIDTH, height: CDG_HEIGHT, colorType: ColorType.RGBA_8888, alphaType: AlphaType.Opaque },
        data,
        CDG_WIDTH * 4
      );
      setImage(next);
    };
    draw();
    const id = setInterval(draw, FRAME_MS);
    return () => clearInterval(id);
  }, [decoder, rgba]);

  const height = (width * VISIBLE_H) / VISIBLE_W;
  const scale = width / VISIBLE_W;
  return (
    <View
      style={{ width: '100%', height, backgroundColor: '#000', borderRadius: 8, overflow: 'hidden' }}
      onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
    >
      {width > 0 && image && (
        <Canvas style={{ width, height }}>
          <Image
            image={image}
            x={-BORDER_X * scale}
            y={-BORDER_Y * scale}
            width={CDG_WIDTH * scale}
            height={CDG_HEIGHT * scale}
            fit="fill"
            sampling={SMOOTH}
          />
        </Canvas>
      )}
    </View>
  );
}
