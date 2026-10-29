DNA section pass and a single gray DNA badge in the tree (D79, D80). Details: docs/state/dna-ui-pass.md.

DNA section (apps/web):
- Overview: block "Uploaded DNA kits" with the owner name of each kit, company, matches, Y and mt haplogroups, comparison on or off.
- "Add DNA test" only on "Manage DNA kits"; "Add DNA match" and manual match entry removed; match popup removed.
- Matches grouped by relation; "View match" expands a card "you / probable relation / match" without segments, age or cM.
- "Go to tree" opens the tree on the person (?person=); for another user's match (only when both sides disclose, D65) "Request access to the tree" via the existing join requests.
- Compare tool: "By tree" / "By DNA" lines and a verdict; the same person in two kits is named so (API POST /dna/compare returns samePerson, treeRelationKey, dnaRelationKey; existing fields unchanged).

Tree (apps/web-tree):
- One gray 24 px badge with a white straight double helix for people with a DNA test; the red circle and the gold circle with a counter are removed; the badge opens the person's matches page.
- ?person= is applied in App after setTreeId.

Checks: npm run test:host 1057/1057, tsc clean, build:web and build:tree succeed. Controller: CONFIRMED (second round after the focus fix).
Not checked: browser view of the tree badge and the compare tool on real data. No migrations, no database changes.
