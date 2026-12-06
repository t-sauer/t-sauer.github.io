import { createPointer, runCanvas } from './motion.ts';

const VERTEX = `
attribute vec2 position;
void main() {
  gl_Position = vec4(position, 0.0, 1.0);
}
`;

// For every pixel: the height of a slowly shifting field (a sum of sine waves plus a soft
// hill under the pointer), and how far that height is from the nearest contour level,
// converted to pixels with the field's screen-space slope. That gives evenly thick,
// antialiased lines without tracing them. Every 4th level is a stronger "major" line.
const FRAGMENT = `
#extension GL_OES_standard_derivatives : enable
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif

uniform vec2 size;      // CSS pixels
uniform float dpr;
uniform vec4 phase;     // time offsets of the four waves, already wrapped to 0..2π
uniform vec2 pointer;   // CSS pixels
uniform float pull;

const float FIRST = -3.2;
const float STEP = 0.42;
const float LAST = 16.0; // index of the highest level
const vec3 INK = vec3(247.0, 239.0, 227.0) / 255.0;

void main() {
  vec2 p = vec2(gl_FragCoord.x, size.y * dpr - gl_FragCoord.y) / dpr;
  vec2 d = p - pointer;
  float field =
    sin(p.x * 0.0049 - phase.x) +
    0.9 * sin(p.y * 0.0066 + phase.y) +
    1.1 * sin((p.x - p.y * 0.7) * 0.0043 + phase.z) +
    0.8 * sin(length(p - vec2(0.2, 0.75) * size) * 0.011 - phase.w) +
    1.1 * pull * exp(-dot(d, d) / 51200.0);

  float level = (field - FIRST) / STEP;
  float nearest = clamp(floor(level + 0.5), 0.0, LAST);
  float slope = length(vec2(dFdx(level), dFdy(level)));
  float distance = abs(level - nearest) / max(slope, 1e-4); // in device pixels

  bool major = mod(nearest, 4.0) < 0.5;
  float halfWidth = (major ? 1.2 : 1.0) * dpr * 0.5;
  float alpha = clamp(halfWidth + 0.5 - distance, 0.0, 1.0) * (major ? 0.4 : 0.16);
  gl_FragColor = vec4(INK * alpha, alpha);
}
`;

const TAU = Math.PI * 2;

/**
 * Slowly shifting topographic lines, drawn by the GPU. The pointer raises a soft hill that
 * the lines bend around. The CPU only passes in the time and the pointer, so this runs at
 * full frame rate even on slow phones. Without WebGL the backdrop just stays empty.
 */
export const initContours = () => {
  const canvas = document.querySelector<HTMLCanvasElement>(
    'canvas[data-contours]',
  );
  const section = canvas?.closest<HTMLElement>('.slide');
  if (!canvas || !section) return;

  const pointer = createPointer(section, {
    idle: (t, w, h) => [
      w * (0.5 + 0.25 * Math.sin(t * 0.00012)),
      h * (0.5 + 0.2 * Math.cos(t * 0.00015)),
    ],
    strength: { idle: 0.15, mouse: 0.7, touch: 1.5 },
    follow: { mouse: 0.03, touch: 0.09 },
    rise: { mouse: 0.02, touch: 0.07 },
  });

  runCanvas(section, canvas, (el) => {
    const gl = el.getContext('webgl', {
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'low-power',
    });
    if (!gl || !gl.getExtension('OES_standard_derivatives')) return null;

    let uniforms: Record<string, WebGLUniformLocation | null> | null = null;
    let dpr = 1;

    const setup = () => {
      const program = gl.createProgram();
      for (const [type, source] of [
        [gl.VERTEX_SHADER, VERTEX],
        [gl.FRAGMENT_SHADER, FRAGMENT],
      ] as const) {
        const shader = gl.createShader(type);
        if (!shader) return false;
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        gl.attachShader(program, shader);
      }
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return false;
      gl.useProgram(program);

      // one triangle that covers the whole canvas
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array([-1, -1, 3, -1, -1, 3]),
        gl.STATIC_DRAW,
      );
      const position = gl.getAttribLocation(program, 'position');
      gl.enableVertexAttribArray(position);
      gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

      uniforms = Object.fromEntries(
        ['size', 'dpr', 'phase', 'pointer', 'pull'].map((name) => [
          name,
          gl.getUniformLocation(program, name),
        ]),
      );
      gl.viewport(0, 0, el.width, el.height);
      return true;
    };
    if (!setup()) return null;

    // the GPU may drop the context (driver reset, too many tabs); rebuild once it's back
    el.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      uniforms = null;
    });
    el.addEventListener('webglcontextrestored', () => {
      setup();
    });

    return {
      resize: (_w, _h, ratio) => {
        dpr = ratio;
        gl.viewport(0, 0, el.width, el.height);
      },
      draw: (t, w, h) => {
        const p = pointer.step(t, w, h);
        if (!uniforms) return;
        // wrapped here in double precision: phones may only have 16-bit floats on the GPU
        const T = t * 0.00009 + 40;
        gl.uniform2f(uniforms.size, w, h);
        gl.uniform1f(uniforms.dpr, dpr);
        gl.uniform4f(
          uniforms.phase,
          T % TAU,
          (T * 1.1) % TAU,
          (T * 0.6) % TAU,
          (T * 1.4) % TAU,
        );
        gl.uniform2f(uniforms.pointer, p.x, p.y);
        gl.uniform1f(uniforms.pull, p.pull);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      },
    };
  });
};
