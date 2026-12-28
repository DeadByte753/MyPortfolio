/* The ASU Dev Guild bull as a swarm of triangles (WebGL 2, no library).
   Adapted from the Dev Guild website: github.com/DevGuild-ASU/DevGuild-Website (src/swarm). */
(function(){
"use strict";
var still=document.documentElement.classList.contains("rm");

const RES = 200;
const LIME = [0.608, 0.765, 0.012];
/* brighter than the website's, which sits on a light page; this one is on black */
const GREEN = [0.05, 0.5, 0.18];
const AMBER = [1, 0.702, 0.122];
const PALE = [0.34, 0.4, 0.22];
/* the Cyber Guild colors */
const RED = [0.95, 0.13, 0.18];
const DARKRED = [0.45, 0.03, 0.08];
const WHITE = [0.95, 0.95, 0.95];
const ROSE = [0.4, 0.13, 0.15];

/** A seeded random source, so that every visit shows the same mosaic. */
function randomSource(seed = 7) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** @param {Rgb} a @param {Rgb} b @param {number} t @returns {Rgb} */
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** @param {(ctx: CanvasRenderingContext2D) => void} draw */
function rasterize(draw) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = RES;
  const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d', { willReadFrequently: true }));
  ctx.fillStyle = ctx.strokeStyle = '#fff';
  draw(ctx);
  const { data } = ctx.getImageData(0, 0, RES, RES);
  const mask = new Float32Array(RES * RES);
  // Drawings are white on nothing or white on black. Red times alpha covers both.
  for (let i = 0; i < mask.length; i++) mask[i] = (data[i * 4] * data[i * 4 + 3]) / 65025;
  return mask;
}

/** Three box blurs make a smooth dome from a flat mask. @param {Float32Array} mask @param {number} radius */
function dome(mask, radius) {
  let source = mask;
  for (let pass = 0; pass < 3; pass++) {
    for (const [step, line] of [[1, RES], [RES, 1]]) {
      const out = new Float32Array(mask.length);
      for (let l = 0; l < RES; l++) {
        let sum = 0;
        for (let i = -radius; i < RES; i++) {
          if (i + radius < RES) sum += source[l * line + (i + radius) * step];
          if (i - radius - 1 >= 0) sum -= source[l * line + (i - radius - 1) * step];
          if (i >= 0) out[l * line + i * step] = sum / (radius * 2 + 1);
        }
      }
      source = out;
    }
  }
  return source;
}

/** @param {Float32Array} mask @param {number} cell */
function tile(mask, cell) {
  const width = cell * 0.866;
  const spots = [];
  for (let col = 0; col * width < RES; col++) {
    for (let row = 0; (row * cell) / 2 < RES; row++) {
      const x = (col + 0.5) * width;
      const y = (row * cell) / 2;
      if (mask[(y | 0) * RES + (x | 0)] > 0.5) spots.push([x, y, (col + row) % 2 ? 1 : -1]);
    }
  }
  return spots;
}

/**
 * @param {Float32Array} mask
 * @param {number} count
 * @param {{ relief: number, blur: number, paint: (x: number, y: number, rand: () => number) => Rgb, lift?: (x: number, y: number) => number }} options
 * @returns {Shape}
 */
function mosaic(mask, count, { relief, blur, paint, lift }) {
  const rand = randomSource(count + blur);
  const height = dome(mask, blur);
  // About 7% of the triangles stay free and drift around the page.
  const wanted = Math.floor(count * 0.93);
  let low = 0.6;
  let high = 20;
  for (let i = 0; i < 18; i++) {
    const cell = (low + high) / 2;
    if (tile(mask, cell).length > wanted) low = cell;
    else high = cell;
  }
  const spots = tile(mask, high);
  // A rough top-to-bottom order makes the triangles leave in waves.
  spots.sort((a, b) => a[1] - b[1]);

  const place = new Float32Array(count * 4);
  const color = new Float32Array(count * 3);
  const at = (/** @type {number} */ x, /** @type {number} */ y) =>
    height[Math.max(0, Math.min(RES - 1, y | 0)) * RES + Math.max(0, Math.min(RES - 1, x | 0))];

  // Spread the free triangles evenly through the order, so that every shape
  // recycles different ones.
  const every = count / (count - spots.length);
  let next = 0;
  let free = 0;
  for (let i = 0; i < count; i++) {
    if (next >= spots.length || i >= free * every + every / 2) {
      free++;
      const size = 0.016 + rand() * 0.034;
      place.set([-1.3 + rand() * 3.7, (rand() - 0.5) * 3.4, -0.9 - rand() * 0.6, rand() < 0.5 ? size : -size], i * 4);
      color.set(rand() < 0.08 ? mix(AMBER, PALE, 0.35) : PALE, i * 3);
      continue;
    }
    const [px, py, dir] = spots[next++];
    const x = (px / RES) * 2 - 1;
    const y = 1 - (py / RES) * 2;
    // Light from the top left on the domed surface gives a carved look.
    const slope = (at(px + 3, py) - at(px - 3, py)) + (at(px, py + 3) - at(px, py - 3));
    const light = 1 + Math.max(-0.42, Math.min(0.3, slope * 1.7)) + (rand() - 0.5) * 0.13;
    const rgb = paint(x, y, rand);
    place.set([x, y, at(px, py) * relief + (lift ? lift(x, y) : 0), (dir * high) / RES * 2], i * 4);
    color.set(rgb.map((c) => Math.min(1, c * light)), i * 3);
  }
  return { place, color };
}


const BULL_MASK =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAMgAAADIAQAAAACFI5MzAAADtklEQVR4nK2YO5LTQBCG/5FctqtwYYWOsI6wIQFV1lF8BArIV3ACjrAnoZRBuAcgEJmJ0G5tYBavmmA0M92t6WIDOrFGn/oxr54eA/9fVq1F6GKpUOZlAQC73xY5nk03naHjkCNmACgArE1SjRZBtp8FgDrrvQDQ8O50whqXt7xBA2u8Ejqc/GzTs6OekTI0Zn7GyiK0TkTBhaWDTyZxJulai6BhpOKgT9YWkFKb1ipG1hwMyZqe0TXT0Z4sP5xIvGDEISP+8zZPxjggWhyJJbK/cGvr2edAARCwnLuefhwLoWYfXQtHh1GovmQfMtIBLi36hn10ICIaS/KUZ409TdIBcJxsAxkBlMR6Gn24DtjwmVwFHToD+8kdCvDpXgLH8FykDgBwLTrwXRutUY+tGPhr5qgMpADYTscST+CkT446ND0jzPIVbllseEhkg4fJtgMAx5KVc8R0qPWNHxXQyWR38DG3ahkhjjZw0Dm9DCNQUrAc5HoagfckkhDCtI7OzwSXaYrKaWK5ePI1rIZ53EQkxhp8ULGR5Mi6IOJ2RNzcJumIbbLFO9YgKUnnSnWijaRRJLadMkZd0NE55lSHdzolfYe167/Ep71yczcEnaPSeYGQpvThSPfVv7LYUr91geQSkidXOeJyAQB3PoJDTsXKyoMn30ydR5NkywPvp8k7A7CiX/M5XQDAb7cdrKgrw8+8rOjMVYU4NTpwF3N8JuD8uKV1neP5lTjCWomXSKpnR3COpFZkiKRRpM9a++galozFlkdJMQI+OJ+BpzSKbJuOAPAm6jBn94DfjLMIbgHgFF2sUh5MLpUOm0G1fx4VSXJWpIrNwdS5UaGm9AqUeR0C/gjSJLZ6FCTKiNcnaSTImZX0UuesSvo0CT0r6VV/dhbp61GQRLvmIgiTVjZTTeHYoSl1CuMZtFAkTemalVFCZ/SFTc5PxTJnATbZl5pVZbO9EIs8SRrIkyCeFwM7aDO3nE3OmuNvnnkruAcQK6ZMPqgzxA9olUgjdXgdL2WRIf7r0tSZFkOONHMyRVWbOjuTLExSmsQHlyVHk+xMsjSJay2CDyZZm+RikpNJepN0JmktErN/p8kYyEwuJjmbBCYZTNKHB129kWnNJmMkgyIPkeh/XYZI9BXZh5ar0lyKoM2E5kV2iN3NIE+JEyMyhJ57EyE4piMywpMwsGIBTMYmHV4P3ggddtfTF5Ytrym4NXZvu1U60dz8z6a9NhazZrjszSsHqgEAdzNj4ehsMwQlza5YhvwFOwkx5XIQ0qsAAAAASUVORK5CYII=';

const VERTEX = `#version 300 es
layout(location=0) in vec4 placeA;
layout(location=1) in vec3 colorA;
layout(location=2) in vec4 placeB;
layout(location=3) in vec3 colorB;
layout(location=4) in vec4 seed;
uniform float blend, time, entry, push;
uniform vec2 center, zoom, turn, pointer;
out vec3 color;

mat3 spin(vec3 axis, float angle) {
  float c = cos(angle), s = sin(angle), k = 1.0 - c;
  vec3 a = axis;
  return mat3(
    c + a.x*a.x*k,     a.y*a.x*k + a.z*s, a.z*a.x*k - a.y*s,
    a.x*a.y*k - a.z*s, c + a.y*a.y*k,     a.z*a.y*k + a.x*s,
    a.x*a.z*k + a.y*s, a.y*a.z*k - a.x*s, c + a.z*a.z*k);
}

void main() {
  float start = seed.x * 0.55;
  float t = smoothstep(start, start + 0.45, blend);
  float flight = sin(t * 3.14159);
  float arrive = smoothstep(seed.x * 0.6, seed.x * 0.6 + 0.4, entry);
  float loose = max(flight, 1.0 - arrive);

  vec4 place = mix(placeA, placeB, t);
  float size = abs(place.w) + 0.012 * flight;
  float way = (t < 0.5 ? placeA.w : placeB.w) < 0.0 ? -1.0 : 1.0;
  float drifting = step(place.z, -0.8);

  // In flight the triangles follow a slow curl, not a straight line.
  vec3 p = place.xyz;
  vec3 wind = vec3(
    sin(p.y * 3.1 + seed.y * 6.28 + time * 0.5),
    cos(p.x * 2.7 + seed.z * 6.28 - time * 0.4),
    sin((p.x + p.y) * 2.0 + seed.w * 6.28));
  p += wind * vec3(0.42, 0.34, 0.6) * flight;
  p += (seed.yzw - 0.5) * vec3(5.0, 4.0, 2.4) * (1.0 - arrive);
  p.y += drifting * 0.09 * sin(time * 0.35 + seed.y * 6.28);
  p.x += drifting * 0.07 * cos(time * 0.28 + seed.z * 6.28);

  // The triangle itself points left or right, and tumbles in flight.
  vec2 corner = gl_VertexID == 0 ? vec2(-0.433, -0.5) : gl_VertexID == 1 ? vec2(-0.433, 0.5) : vec2(0.433, 0.0);
  vec3 local = vec3(corner * vec2(way, 1.0) * size * 0.95, 0.0);

  // The pointer blows the triangles away from it.
  float tilt = 1.0 - drifting;
  mat3 view = spin(vec3(0.0, 1.0, 0.0), turn.x * tilt) * spin(vec3(1.0, 0.0, 0.0), turn.y * tilt);
  vec3 world = view * p;
  vec2 screen = center + world.xy * zoom;
  vec2 away = (screen - pointer) / zoom;
  float force = push * exp(-dot(away, away) * 9.0);
  world.xy += normalize(away + 0.0001) * force * (0.2 + 0.25 * seed.y);
  world.z += force * 0.7 * seed.z;

  float tumble = loose * (4.0 + 8.0 * seed.w) + force * 5.0 * (seed.w - 0.3);
  vec3 axis = normalize(seed.yzw - 0.5 + 0.001);
  mat3 roll = spin(axis, tumble);
  world += view * (roll * local);

  float depth = 1.0 / (1.0 - world.z * 0.22);
  // Light changes as a triangle turns away from the viewer.
  float facing = mix(1.0, 0.72 + 0.4 * abs((roll * vec3(0.0, 0.0, 1.0)).z), min(1.0, abs(tumble)));
  color = mix(colorA, colorB, t) * facing;
  gl_Position = vec4(center + world.xy * zoom * depth, -world.z * 0.3, 1.0);
}`;

const FRAGMENT = `#version 300 es
precision mediump float;
in vec3 color;
out vec4 pixel;
void main() { pixel = vec4(color, 1.0); }`;

/**
 * @param {HTMLCanvasElement} canvas
 * @param {Shape[]} shapes
 */
function createSwarm(canvas, shapes) {
  const context = canvas.getContext('webgl2', { antialias: true, alpha: true });
  if (!context) return null;
  const gl = context;

  const program = gl.createProgram();
  for (const [type, source] of /** @type {const} */ ([[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]])) {
    const shader = /** @type {WebGLShader} */ (gl.createShader(type));
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    if (!gl.isContextLost()) console.error(gl.getProgramInfoLog(program));
    return null;
  }
  gl.useProgram(program);
  gl.enable(gl.DEPTH_TEST);

  const count = shapes[0].place.length / 4;
  const buffer = (/** @type {Float32Array} */ data) => {
    const made = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, made);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    return made;
  };
  const bind = (/** @type {number} */ slot, /** @type {WebGLBuffer} */ data, /** @type {number} */ size) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, data);
    gl.enableVertexAttribArray(slot);
    gl.vertexAttribPointer(slot, size, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(slot, 1);
  };

  const buffers = shapes.map((shape) => ({ place: buffer(shape.place), color: buffer(shape.color) }));
  const seeds = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    // The first number is the start time. It follows the order of the mosaic.
    seeds.set([(i / count) * 0.7 + Math.random() * 0.3, Math.random(), Math.random(), Math.random()], i * 4);
  }
  bind(4, buffer(seeds), 4);

  const uniform = Object.fromEntries(
    ['blend', 'time', 'entry', 'push', 'center', 'zoom', 'turn', 'pointer'].map((name) => [name, gl.getUniformLocation(program, name)]),
  );
  let bound = -1;

  return {
    /**
     * @param {{ stage: number, time: number, entry: number, push: number, center: number[], zoom: number[], turn: number[], pointer: number[] }} view
     */
    draw(view) {
      const from = Math.min(shapes.length - 2, Math.floor(view.stage));
      if (from !== bound) {
        bind(0, buffers[from].place, 4);
        bind(1, buffers[from].color, 3);
        bind(2, buffers[from + 1].place, 4);
        bind(3, buffers[from + 1].color, 3);
        bound = from;
      }
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniform1f(uniform.blend, view.stage - from);
      gl.uniform1f(uniform.time, view.time);
      gl.uniform1f(uniform.entry, view.entry);
      gl.uniform1f(uniform.push, view.push);
      gl.uniform2fv(uniform.center, view.center);
      gl.uniform2fv(uniform.zoom, view.zoom);
      gl.uniform2fv(uniform.turn, view.turn);
      gl.uniform2fv(uniform.pointer, view.pointer);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 3, count);
    },
    destroy() {
      for (const pair of buffers) {
        gl.deleteBuffer(pair.place);
        gl.deleteBuffer(pair.color);
      }
      gl.deleteProgram(program);
    },
  };
}

