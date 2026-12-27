// Shadows for the whole map. The sun does not move, so they are drawn once and then cost almost nothing.
import * as T from 'three';
import { look, noShade } from './look';

export class FarShade {
  private light = new T.DirectionalLight();
  constructor(private size: number) {}
  /** reach: half the width of the map in metres. Things marked as moving are left out. */
  draw(renderer: T.WebGLRenderer, scene: T.Scene, way: T.Vector3, reach: number) {
    const l = this.light, s = l.shadow, m = renderer.shadowMap, was = m.enabled, resting: T.Object3D[] = [];
    s.mapSize.set(this.size, this.size); s.bias = -0.0009; s.normalBias = 0; Object.assign(s.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 10, far: reach * 3.4 }); s.camera.updateProjectionMatrix();
    l.castShadow = true; l.position.copy(way).multiplyScalar(reach * 1.7);
    scene.traverse((o) => { if (o.castShadow && (o.userData.moves || (o as T.Light).isLight)) { o.castShadow = false; resting.push(o); } });
    // three.js only draws shadows as part of a picture, so a tiny picture is taken with a camera that looks away from everything.
    const tiny = new T.WebGLRenderTarget(4, 4), eye = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 1), flat = new T.MeshBasicMaterial(); eye.position.set(0, 9e4, 0); eye.rotation.x = Math.PI / 2;
    scene.add(l, l.target); scene.overrideMaterial = flat; m.enabled = true; renderer.setRenderTarget(tiny);
    try { renderer.render(scene, eye); } finally { renderer.setRenderTarget(null); scene.overrideMaterial = null; scene.remove(l, l.target); m.enabled = was; for (const o of resting) o.castShadow = true; tiny.dispose(); flat.dispose(); }
    const depth = s.map?.depthTexture; if (!depth) { noShade(); return; }
    look.farMap.value = depth; look.farMat.value.copy(s.matrix); look.farOn.value = 1;
  }
  dispose() { this.light.shadow.dispose(); noShade(); }
}
