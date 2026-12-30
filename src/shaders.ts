/** The scene's shaders. Positions are in CSS pixels, origin top left. */

const CAMERA = `
uniform vec3 uCam;    // x, y, height
uniform vec4 uAim;    // sin tilt, cos tilt, focal length, haze
uniform vec2 uCentre; // where the camera aims, on screen
uniform vec2 uSize;   // the canvas
`;

/** Red low, amber climbing, cyan at cruising height. */
const HEIGHT_COLOUR = `
vec3 heightColour(float h) {
  float k = min(1., h / .05);
  return k < .4 ? mix(vec3(1., .275, .376), vec3(1., .714, .235), k / .4)
                : mix(vec3(1., .714, .235), vec3(.208, .851, .961), (k - .4) / .6);
}`;

export const GROUND_VERTEX = `#version 300 es
void main() { gl_Position = vec4(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1., 0., 1.); }`;

export const groundFragment = (cities: number) => `#version 300 es
precision highp float;
${CAMERA}
uniform sampler2D uLand;
uniform float uScale;
uniform float uHeight; // what the view is composed for
uniform float uCity;
uniform vec3 uCities[${cities}];
out vec4 colour;

float land(vec2 p, float lod) { return textureLod(uLand, vec2(p.x, p.y / .625), lod).r; }
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }

void main() {
  vec2 at = vec2(gl_FragCoord.x / uScale, uSize.y - gl_FragCoord.y / uScale);
  float sp = uAim.x, cp = uAim.y, f = uAim.z;
  vec2 s = vec2(at.x - uCentre.x, uCentre.y - at.y) / f;
  float down = sp - s.y * cp;
  vec3 c = vec3(5., 6., 11.);
  if (down > .0005) {
    float t = uCam.z / down;
    vec2 p = vec2(uCam.x + s.x * t, uCam.y - t * (cp + s.y * sp));
    float far = exp(-t * uAim.w);
    float px = t / f / uScale;
    float lod = log2(max(px * 2048., 1.)) * .8;
    // Past the edge of the map there is only haze.
    float inside = smoothstep(0., .012, p.y) * smoothstep(0., .02, p.x) * smoothstep(1., .98, p.x) * smoothstep(.625, .605, p.y);
    float l = land(p, lod);
    float isLand = smoothstep(.46, .54, l) * inside;
    c = mix(mix(vec3(6., 10., 17.), vec3(4., 17., 25.), inside), vec3(46., 8., 23.), isLand);
    if (inside > 0.) {
      float q = max(px * 1.6, .0002);
      float edge = min(1., length(vec2(land(p + vec2(q, 0.), lod) - land(p - vec2(q, 0.), lod),
                                       land(p + vec2(0., q), lod) - land(p - vec2(0., q), lod)))) * inside;
      c += edge * vec3(230. * (.45 + .55 * far), 34. * far, 62. * far);
      // Rows of constant latitude, one screen pixel wide.
      float n = p.y * 260.;
      float row = max(0., 1. - abs(n - round(n)) / (px * 260. * (1. + .35 / down))) * far * isLand;
      c += row * vec3(34., 0., 10.);
      if (uCity > 0.) {
        float dense = 0.;
        for (int i = 0; i < ${cities}; i++) {
          vec2 d = (p - uCities[i].xy) / uCities[i].z;
          dense += exp(-dot(d, d)) + .22 * exp(-dot(d, d) * .12);
        }
        dense = min(1., dense) * isLand * uCity;
        if (dense > .004) {
          const float cell = .00062;
          vec2 g = p / cell, id = floor(g);
          float lit = step(1. - dense * .72, hash(id));
          float r = length(fract(g) - .5 - (vec2(hash(id + 7.1), hash(id + 3.7)) - .5) * .5) * cell / px;
          float size = max(1.1, .16 * cell / px);
          float spark = lit * exp(-r * r / (size * size)) * (.45 + .55 * hash(id + 1.3));
          float fine = smoothstep(1.5, 4., cell / px);
          c += mix(dense * .34, spark * 1.15 + dense * .13, fine) * vec3(255., 168., 62.) * mix(1., far, .6);
        }
      }
    }
    c = mix(vec3(6., 7., 14.), c, .1 + .9 * far);
  }
  // The glow along the horizon, where the far edge of the map is.
  float reach = uCam.y - .004;
  float horizon = uCentre.y - f * (-uCam.z * cp + reach * sp) / max(.01, reach * cp + uCam.z * sp);
  float hz = (at.y - horizon) / uHeight;
  float side = (at.x - uCentre.x) / (uSize.x * .55);
  c += exp(-abs(hz) * (hz < 0. ? 11. : 22.)) * (.55 + .45 * exp(-side * side)) * smoothstep(1.2, .5, asin(sp)) * vec3(92., 16., 44.);
  // A little grain, so the dark gradients do not band.
  colour = vec4((c + (hash(gl_FragCoord.xy) - .5) * 3.) / 255., 1.);
}`;

