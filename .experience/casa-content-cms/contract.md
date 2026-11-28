# Content studio acceptance contract

Scope: the Casa CMS Website content screen and draft preview on existing public routes. Keep the existing Casa identity, page sections, booking/shop behaviour and operational settings.

C1 A signed-in authorized staff member opens Website content and sees the current published version, draft revision, editable home/shop/team copy and version history. An unsigned visitor cannot read the draft API.

C2 Saving the draft changes only the draft. The live home and shop retain the published words. A success or actionable error is visible.

C3 Preview opens the actual public page with saved draft words and a clear private-preview banner. An unsigned preview URL shows the live site with an unavailable banner, not draft content.

C4 Publishing the saved draft changes the public home/shop/team words, creates a version, clears the unpublished count and leaves unrelated booking/commerce settings unchanged.

C5 Stale revision or a concurrent direct settings change cannot silently overwrite newer content. The editor shows a recovery path to reload or discard.

C6 Restoring an older version requires explicit confirmation, publishes a new version, replaces the draft, and the public page displays the restored words. The history shows the restoration source.

C7 Desktop and 390px layouts, keyboard navigation, loading/error states, light/dark themes and reduced-motion use remain operable. Final captures must identify route, state, viewport, revision and source hash; a fresh blind judge assesses rendered evidence and interaction log.

Code/build/DB checks are supporting evidence only for C1-C7. This contract remains unpassed until integrated browser proof and independent acceptance.
