import json
from pathlib import Path
import bpy

# Ensure output directories exist
for d in [
    WORKSPACE / "blender" / "scripts",
    WORKSPACE / "blender" / "renders",
    WORKSPACE / "game" / "public" / "models",
]:
    d.mkdir(parents=True, exist_ok=True)

# Probe Principled BSDF sockets
tmp_mat = bpy.data.materials.new("__probe_mat")
tmp_mat.use_nodes = True
bsdf = next(n for n in tmp_mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
bsdf_inputs = [s.name for s in bsdf.inputs]
mat_props = [p.identifier for p in tmp_mat.bl_rna.properties if "alpha" in p.identifier or "blend" in p.identifier or "render" in p.identifier or "surface" in p.identifier]
bpy.data.materials.remove(tmp_mat)

# Probe glTF exporter args
gltf_props = list(bpy.ops.export_scene.gltf.get_rna_type().properties.keys())

# Probe EEVEE props
eevee_props = [p.identifier for p in bpy.context.scene.eevee.bl_rna.properties]

# Probe view_settings look options
looks = [i.identifier for i in bpy.types.ColorManagedViewSettings.bl_rna.properties["look"].enum_items]
transforms = [i.identifier for i in bpy.types.ColorManagedViewSettings.bl_rna.properties["view_transform"].enum_items]

# Probe engine options
engines = [i.identifier for i in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items]

RESULT = {
    "version": bpy.app.version_string,
    "engines": engines,
    "bsdf_inputs": bsdf_inputs,
    "mat_props": mat_props,
    "gltf_anim_props": [p for p in gltf_props if "anim" in p or "nla" in p or "action" in p or "export_" in p][:60],
    "gltf_all_count": len(gltf_props),
    "gltf_has_apply": "export_apply" in gltf_props,
    "gltf_has_yup": "export_yup" in gltf_props,
    "gltf_has_selected": "use_selection" in gltf_props,
    "gltf_has_image_format": "export_image_format" in gltf_props,
    "gltf_has_materials": "export_materials" in gltf_props,
    "gltf_has_anim_mode": "export_animation_mode" in gltf_props,
    "gltf_anim_mode_items": (
        [i.identifier for i in bpy.ops.export_scene.gltf.get_rna_type().properties["export_animation_mode"].enum_items]
        if "export_animation_mode" in gltf_props else []
    ),
    "gltf_has_nla_strips": "export_nla_strips" in gltf_props,
    "gltf_has_nla_merged": "export_nla_strips_merged_animation_name" in gltf_props,
    "eevee_props_sample": [p for p in eevee_props if any(k in p for k in ("sample", "ray", "bloom", "shadow", "gi", "gtao", "taa"))],
    "view_transforms": transforms,
    "looks_sample": looks[:15],
    "existing_objects": list(bpy.data.objects.keys()),
}
