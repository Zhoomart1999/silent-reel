/**
 * FilmShaderPipeline — WebGL2 film-look fragment shader.
 *
 * Constructs a WebGL2 program from inline GLSL, uploads video frames as a
 * texture, and renders them with the full silent-era effect stack:
 *   gate weave → luminance → sepia/BW → grain → scratches → flicker → vignette
 *
 * prefers-reduced-motion: flicker and gate weave are zeroed before uploading
 * uniforms when the media query matches.
 *
 * Task 22 — Requirements 10.1–10.8, 10.10, 11.6, 13.3
 */

import type { FilmLook } from "@core/types.js";

// ---------------------------------------------------------------------------
// Vertex shader — full-screen quad via two triangles
// ---------------------------------------------------------------------------

const VERT_SRC = /* glsl */ `#version 300 es
in vec2 a_position;
in vec2 a_texCoord;
out vec2 v_texCoord;
void main() {
  gl_Position = vec4(a_position, 0.0, 1.0);
  v_texCoord  = a_texCoord;
}
`;

// ---------------------------------------------------------------------------
// Fragment shader — full effect pipeline
// ---------------------------------------------------------------------------

const FRAG_SRC = /* glsl */ `#version 300 es
precision highp float;

uniform sampler2D u_texture;
uniform vec2      u_resolution;
uniform float     u_time;
uniform float     u_sepia;
uniform float     u_grain;
uniform float     u_scratches;
uniform float     u_gateWeave;
uniform float     u_flicker;
uniform float     u_flickerValue;   // pre-computed per-frame random, uniform across fragments
uniform float     u_vignette;

in  vec2 v_texCoord;
out vec4 fragColor;

// Simple pseudo-random based on UV + time
float rand(vec2 co) {
  return fract(sin(dot(co, vec2(12.9898, 78.233))) * 43758.5453);
}

void main() {
  // 1. Gate weave — horizontal UV offset
  float weaveOffset = u_gateWeave * 0.005
    * sin(u_time * 7.3 + v_texCoord.y * 50.0);
  vec2 uv = v_texCoord + vec2(weaveOffset, 0.0);

  // 2. Sample texture
  vec4 color = texture(u_texture, uv);

  // 3. Luminance
  float lum = dot(color.rgb, vec3(0.299, 0.587, 0.114));

  // 4. Sepia / B&W blend
  vec3 bw    = vec3(lum);
  vec3 sepia = vec3(lum * 1.08, lum * 0.9, lum * 0.62);
  vec3 toned = mix(bw, sepia, u_sepia);

  // 5. Grain
  float grain = u_grain * (rand(v_texCoord + u_time) - 0.5) * 0.15;
  toned += vec3(grain);

  // 6. Scratches — darken a narrow vertical strip stochastically
  float scratchX = floor(v_texCoord.x * u_resolution.x
    * (1.0 - u_scratches + 0.01) + u_time * 13.0);
  float scratchRand = rand(vec2(scratchX, 0.5));
  float scratchWidth = 1.0 / u_resolution.x;
  bool inScratch = abs(v_texCoord.x - (scratchRand * (1.0 - scratchWidth))) < scratchWidth * 0.5;
  if (inScratch && u_scratches > 0.0) {
    toned *= 0.7;
  }

  // 7. Flicker — luminance variation, constant per frame via pre-computed value
  toned *= 1.0 + u_flicker * (u_flickerValue - 0.5) * 0.15;

  // 8. Vignette
  float dist = length((v_texCoord - 0.5) * 2.0);
  float vig  = 1.0 - u_vignette * smoothstep(0.3, 1.5, dist);
  toned *= vig;

  fragColor = vec4(clamp(toned, 0.0, 1.0), 1.0);
}
`;

// ---------------------------------------------------------------------------
// Full-screen quad geometry
// ---------------------------------------------------------------------------

// Two triangles covering clip space [-1,1]×[-1,1], UV [0,1]×[0,1].
// Layout: x, y, u, v  (4 floats per vertex, 6 vertices)
const QUAD_VERTS = new Float32Array([
  // x     y     u    v
  -1.0, -1.0, 0.0, 0.0,
   1.0, -1.0, 1.0, 0.0,
  -1.0,  1.0, 0.0, 1.0,
  -1.0,  1.0, 0.0, 1.0,
   1.0, -1.0, 1.0, 0.0,
   1.0,  1.0, 1.0, 1.0,
]);

const BYTES_PER_FLOAT = 4;
const STRIDE = 4 * BYTES_PER_FLOAT;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function compileShader(
  gl: WebGL2RenderingContext,
  type: GLenum,
  source: string,
): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error("Failed to create WebGL shader.");
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader) ?? "unknown error";
    gl.deleteShader(shader);
    throw new Error(`Shader compile error: ${log}`);
  }
  return shader;
}

function linkProgram(
  gl: WebGL2RenderingContext,
  vert: WebGLShader,
  frag: WebGLShader,
): WebGLProgram {
  const prog = gl.createProgram();
  gl.attachShader(prog, vert);
  gl.attachShader(prog, frag);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(prog) ?? "unknown error";
    gl.deleteProgram(prog);
    throw new Error(`Program link error: ${log}`);
  }
  return prog;
}

