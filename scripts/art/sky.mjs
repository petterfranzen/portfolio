#!/usr/bin/env node
/**
 * Renders the dusk sky and the clouds the page falls through: a small ray
 * marcher over a procedural cloud deck, run once here and shipped as pictures.
 *
 *   node scripts/art/sky.mjs <out-dir> [name ...]
 *
 * Writes PNGs; scripts/art/pack.py grades and compresses them into public/world.
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 size; uniform float seed; uniform int mode; uniform vec3 eye; uniform float pitch; uniform float lens; uniform float cover;
uniform vec2 sunAt;
out vec4 color;
float hash(vec3 p){ p=fract(p*.3183099+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float noise(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*f*(f*(f*6.-15.)+10.);
  return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z); }
const mat3 turn=mat3(0.,.8,.6,-.8,.36,-.48,-.6,-.48,.64);
float fbm(vec3 p,int n){ float s=0.,a=.5; for(int i=0;i<n;i++){ s+=a*noise(p); p=turn*p*2.03; a*=.5;} return s; }
float billow(vec3 p,int n){ float s=0.,a=.5; for(int i=0;i<n;i++){ s+=a*(1.-abs(2.*noise(p)-1.)); p=turn*p*2.1; a*=.5;} return s; }
const float TOP=1.9;
float density(vec3 p,int n){
  if(mode==1){ vec3 q=p; float r=length(q*vec3(.42,.95,.6)); float d=billow(q*.9+seed,n+1)*1.3-.30-r*.62*cover; return clamp(d*3.2,0.,1.); }
  if(p.y>TOP||p.y<-.6) return 0.;
  float big=fbm(vec3(p.xz*.16,seed).xzy,3);
  float roof=mix(.15,TOP,smoothstep(.32,.72,big));
  float h=(p.y+.6)/(roof+.6); if(h>1.) return 0.;
  float d=billow(p*vec3(.75,.95,.75)+seed,n);
  return clamp((d-cover-h*h*.42)*3.5,0.,1.);
}
vec3 sunDir(){ return normalize(vec3(sunAt.x,sunAt.y,-1.)); }
vec3 sky(vec3 d){
  float e=max(d.y,-.02); float s=max(dot(d,sunDir()),0.);
  vec3 c=mix(vec3(.42,.062,.016),vec3(.26,.018,.028),smoothstep(0.,.13,e));
  c=mix(c,vec3(.050,.018,.036),smoothstep(.10,.32,e));
  c=mix(c,vec3(.004,.026,.040),smoothstep(.24,.62,e));
  c=mix(c,vec3(.001,.008,.014),smoothstep(.55,1.,e));
  c*=mix(.42,1.15,pow(s,3.));
  c+=vec3(1.,.27,.05)*pow(s,30.)*.55*exp(-e*3.);
  c+=vec3(1.,.42,.1)*pow(s,300.)*.8;
  c+=vec3(9.,5.2,2.2)*smoothstep(.99955,.99975,s);
  // high thin streaks
  vec2 q=d.xz/max(e,.03); float st=fbm(vec3(q.x*.35,q.y*1.3,seed),5);
  c+=smoothstep(.48,.8,st)*smoothstep(.02,.14,e)*smoothstep(.6,.2,e)*vec3(.42,.05,.03)*pow(s,2.)*.7;
  float star=hash(floor(d*420.)); c+=step(.9993,star)*smoothstep(.35,.7,e)*vec3(.35,.5,.55);
  return c;
}
void main(){
  vec4 sum=vec4(0.);
  const int AA=4;
  for(int k=0;k<AA;k++){
    vec2 px=gl_FragCoord.xy+vec2(float(k%2)*.5+.25,float(k/2)*.5+.25);
    vec2 uv=(px-.5*size)/size.y*lens;
    vec3 rd=normalize(vec3(uv,-1.)); float c=cos(pitch),s=sin(pitch); rd.yz=mat2(c,s,-s,c)*rd.yz;
    vec3 ro=eye; vec3 sd=sunDir();
    float t0=0.,t1=70.;
    if(mode==0){ if(ro.y>TOP){ if(rd.y>=0.) t1=0.; else t0=(ro.y-TOP)/-rd.y; } }
    else { t0=max(0.,length(ro)-3.6); t1=t0+7.2; }
    float jitter=hash(vec3(px,seed+float(k)*9.)); float T=1.; vec3 L=vec3(0.);
    float mu=dot(rd,sd); float phase=mix(1.1*pow(max(0.,.5+.5*mu),1.),3.8*pow(max(mu,0.),14.),.35)+.2;
    float t=t0;
    for(int i=0;i<150;i++){
      float dt=mode==0?max(.05,(t)*.018):.05;
      if(i==0) t+=dt*jitter; if(t>t1||T<.01) break;
      vec3 p=ro+rd*t; float d=density(p,5);
      if(d>.01){
        float sh=0.; float ls=.12; vec3 lp=p; for(int j=0;j<6;j++){ lp+=sd*ls; sh+=density(lp,3)*ls; ls*=1.55; }
        float direct=exp(-sh*5.)+.10*exp(-sh*1.1);
        float up=clamp(mode==0?(p.y+.4)/2.2:.5+.35*p.y,0.,1.);
        vec3 amb=mix(vec3(.007,.003,.007),vec3(.006,.022,.034),up);
        vec3 col=vec3(1.25,.235,.055)*direct*phase*(1.-.75*exp(-d*4.))*.72+amb;
        if(mode==0){ float fog=1.-exp(-t*t*.0016); col=mix(col,sky(normalize(vec3(rd.x,.008,rd.z)))*.9,fog); }
        float a=1.-exp(-d*dt*(mode==0?9.:5.)); L+=T*a*col; T*=1.-a;
      }
      t+=dt;
    }
    if(mode==0){ vec3 bg=sky(rd); if(rd.y<.03) bg=mix(sky(normalize(vec3(rd.x,.008,rd.z)))*.9,bg,smoothstep(-.005,.03,rd.y)); L+=T*bg; T=0.; }
    sum+=vec4(L,1.-T);
  }
  sum/=float(AA);
  vec3 x=sum.rgb*1.05; x=(x*(2.51*x+.03))/(x*(2.43*x+.59)+.14); x=pow(clamp(x,0.,1.),vec3(1./2.2));
  color=mode==0?vec4(x,1.):vec4(x,sum.a);   // premultiplied-ish: pack.py divides
}`;

const SHOTS = {
  "sky-wide": { w: 1920, h: 1200, mode: 0, seed: 4.2, eye: [0, 3.1, 0], pitch: 0.13, lens: 0.95, cover: 0.44, sun: [0.16, 0.045] },
  "sky-tall": { w: 1000, h: 1800, mode: 0, seed: 4.2, eye: [0, 3.1, 0], pitch: 0.12, lens: 1.35, cover: 0.44, sun: [0.1, 0.05] },
  "cloud-a": { w: 1500, h: 900, mode: 1, seed: 7.7, eye: [0, 0, 6], pitch: 0, lens: 0.9, cover: 0.95, sun: [0.5, 0.5] },
  "cloud-b": { w: 1500, h: 900, mode: 1, seed: 21.3, eye: [0, 0, 6], pitch: 0, lens: 0.9, cover: 0.95, sun: [-0.5, 0.4] },
};

const [out = "art", ...only] = process.argv.slice(2);
const scale = Number(process.env.ART_SCALE ?? 1);
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
for (const [name, shot] of Object.entries(SHOTS)) {
  if (only.length && !only.includes(name)) continue;
  const page = await browser.newPage();
  const url = await page.evaluate(async ({ shot, scale, fragment }) => {
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(shot.w * scale);
    canvas.height = Math.round(shot.h * scale);
    const gl = canvas.getContext("webgl2", { preserveDrawingBuffer: true, premultipliedAlpha: false });
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, "#version 300 es\nvoid main(){gl_Position=vec4(vec2(gl_VertexID%2,gl_VertexID/2)*4.-1.,0,1);}"], [gl.FRAGMENT_SHADER, fragment]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    gl.useProgram(program);
    const at = (n) => gl.getUniformLocation(program, n);
    gl.uniform2f(at("size"), canvas.width, canvas.height);
    gl.uniform1f(at("seed"), shot.seed);
    gl.uniform1i(at("mode"), shot.mode);
    gl.uniform3f(at("eye"), ...shot.eye);
    gl.uniform1f(at("pitch"), shot.pitch);
    gl.uniform1f(at("lens"), shot.lens);
    gl.uniform1f(at("cover"), shot.cover);
    gl.uniform2f(at("sunAt"), ...shot.sun);
    gl.enable(gl.SCISSOR_TEST);
    // In strips, so no single draw runs into the driver's watchdog.
    for (let y = 0; y < canvas.height; y += 24) {
      gl.scissor(0, y, canvas.width, 24);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.finish();
      await new Promise((resolve) => setTimeout(resolve));
    }
    return canvas.toDataURL("image/png");
  }, { shot, scale, fragment: FRAGMENT });
  await writeFile(path.join(out, `${name}.png`), Buffer.from(url.split(",")[1], "base64"));
  console.log(name);
  await page.close();
}
await browser.close();
