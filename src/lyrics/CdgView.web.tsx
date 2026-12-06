import React, { useEffect, useRef } from 'react';
import { View } from 'react-native';
import { CDG_HEIGHT, CDG_WIDTH, CdgDecoder } from './cdgDecoder';

type Props = { decoder: CdgDecoder; getPositionMs: () => number };

const FRAME_MS = 50;

/**
 * Desktop version of the CDG screen: draws into an HTML canvas and lets the
 * browser scale it smoothly. The CDG border is cropped like on Android.
 */
export function CdgView({ decoder, getPositionMs }: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const getPosition = useRef(getPositionMs);
  getPosition.current = getPositionMs;

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    decoder.reset();
    const frame = ctx.createImageData(CDG_WIDTH, CDG_HEIGHT);
    const rgba = new Uint8Array(frame.data.buffer);
    const draw = () => {
      if (!decoder.seekTo(getPosition.current()) && decoder.position > 0) return;
      decoder.toRGBA(rgba);
      ctx.putImageData(frame, -6, -12); // hide the 6 px / 12 px border
    };
    draw();
    const id = setInterval(draw, FRAME_MS);
    return () => clearInterval(id);
  }, [decoder]);

  return (
    <View style={{ width: '100%', maxWidth: 900, alignSelf: 'center', aspectRatio: 288 / 192, backgroundColor: '#000', borderRadius: 8, overflow: 'hidden' }}>
      <canvas ref={canvasRef} width={288} height={192} style={{ width: '100%', height: '100%', imageRendering: 'auto' }} />
    </View>
  );
}
