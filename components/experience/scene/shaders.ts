/** GLSL for the luminous water, the spill sheet, particles and stars. */

export const waterSurfaceVertex = /* glsl */ `
uniform float uTime;
uniform float uAmp;
varying vec3 vWorld;
varying vec3 vNormalW;
varying float vCrest;
#include <fog_pars_vertex>
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vec2 p = world.xz;
  vec2 d1 = normalize(vec2(1.0, 0.3));
  vec2 d2 = normalize(vec2(-0.4, 1.0));
  vec2 d3 = normalize(vec2(0.7, -0.8));
  float f1 = 0.17; float f2 = 0.29; float f3 = 0.53;
  float p1 = dot(p, d1) * f1 + uTime * 1.1;
  float p2 = dot(p, d2) * f2 + uTime * 1.6;
  float p3 = dot(p, d3) * f3 + uTime * 2.3;
  float h = uAmp * (sin(p1) + 0.55 * sin(p2) + 0.25 * sin(p3));
  vec2 grad = uAmp * (f1 * cos(p1) * d1 + 0.55 * f2 * cos(p2) * d2 + 0.25 * f3 * cos(p3) * d3);
  world.y += h;
  vNormalW = normalize(vec3(-grad.x, 1.0, -grad.y));
  vCrest = h / (uAmp * 1.8 + 1e-4);
  vWorld = world.xyz;
  vec4 mvPosition = viewMatrix * world;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

export const waterSurfaceFragment = /* glsl */ `
uniform float uTime;
uniform float uOpacity;
uniform vec3 uDeep;
uniform vec3 uGlow;
uniform vec3 uKeyColor;
uniform vec3 uKeyDir;
uniform float uKeyIntensity;
varying vec3 vWorld;
varying vec3 vNormalW;
varying float vCrest;
#include <fog_pars_fragment>
void main() {
  vec2 q = vWorld.xz * 1.3;
  vec3 n = normalize(vNormalW + 0.09 * vec3(
    sin(q.x + uTime * 2.1) * cos(q.y * 1.3 - uTime * 1.7),
    0.0,
    cos(q.x * 0.8 - uTime * 1.4) * sin(q.y + uTime * 1.9)));
  vec3 v = normalize(cameraPosition - vWorld);
  float fres = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 3.0);
  vec3 col = mix(uDeep, uGlow, clamp(0.38 + 0.3 * vCrest + 0.55 * fres, 0.0, 1.0));
  vec3 hv = normalize(normalize(uKeyDir) + v);
  float spec = pow(max(dot(n, hv), 0.0), 140.0);
  col += uKeyColor * spec * uKeyIntensity * 1.4;
  float glint = pow(abs(sin(vWorld.x * 0.9 + sin(vWorld.z * 0.7 + uTime) * 1.5 + uTime * 0.6)), 22.0);
  col += uGlow * glint * 0.22;
  gl_FragColor = vec4(col, clamp(uOpacity * (0.72 + 0.28 * fres), 0.0, 1.0));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

export const worldVertex = /* glsl */ `
varying vec3 vWorld;
varying vec2 vUv;
#include <fog_pars_vertex>
void main() {
  vUv = uv;
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  vec4 mvPosition = viewMatrix * world;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

/** The cut-away body of water: deep indigo at the bottom, cyan glow at the top. */
export const waterVolumeFragment = /* glsl */ `
uniform float uTime;
uniform float uOpacity;
uniform float uTop;
uniform float uBottom;
uniform vec3 uDeep;
uniform vec3 uGlow;
varying vec3 vWorld;
#include <fog_pars_fragment>
void main() {
  float k = clamp((vWorld.y - uBottom) / max(uTop - uBottom, 0.001), 0.0, 1.0);
  vec3 col = mix(uDeep * 0.55, uGlow * 0.75, pow(k, 1.6));
  float line = smoothstep(uTop - 0.7, uTop, vWorld.y);
  col += uGlow * line * 0.9;
  float c = sin(vWorld.x * 0.6 + uTime * 0.8 + sin(vWorld.y * 0.9 - uTime) * 1.2)
          * sin(vWorld.z * 0.5 - uTime * 0.6 + vWorld.y * 0.4);
  col += uGlow * smoothstep(0.72, 1.0, c) * 0.14;
  float a = uOpacity * (0.5 + 0.35 * k) + line * 0.3;
  gl_FragColor = vec4(col, clamp(a, 0.0, 1.0));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

/** Water pouring over the wall: falling streaks on a vertical sheet. */
export const spillFragment = /* glsl */ `
uniform float uTime;
uniform float uOpacity;
uniform vec3 uGlow;
varying vec2 vUv;
#include <fog_pars_fragment>
void main() {
  float s = fract(vUv.y * 2.5 + uTime * 2.4 + sin(vUv.x * 80.0) * 0.3);
  float streak = smoothstep(0.0, 0.45, s) * (1.0 - smoothstep(0.55, 1.0, s))
               * (0.5 + 0.5 * sin(vUv.x * 140.0 + 3.0 * sin(vUv.x * 13.0)));
  vec3 col = uGlow * (0.7 + streak);
  float a = uOpacity * (0.2 + 0.65 * streak) * smoothstep(0.0, 0.1, vUv.y);
  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

export const pointsVertex = /* glsl */ `
attribute float aAlpha;
attribute float aPhase;
uniform float uSize;
uniform float uPixelRatio;
uniform float uTime;
uniform float uTwinkle;
varying float vAlpha;
void main() {
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  float tw = 1.0 - uTwinkle * (0.5 + 0.5 * sin(uTime * (1.0 + aPhase) + aPhase * 6.283));
  vAlpha = aAlpha * tw;
  gl_PointSize = uSize * uPixelRatio * (300.0 / max(-mvPosition.z, 1.0));
}
`;

export const pointsFragment = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
varying float vAlpha;
void main() {
  float d = length(gl_PointCoord - 0.5);
  float a = (1.0 - smoothstep(0.0, 0.5, d)) * vAlpha * uOpacity;
  if (a < 0.01) discard;
  gl_FragColor = vec4(uColor, a);
  #include <colorspace_fragment>
}
`;

/** Dashed reference line (uv.x along the line). */
export const dashFragment = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
uniform float uDashes;
varying vec2 vUv;
void main() {
  float on = step(0.5, fract(vUv.x * uDashes));
  gl_FragColor = vec4(uColor, on * uOpacity);
  #include <colorspace_fragment>
}
`;