export const TRAIL_VERTEX = `#version 300 es
precision highp float;
${CAMERA}
uniform float uNow;
layout(location = 0) in vec3 aPrev;
layout(location = 1) in vec3 aAt;
layout(location = 2) in vec3 aNext;
layout(location = 3) in vec4 aTrack; // step along the track, side, phase, length
out float vAcross;
out float vWide;
out vec4 vColour;
${HEIGHT_COLOUR}
vec3 project(vec3 p) {
  float north = uCam.y - p.y, up = p.z - uCam.z;
  float w = north * uAim.y - up * uAim.x;
  return vec3(uCentre.x * w + uAim.z * (p.x - uCam.x), uCentre.y * w - uAim.z * (up * uAim.y + north * uAim.x), w);
}
void main() {
  vec3 at = project(aAt), a = project(aPrev), b = project(aNext);
  vec2 along = b.xy / max(b.z, .02) - a.xy / max(a.z, .02);
  along /= max(length(along), .001);
  float flown = mod(uNow + aTrack.z, aTrack.w + GAP);
  float age = flown - aTrack.x;
  float fade = age < 0. ? .1 : max(.24, exp(-age / 10.));
  fade *= smoothstep(0., 1.5, flown) * (1. - smoothstep(aTrack.w, aTrack.w + GAP - 1., flown));
  vWide = min(1.8, .42 / max(at.z, .01));
  float reach = 4.5 * vWide + 1.;
  vAcross = aTrack.y * reach;
  vColour = vec4(heightColour(aAt.z), fade * (.25 + exp(-at.z * 1.1)));
  vec2 px = at.xy + vec2(-along.y, along.x) * vAcross * at.z;
  gl_Position = vec4(px.x / uSize.x * 2. - at.z, at.z - px.y / uSize.y * 2., 0., at.z);
}`;

export const TRAIL_FRAGMENT = `#version 300 es
precision highp float;
in float vAcross;
in float vWide;
in vec4 vColour;
out vec4 colour;
void main() {
  vec3 passes = clamp(vec3(9., 3., 1.3) * vWide * .5 - abs(vAcross) + .5, 0., 1.) * min(vec3(1.), vec3(9., 3., 1.3) * vWide);
  colour = vec4(vColour.rgb * vColour.a * dot(passes, vec3(.05, .13, .85)), 0.);
}`;

/** Everything that is not ground or trail: one quad each, shaped by its kind. */
export const MARK_VERTEX = `#version 300 es
precision highp float;
uniform vec2 uSize;
layout(location = 0) in vec4 aPlace; // centre, half width, half height
layout(location = 1) in vec3 aTurn;  // direction, kind
layout(location = 2) in vec4 aColour;
out vec2 vAt;
flat out vec2 vHalf;
flat out float vKind;
flat out vec4 vColour;
void main() {
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.;
  vAt = corner * (aPlace.zw + 1.);
  vHalf = aPlace.zw;
  vKind = aTurn.z;
  vColour = aColour;
  vec2 px = aPlace.xy + aTurn.xy * vAt.x + vec2(-aTurn.y, aTurn.x) * vAt.y;
  gl_Position = vec4(px.x / uSize.x * 2. - 1., 1. - px.y / uSize.y * 2., 0., 1.);
}`;

export const markFragment = (labels: number) => `#version 300 es
precision highp float;
uniform sampler2D uText;
uniform float uScale;
in vec2 vAt;
flat in vec2 vHalf;
flat in float vKind;
flat in vec4 vColour;
out vec4 colour;
float cover(float inside) { return clamp(inside * uScale + .5, 0., 1.); }
void main() {
  vec2 unit = vAt / vHalf;
  float r = length(unit);
  if (vKind < .5) {          // glow
    colour = vec4(vColour.rgb * vColour.a * max(0., 1. - r), 0.);
  } else if (vKind < 1.5) {  // drop line, brighter towards the aircraft
    colour = vec4(vColour.rgb * mix(.06, .55, .5 - .5 * unit.x) * vColour.a * clamp(vHalf.y + .5 - abs(vAt.y), 0., 1.), 0.);
  } else if (vKind < 2.5) {  // where it is over the ground
    colour = vec4(vColour.rgb * vColour.a * cover((1. - r) * vHalf.y), 0.);
  } else if (vKind < 3.5) {  // the aircraft, a dart
    vec2 p = vec2(unit.x, abs(unit.y) * .62);
    float outer = dot(p - vec2(1., 0.), vec2(.3178, .9482)), notch = dot(p - vec2(-.45, 0.), vec2(-.8403, -.5421));
    float a = cover(-max(outer, notch) * vHalf.x) * vColour.a;
    colour = vec4(vColour.rgb * a, a);
  } else if (vKind < 4.5) {  // an airport, a ring
    float ring = cover(.75 - abs(r - .85) * vHalf.y) * vColour.a;
    colour = vec4(vec3(ring), ring);
  } else if (vKind < 5.5) {  // the lock: four corners
    vec2 p = abs(vAt);
    float side = max(p.x - vHalf.x, p.y - vHalf.y);
    float a = cover(1.1 - abs(side + 1.5)) * step(vHalf.x * .45, min(p.x, p.y)) * vColour.a;
    colour = vec4(vColour.rgb * a, a);
  } else if (vKind < 6.5) {  // a straight line
    float a = clamp(vHalf.y + .5 - abs(vAt.y), 0., 1.) * step(abs(unit.x), 1.) * vColour.a;
    colour = vec4(vColour.rgb * a, a);
  } else {                   // its name
    vec2 uv = unit * .5 + .5;
    float a = texture(uText, vec2(uv.x, (uv.y + vKind - 7.) / ${labels}.)).a * vColour.a * step(r, 9.);
    a *= step(abs(unit.x), 1.) * step(abs(unit.y), 1.);
    colour = vec4(vec3(a), a);
  }
}`;