var clamp=function(v){ return Math.max(0,Math.min(1,v)); };
var hero=document.getElementById("bullStage"), track=document.getElementById("redTrack");

var image=new Image();
image.onerror=function(){ [hero,track].forEach(function(el){ if(el) el.classList.add("no-gl"); }); };
image.onload=function(){
  var mask=rasterize(function(ctx){ ctx.drawImage(image,0,0,RES,RES); });
  var count=innerWidth>860?4200:2600;
  // amber (or white) horns, a lighter head, and a darker neck
  function bull(horns,head,neck,loose){
    var shape=mosaic(mask,count,{relief:.42,blur:9,paint:function(x,y,rand){
      return y>.52+x*-.12 ? horns : mix(neck,head,clamp(.62+y*.8+x*.35+(rand()-.5)*.35));
    }});
    // recolor the loose triangles around the bull
    if(loose) for(var i=0;i<count;i++) if(shape.place[i*4+2]<-.8) shape.color.set(loose,i*3);
    return shape;
  }
  var green=bull(AMBER,LIME,GREEN);
  if(hero) start(hero,[green,green],function(){ return 0; });
  if(track){
    var caps=track.querySelectorAll(".red-cap"), shown=-1;
    // how far the page has scrolled through the tall section, from 0 to 1
    start(track,[green,bull(WHITE,RED,DARKRED,ROSE)],function(){
      var box=track.getBoundingClientRect(), length=box.height-innerHeight;
      var blend=still||length<=0 ? 1 : clamp((-box.top/length-.12)/.66);
      var on=blend>.5?1:0;
      if(on!==shown){ shown=on; caps.forEach(function(c,i){ c.classList.toggle("on",i===on); }); track.classList.toggle("is-red",on===1); }
      return blend;
    });
  }
};
image.src=BULL_MASK;

