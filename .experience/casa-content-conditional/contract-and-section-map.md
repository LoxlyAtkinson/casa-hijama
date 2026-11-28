# Casa content conditional-state acceptance

The active parent contract is `../casa-cms-buildout/contract-and-section-map.md`, especially C9 and C11. This increment covers staff website content on `/super-admin`, private Treatment preview, public `/cupping-therapy`, and the image library. It preserves the existing brand, versioned publish controls, and Home image behavior. Supported viewports: 1280×850 and 390×844 CSS pixels, English, keyboard, and reduced motion.

C1 Staff can upload two valid images, search by name or description with keyboard, see only matches and an understandable no-match state.
C2 Unsaved content survives a media upload in the editor, stays unpublished, and blocks publishing until saved.
C3 Staff can choose an uploaded Treatment image and alt text, preview it privately, publish it, and see the same image on desktop and phone.
C4 Rejected file and full-library upload failures show useful feedback without discarding the unsaved draft.
C5 If a referenced uploaded image becomes unavailable, the public Treatment page shows a stable, descriptive fallback and keeps its neighbouring copy and booking action usable.
C6 Staff can reclaim quota by deleting an unused uploaded image. The CMS refuses deletion when an image is selected in the current editor or referenced by a saved draft, any version, site setting or product; deletion is authorized, CSRF protected, confirmed, audited, and leaves search and unsaved edits intact.

The content editor is a static work surface for deliberate reading and editing. The Treatment hero is the visual introduction beside the title, description, and booking action; image failure should settle to the built-in studio image without obscuring those neighbours. This contract is a test target, not a pass claim.
