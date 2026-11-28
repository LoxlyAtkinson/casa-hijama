# Casa CMS image library acceptance contract

Affected routes: `/super-admin` and `/admin` Website content; signed-in Home and treatment previews; public Home and treatment pages; local business export/restore. Roles: Super Admin and staff can upload/edit; visitors can view published images only. Viewports: 1280×850 desktop, 390×844 mobile. Locale: English. Preserve existing Casa colors, site layout, default static images, content version flow and older export recovery.

C1 Staff can upload a JPG, PNG or WebP with a descriptive image label. Browser redraws to still WebP, strips embedded metadata, and errors clearly for unsupported, oversized or malformed files. Unauthorized and CSRF-less requests fail.

C2 Media library shows all saved images and allows searching by name or description. Home and treatment image controls allow choosing an uploaded image and editing a contextual alt description. Uploading must not discard unsaved content edits.

C3 A saved draft appears only in signed-in preview. Public Home and treatment pages continue showing the published version until publish. Published image loads with correct MIME, no script execution, accurate alt, and immutable content URL. A previous version can be restored without losing the uploaded asset.

C4 Business export includes image bytes; guarded local restore verifies integrity and atomically restores image rows and version references. Older exports without `site_media` remain valid. Public image URLs survive restore.

C5 Desktop and mobile editor/public content fit without horizontal overflow, keyboard controls retain labels and feedback, and image load failure is visible through the normal browser image behavior. Existing section order remains: content heading, draft fields/actions, image library, live version, version history. The library is static for reading; preview/publish/rollback are action-driven rather than animated.

Change list: 1. Add DB media table and upload/public serving. 2. Integrate image selection and alt text into versioned content. 3. Include media in business export/restore. 4. Verify auth, integrity, browser display and rollback. 5. Document operational limits.
