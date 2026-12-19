import * as T from "three";

export function release(root: T.Object3D) {
  const resources = new Set<T.BufferGeometry | T.Material | T.Texture>();
  root.traverse((obj) => {
    if (
      obj instanceof T.Mesh ||
      obj instanceof T.Line ||
      obj instanceof T.Points
    ) {
      if (obj instanceof T.InstancedMesh) obj.dispose();
      resources.add(obj.geometry);
      const materials = Array.isArray(obj.material)
        ? obj.material
        : [obj.material];
      for (const material of materials) {
        if (resources.has(material)) continue;
        resources.add(material);
        for (const v of Object.values(material))
          if (v instanceof T.Texture) resources.add(v);
      }
      if (obj instanceof T.SkinnedMesh) obj.skeleton.dispose();
    }
  });
  for (const resource of resources) {
    if (
      resource instanceof T.Texture &&
      typeof ImageBitmap !== "undefined" &&
      resource.image instanceof ImageBitmap
    )
      resource.image.close();
    resource.dispose();
  }
  root.clear();
}
