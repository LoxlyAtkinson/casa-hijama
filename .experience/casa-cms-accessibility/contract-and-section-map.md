# CMS accessibility acceptance slice

Active parent contract: `../casa-cms-buildout/contract-and-section-map.md`, especially C11 and C12. This is an authorized implementation and browser verification slice. Preserve Casa colors, existing routes, booking/enquiry persistence, private data boundaries and staff roles. Test English at 1280×800 and 390×844 CSS px. No production writes.

C1 Admin Booking setup, Appointments, Website content and Notifications can be reached and used by keyboard with visible focus and a sensible heading and control order.
C2 The same admin states and public booking and enquiry dialogs remain readable without page-level horizontal overflow at 390 px.
C3 Dark mode is user selectable, applies to admin and public dialogs, and remains legible with visible focus.
C4 Reduced motion removes avoidable transforms and animation in the checked controls while preserving interaction and focus recovery.
C5 Booking requires treatment before a day; keyboard opening and Escape closing restore focus. Enquiry also opens by keyboard and restores focus on Escape.
C6 Browser evidence binds route, state, observed viewport, revision/build hash and timestamp. Failures remain recorded until repaired and independently reviewed.

| Surface | Purpose and neighbour | Motion and conditional treatment |
|---|---|---|
| Admin navigation and Booking setup | Staff sets hours and treatment details before public slots | Static forms and status, keyboard focus and narrow layout |
| Appointments | Review customer requests next to Booking setup | Static record and empty state; no meaning conveyed by motion |
| Website content | Draft, preview and publish site copy | Static editor and image library; error and no-result states |
| Notifications | Review worker health and message jobs | Static status and test form; feedback remains readable |
| Public booking dialog | Visitor chooses treatment, day and details | Modal focus and explicit treatment gate; reduced motion preserves function |
| Public enquiry dialog | Visitor sends questions to staff and optional WhatsApp | Modal focus and explicit consent; Escape restores trigger |

This slice does not independently prove every parent C11 flow, a real email inbox, live production, or full screen reader behavior.
