import * as THREE from 'three';

export const uWindTime = { value: 0 };

export function applyVertexWind<T extends THREE.Material>(material: T, kind: 'cloth' | 'rally' | 'canopy'): T {
  material.customProgramCacheKey = () => 'wind-' + kind;
  material.onBeforeCompile = shader => {
    shader.uniforms.uWindTime = uWindTime;
    const displacement = kind === 'canopy' ? `
      float windPhase = 0.0;
      #ifdef USE_INSTANCING
        windPhase = dot(instanceMatrix[3].xz, vec2(0.39, 0.27));
      #endif
      float windWeight = smoothstep(-0.35, 0.48, position.y);
      transformed.x += 0.11 * windWeight * sin(uWindTime * 1.72 + windPhase);
      transformed.z += 0.07 * windWeight * cos(uWindTime * 1.28 + windPhase);
    ` : `
      float windWeight = ${kind === 'rally' ? 'clamp(position.x / 1.35, 0.0, 1.0)' : '(1.0 - smoothstep(0.0, 0.72, uv.y))'};
      transformed.z += 0.095 * windWeight * sin(uWindTime * 4.9 - uv.x * 6.0 + uv.y * 2.7);
    `;
    shader.vertexShader = 'uniform float uWindTime;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\n' + displacement
    );
  };
  return material;
}
