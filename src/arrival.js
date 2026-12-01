import * as T from "three";

// Two ground ribbons and a translucent upright rim share the same surveyed slope.
export function createArrival(scene, ground) {
  const group = new T.Group();
  const clock = { value: 0 };
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    uniforms: { clock },
    vertexShader: `varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `uniform float clock;varying vec2 v;void main(){
      float rim=1.-smoothstep(0.,.9,v.y);
      float pulse=.82+.18*cos(clock*2.-v.x*6.283);
      gl_FragColor=vec4(mix(vec3(.12,.88,.56),vec3(.88,1.,.65),rim*rim),rim*pulse);
      #include <colorspace_fragment>
    }`,
  });
  const positions = [],
    uv = [],
    indices = [];
  for (const [inner, outer, height] of [
    [4.25, 4.65, 0],
    [4.75, 5, 0],
    [4.75, 4.75, 1.5],
  ]) {
    const offset = positions.length / 3;
    for (let i = 0; i <= 80; i++) {
      const angle = (i * Math.PI) / 40;
      for (const [r, y, v] of [
        [inner, 0, 0],
        [outer, height, 1],
      ]) {
        positions.push(Math.cos(angle) * r, y, Math.sin(angle) * r);
        uv.push(i / 80, v);
      }
      if (i) {
        const k = offset + i * 2;
        indices.push(k - 2, k - 1, k, k - 1, k + 1, k);
      }
    }
  }
  const geo = new T.BufferGeometry();
  const coords = new T.Float32BufferAttribute(positions, 3);
  geo.setAttribute("position", coords);
  geo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  geo.setIndex(indices);
  group.add(new T.Mesh(geo, material));
  group.visible = false;
  scene.add(group);
  return {
    set(point) {
      group.visible = Boolean(point);
      if (!point) return;
      const [x, z] = point;
      group.position.set(x, 0, z);
      for (let i = 0; i < coords.count; i++)
        coords.setY(
          i,
          ground(x + coords.getX(i), z + coords.getZ(i)) +
            0.13 +
            positions[3 * i + 1],
        );
      coords.needsUpdate = true;
      geo.computeBoundingSphere();
    },
    update(time) {
      if (group.visible) clock.value = time;
    },
  };
}
