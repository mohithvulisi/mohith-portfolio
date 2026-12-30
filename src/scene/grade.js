// The colour grade. It is part of the tone curve, so every material gets it
// without another pass over the frame. Printed pages and covers opt out of tone
// mapping (toneMapped: false) and keep the colours they were drawn in.

import { ShaderChunk } from "three";

const CUSTOM = "vec3 CustomToneMapping( vec3 color ) { return color; }";
if (!ShaderChunk.tonemapping_pars_fragment.includes(CUSTOM)) console.warn("three.js moved CustomToneMapping: the colour grade is off");

ShaderChunk.tonemapping_pars_fragment = ShaderChunk.tonemapping_pars_fragment.replace(
  CUSTOM,
  /* glsl */ `
  vec3 CustomToneMapping( vec3 color ) {
    vec3 c = sqrt( AgXToneMapping( color ) );
    float l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
    c = mix( vec3( l ), c, 1.16 );
    c = mix( c, c * c * ( 3.0 - 2.0 * c ), 0.3 ); // contrast
    c += vec3( -0.012, 0.002, 0.02 ) * ( 1.0 - l ) * ( 1.0 - l ); // blue ink in the shadows
    c *= mix( vec3( 1.0 ), vec3( 1.035, 1.0, 0.94 ), smoothstep( 0.35, 0.95, l ) ); // lamplight in the highlights
    c = clamp( c, 0.0, 1.0 );
    return c * c;
  }`
);
