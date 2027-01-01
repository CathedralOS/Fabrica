# 3D PBR Rendering & PCBA Mesh (`source/rendering/`)

Diablo-style package map — `build.omg` + 6 focused doors:

| Door | Purpose | Modules |
| --- | --- | --- |
| [`core/`](core/) | 3D math, kinematic transforms, abstract scene & backend driver | `math3d.omg`, `kinematics.omg`, `scene.omg`, `backend.omg`, `render.omg` |
| [`mesh/`](mesh/) | Mesh scenes, GPU vertex/uniform packets, X-Ray partitioning, CPU PBR rasterizer | `mesh_scene.omg`, `mesh_packet.omg`, `mesh_partition.omg`, `mesh_render.omg`, `mesh_shade_util.omg`, `primitives.omg` |
| [`parts/`](parts/) | Procedural 3D IC/passive/connector/PCBA meshes, baked PCB textures, C² cable tubes | `parts_3d.omg`, `parts_connectors_3d.omg`, `parts_hardware_3d.omg`, `pcba_mesh.omg`, [`profile_board.omg`](parts/profile_board.omg), `pcb_texture.omg`, `cable_emit.omg` |
| [`studio/`](studio/) | Smooth vector molded etchings/decals & shared Studio PVM CRT bench prop | `decal_font.omg`, `decal_mesh.omg`, `studio_crt.omg` |
| [`gpu/`](gpu/) | Native Metal & shared WGSL/GLSL shader generators | `metal_renderer.omg`, `mesh_shader.omg`, `web_shaders.omg`, ... |
| [`tests/`](tests/) | Pure-Omega rendering & depth-shading tests | `backend_test.omg`, `mesh_test.omg`, `pcba_test.omg`, `render_test.omg`, `shading_depth_test.omg` |