/* one canvas; getBlend says how far it is between the two shapes */
function start(stage,shapes,getBlend){
  var canvas=stage.querySelector("canvas"), btn=stage.querySelector(".bull-btn");
  var swarm=createSwarm(canvas,shapes); if(!swarm) return stage.classList.add("no-gl");
  var frame=0, visible=false, began=0, previous=0, blend=null, turn=[-.2,.08];
  var pointer={x:9,y:9,push:0,want:0};
  function render(now){
    frame=0; if(!visible) return;
    began=began||now;
    var step=Math.min(.05,(now-(previous||now))/1000), time=(now-began)/1000; previous=now;
    var goal=getBlend();
    blend=blend===null||still ? goal : blend+(goal-blend)*(1-Math.exp(-step*9));
    pointer.push+=(pointer.want-pointer.push)*(1-Math.exp(-step*6));
    var aim=pointer.want?[pointer.x*.35,-pointer.y*.25]:[0,0];
    var sway=still?[-.2,.08]:[Math.sin(time*.45)*.24,Math.cos(time*.37)*.09];
    turn=turn.map(function(v,i){ return v+(aim[i]+sway[i]-v)*(still?1:1-Math.exp(-step*4)); });
    swarm.draw({stage:blend,time:time,entry:still?1:Math.min(1,time/1.7),push:pointer.push,
      center:[0,0],zoom:[.8,.8],turn:turn,pointer:[pointer.x,pointer.y]});
    if(!still) schedule();
  }
  function schedule(){ if(!frame) frame=requestAnimationFrame(render); }
  new ResizeObserver(function(){
    var ratio=Math.min(1.5,devicePixelRatio||1);
    canvas.width=Math.round(canvas.clientWidth*ratio); canvas.height=Math.round(canvas.clientHeight*ratio);
    schedule();
  }).observe(canvas);
  // pause while scrolled out of view
  new IntersectionObserver(function(e){ visible=e[0].isIntersecting; previous=0; if(visible) schedule(); }).observe(stage);
  canvas.addEventListener("webglcontextlost",function(e){ e.preventDefault(); visible=false; stage.classList.add("no-gl"); });
  if(still) return;
  btn.addEventListener("pointermove",function(e){
    var b=canvas.getBoundingClientRect();
    pointer.x=((e.clientX-b.left)/b.width)*2-1; pointer.y=1-((e.clientY-b.top)/b.height)*2; pointer.want=1;
  });
  btn.addEventListener("pointerleave",function(){ pointer.want=0; });
  btn.addEventListener("pointerup",function(e){ if(e.pointerType==="touch") pointer.want=0; });
  // click: break apart and fly back together
  btn.addEventListener("click",function(){ began=0; schedule(); });
}
})();