// ---------------------------------------------------------------------------
// FilmShaderPipeline
// ---------------------------------------------------------------------------

export class FilmShaderPipeline {
  /** True when WebGL2 is unavailable; draw() is a no-op in this state. */
  readonly unsupported: boolean;

  private readonly gl: WebGL2RenderingContext | null;
  private readonly program: WebGLProgram | null = null;

  // Uniform locations
  private uTexture: WebGLUniformLocation | null = null;
  private uResolution: WebGLUniformLocation | null = null;
  private uTime: WebGLUniformLocation | null = null;
  private uSepia: WebGLUniformLocation | null = null;
  private uGrain: WebGLUniformLocation | null = null;
  private uScratches: WebGLUniformLocation | null = null;
  private uGateWeave: WebGLUniformLocation | null = null;
  private uFlicker: WebGLUniformLocation | null = null;
  private uFlickerValue: WebGLUniformLocation | null = null;
  private uVignette: WebGLUniformLocation | null = null;

  private texture: WebGLTexture | null = null;

  constructor(canvas: HTMLCanvasElement) {
    const gl = canvas.getContext("webgl2");
    if (!gl) {
      this.gl = null;
      this.unsupported = true;
      return;
    }

    this.gl = gl;
    this.unsupported = false;

    try {
      const vert = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
      const frag = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
      this.program = linkProgram(gl, vert, frag);

      // Cache uniform locations
      this.uTexture      = gl.getUniformLocation(this.program, "u_texture");
      this.uResolution   = gl.getUniformLocation(this.program, "u_resolution");
      this.uTime         = gl.getUniformLocation(this.program, "u_time");
      this.uSepia        = gl.getUniformLocation(this.program, "u_sepia");
      this.uGrain        = gl.getUniformLocation(this.program, "u_grain");
      this.uScratches    = gl.getUniformLocation(this.program, "u_scratches");
      this.uGateWeave    = gl.getUniformLocation(this.program, "u_gateWeave");
      this.uFlicker      = gl.getUniformLocation(this.program, "u_flicker");
      this.uFlickerValue = gl.getUniformLocation(this.program, "u_flickerValue");
      this.uVignette     = gl.getUniformLocation(this.program, "u_vignette");

      // Build the full-screen quad VAO + VBO
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);

      const vbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, QUAD_VERTS, gl.STATIC_DRAW);

      const posLoc = gl.getAttribLocation(this.program, "a_position");
      const uvLoc  = gl.getAttribLocation(this.program, "a_texCoord");

      gl.enableVertexAttribArray(posLoc);
      gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, STRIDE, 0);

      gl.enableVertexAttribArray(uvLoc);
      gl.vertexAttribPointer(uvLoc, 2, gl.FLOAT, false, STRIDE, 2 * BYTES_PER_FLOAT);

      // Create a re-usable texture slot
      this.texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, this.texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    } catch (err) {
      console.error("FilmShaderPipeline init failed:", err);
      // Leave the pipeline in an unusable state; unsupported stays false but
      // draw() will be a no-op because program is null.
    }
  }

  /**
   * Render one frame with the film-look effect applied.
   *
   * @param source      - Current video frame or HTMLVideoElement.
   * @param look        - FilmLook preset parameters.
   * @param timeSeconds - Seconds since playback start (drives animated grain / weave).
   */
  draw(
    source: VideoFrame | HTMLVideoElement,
    look: FilmLook,
    timeSeconds: number,
  ): void {
    const gl = this.gl;
    if (!gl || !this.program) return;

    // Respect prefers-reduced-motion
    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const flickerStrength   = reducedMotion ? 0 : look.flickerStrength;
    const gateWeaveAmplitude = reducedMotion ? 0 : look.gateWeaveAmplitude;

    // Pre-compute per-frame flicker random value (constant across all fragments).
    const flickerValue = Math.random();

    gl.useProgram(this.program);

    // Upload texture — VideoFrame and HTMLVideoElement share the same texImage2D overload.
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      source as HTMLVideoElement,
    );

    // Resolution
    gl.uniform2f(this.uResolution, gl.drawingBufferWidth, gl.drawingBufferHeight);

    // Time
    gl.uniform1f(this.uTime, timeSeconds);

    // Color mode: sepia = 1.0, bw = 0.0
    gl.uniform1f(this.uSepia, look.colorMode === "sepia" ? 1.0 : 0.0);

    // Effect strengths
    gl.uniform1f(this.uGrain,       look.grainIntensity);
    gl.uniform1f(this.uScratches,   look.scratchDensity);
    gl.uniform1f(this.uGateWeave,   gateWeaveAmplitude);
    gl.uniform1f(this.uFlicker,     flickerStrength);
    gl.uniform1f(this.uFlickerValue, flickerValue);
    gl.uniform1f(this.uVignette,    look.vignetteRadius);

    // Texture unit 0
    gl.uniform1i(this.uTexture, 0);

    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }
}
