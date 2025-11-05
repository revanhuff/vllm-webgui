"use client";
import { useEffect, useRef } from "react";

export default function FBMBackground() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const gl = canvas.getContext("webgl2", { alpha: true })!;
    if (!gl) return console.error("WebGL2 not supported");

    // --- Resize with devicePixelRatio fix ---
    const resize = () => {
      const dpr = window.devicePixelRatio || 1;
      const displayWidth = Math.floor(window.innerWidth * dpr);
      const displayHeight = Math.floor(window.innerHeight * dpr);

      canvas.width = displayWidth;
      canvas.height = displayHeight;
      canvas.style.width = "100vw";
      canvas.style.height = "100vh";

      gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    };
    resize();
    window.addEventListener("resize", resize);

    // --- Vertex shader ---
    const vertexShaderSource = `
      attribute vec2 position;
      void main() {
        gl_Position = vec4(position, 0.0, 1.0);
      }
    `;

    // --- Fragment shader (same as slow smooth ribbon version) ---
    const fragmentShaderSource = `
      precision highp float;

      uniform vec2 u_resolution;
      uniform float u_time;

      float wave(float x, float freq, float speed, float phase) {
        return sin(x * freq + u_time * speed + phase);
      }

      void main() {
        vec2 uv = gl_FragCoord.xy / u_resolution.xy;
        uv.y /= u_resolution.x / u_resolution.y;

        float t = u_time * 0.2;

        float yWave = 0.0;
        yWave += 0.25 * wave(uv.x * 3.0, 1.2, 0.9, 0.0);
        yWave += 0.20 * wave(uv.x * 5.0, 1.0, 1.1, 1.3);
        yWave += 0.15 * wave(uv.x * 8.0, 0.9, 1.3, 3.0);

        float offset = sin(uv.x * 2.0 + t) * 0.15;
        float blend = smoothstep(0.4, 0.7, uv.y + offset + yWave);

        vec3 babyPink = vec3(1.0, 0.78, 0.86);
        vec3 babyBlue = vec3(0.68, 0.85, 1.0);
        vec3 lavender = vec3(0.82, 0.75, 1.0);
        vec3 softWhite = vec3(0.98, 0.96, 1.0);

        float colorShift = sin(uv.x * 2.5 - t * 0.6) * 0.5 + 0.5;
        vec3 colorA = mix(babyPink, lavender, colorShift);
        vec3 colorB = mix(babyBlue, softWhite, 1.0 - colorShift);
        vec3 finalColor = mix(colorA, colorB, blend);

        float dist = distance(uv, vec2(0.5));
        finalColor *= smoothstep(0.9, 0.4, dist);

        gl_FragColor = vec4(finalColor, 0.45);
      }
    `;

    const compileShader = (type: number, src: string) => {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, src);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        console.error(gl.getShaderInfoLog(shader));
      }
      return shader;
    };

    const vertexShader = compileShader(gl.VERTEX_SHADER, vertexShaderSource);
    const fragmentShader = compileShader(gl.FRAGMENT_SHADER, fragmentShaderSource);

    const program = gl.createProgram()!;
    gl.attachShader(program, vertexShader);
    gl.attachShader(program, fragmentShader);
    gl.linkProgram(program);
    gl.useProgram(program);

    const vertices = new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]);
    const position = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, position);
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(program, "position");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    const uTime = gl.getUniformLocation(program, "u_time");
    const uResolution = gl.getUniformLocation(program, "u_resolution");

    const start = performance.now();
    const render = () => {
      const now = performance.now();
      const time = (now - start) * 0.001;
      gl.uniform1f(uTime, time);
      gl.uniform2f(uResolution, canvas.width, canvas.height);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      requestAnimationFrame(render);
    };
    render();

    return () => window.removeEventListener("resize", resize);
  }, []);

  return (
    <canvas
      ref={canvasRef}
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        width: "100vw",
        height: "100vh",
        zIndex: -1,
        pointerEvents: "none",
      }}
    />
  );
}
