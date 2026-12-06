import React, { useEffect, useMemo, useRef, useState } from 'react';
import { LayoutChangeEvent, View } from 'react-native';
import { AlphaType, Canvas, ColorType, Image, Skia, SkImage } from '@shopify/react-native-skia';
import { CDG_HEIGHT, CDG_WIDTH, CdgDecoder } from './cdgDecoder';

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

  const height = (width * CDG_HEIGHT) / CDG_WIDTH;
  return (
    <View
      style={{ width: '100%', height, backgroundColor: '#000', borderRadius: 8, overflow: 'hidden' }}
      onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
    >
      {width > 0 && image && (
        <Canvas style={{ width, height }}>
          <Image image={image} x={0} y={0} width={width} height={height} fit="fill" />
        </Canvas>
      )}
    </View>
  );
}
