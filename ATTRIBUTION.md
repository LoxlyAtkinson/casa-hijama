# Human body mesh attribution

The interactive body guide is a conversation aid. It is not a clinical model, a diagnosis or a treatment map.

**Man (`public/assets/casa-body.glb`).** An illustration made for this site in Blender 5.3. He is not a portrait of anyone. Everything he is made from is public domain (CC0 1.0), so no credit is required; the sources are listed so the work can be repeated:

- Body and eyes: Blender Studio, [Human Base Meshes 1.4.1](https://www.blender.org/download/demo-files/#assets), realistic male body (archive SHA-256 `811f43accbb31a88266d932f8f5563b2d13586fca0ba2693aad1f5fe582b3515`).
- Skin colours: MakeHuman community asset pack `skins02_cc0`, blended from "toigo light skin male bronze" and "onlytheghosts old eurasian male" (archive SHA-256 `1613f1ef3afca53094511d26620ed7cf1d2dedc29ed3d384d60bdebe250698ae`), placed with the MakeHuman base figure from MPFB 2.0.18.
- Muscle relief, hair, beard, brows and shorts were made for this site. The body beneath the shorts was removed.

**Skeleton (`public/assets/casa-skeleton.glb`).** Adapted from the **BodyParts3D 4.0 PART-OF tree** 99% polygon-reduced OBJ archive.

- Required source credit: **BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International.**
- Sources: [official archive](https://dbarchive.biosciencedbc.jp/data/bodyparts3d/LATEST/partof_BP3D_4.0_obj_99.zip) (SHA-256 `1fba9424c85fafa28ccebf939fd4a6b36cce216f51ae5936f790b0419cccee11`, downloaded 2026-12-23), [element mapping](https://dbarchive.biosciencedbc.jp/data/bodyparts3d/LATEST/partof_element_parts.txt), [official licence and README](https://dbarchive.biosciencedbc.jp/data/bodyparts3d/LATEST/README_e.html).
- Licence: [Creative Commons Attribution 4.0 International](https://creativecommons.org/licenses/by/4.0/).
- Changes: 239 bone, disc and cartilage meshes were simplified, moved and turned joint by joint to fit the man above, pushed inwards where they touched the skin, coloured, shaded and joined. The teeth are illustrations made for this site.

The four `public/assets/body-skin-*.webp` and `public/assets/body-bones-*.webp` pictures are taken from these two models. The build steps are in `scripts/body-model/`.

# Symbol font

The arrows and small signs in `src/styles.css` (font name `Casa signs`) are 29 glyphs taken unchanged from DejaVu Sans, Copyright (c) 2003 Bitstream, Inc. and (c) 2006 Tavmjong Bah. Licence: https://dejavu-fonts.github.io/License.html
