# Visual Reference Register: Phase 1A

**Scope.** This is a text-only register (DR-14). Every entry below was opened in headed, GPU-backed Chromium (Playwright 1.x, `--use-angle=d3d11`, viewport 1440×900, locale en-US). The renderer reported for every successful session was `ANGLE (Intel, Intel(R) Iris(R) Xe Graphics … Direct3D11)`.

**Method.**
- The script was [inspect_references.py](../../scripts/review/inspect_references.py).
- Navigation evidence (URL, final URL, HTTP status, title, UTC timestamp, renderer) was written to the ignored `studio/.artifacts/playwright/reference-inspection/navigation-log.json`.
- The script took three viewport captures per page (top, then after +900 px and +2250 px of scroll). It merged them into one 720 px contact image for reading and deleted the full-size captures.
- The contact images were read once to write this register and then deleted. Nothing from any source was copied into the repository, traced, downloaded or redistributed.
- Observations describe only what was visible in those captures. Where a page was blocked or obstructed, the entry says so. Nothing was inferred beyond what was visible.

**Coverage.** 23 sources attempted. 20 sources yielded usable visual evidence, plus 1 partial (Porsche). 2 sources were not inspected (Lusion and Awwwards). The plan required at least 12.

---

## A. Cinematic web and product presentation

### A1. Active Theory: https://activetheory.net/
- **Inspected:** yes. 2026-12-06T16:08:30Z. HTTP 200. Redirected to `/work`. Title "Active Theory · Creative Digital Experiences". The network never went idle (the page streams continuously), so it was inspected after a timeout.
- **Observed:** a dark WebGL canvas with a work index in floating panels and saturated purple/violet particle and glow fields. The UI chrome is minimal and sits on top of a continuously animated scene.
- **Principle:** the 3D scene can *be* the page, with thin, sparse chrome over it.
- **Do not copy:** particle fields, purple glow, and floating-panel galleries. These are the "generic WebGL agency" clichés that AEROGUARD must avoid (DR-08: no decorative particles).
- **Relevance:** mostly a counter-reference. It confirms that the Hangar Nocturne palette must come from light falloff on real materials, not from emissive glow.

### A2. Bruno Simon: https://bruno-simon.com/
- **Inspected:** yes. 2026-12-06T16:09:04Z. HTTP 200. The title is a string of emoji. Only the initial "click to start" landing state was reached. The interactive world was not entered (it needs user input).
- **Observed:** a landing state with a start prompt. The visible assets are low-poly, toy-like and flat-shaded.
- **Principle:** an explicit start gesture before heavy 3D. A visitor's first action is rewarded by the scene coming alive.
- **Do not copy:** the toy aesthetic, the vehicle-driving interaction, and any of its models or layout.
- **Relevance:** low for asset look. Supports the Awakening and Skip idea in later phases only.

### A3. Apple Mac Pro: https://www.apple.com/mac-pro/
- **Inspected:** yes, but redirected. 2026-12-06T16:12:06Z. HTTP 200. Final URL `https://www.apple.com/mac/` (title "Mac - Apple"). The Mac Pro product page no longer exists at this URL, so the generic Mac page was observed instead.
- **Observed:**
  - A light-grey page with a large "Mac" heading over a strip of small product thumbnails.
  - An "Explore the lineup" carousel. Each laptop is photographed alone on a white card, above a short name, a one-line claim, a price and two actions.
  - Very large section headings with wide whitespace.
- **Principle:** one hero object, isolated on a quiet field, with typography given real negative space.
- **Do not copy:** Apple layout, imagery, type or product forms.
- **Relevance:** medium. Informs the framing studies (negative space reserved for type).

### A4. Apple MacBook Pro: https://www.apple.com/macbook-pro/
- **Inspected:** yes. 2026-12-06T16:20:42Z. HTTP 200. Title "MacBook Pro - Apple". A region chooser bar was visible but did not obstruct content.
- **Observed:** a pure black stage. Two products photographed at a low 3/4 angle with a strong cool-white key on the screens. Centred headline stacks. Below that, a comparison grid of large numerals with small line icons, all white-on-black with very restrained accent colour (orange "New" label only).
- **Principle:**
  - Monumental numerals on a dark field read as precise, not decorative.
  - One accent colour used sparingly for status.
  - A comparison set out as aligned columns of large values.
- **Do not copy:** the layout, icons, product imagery or copy.
- **Relevance:** medium-high for later phases (the Reveal numeral and metric tables). It also confirms the low 3/4 hero angle with a dark falloff.

### A5. Porsche 911: https://www.porsche.com/international/models/911/
- **Inspected:** partial. 2026-12-06T16:20:59Z. HTTP 200. Redirected to `/models/911/configure/`, a model-overview listing (title "All 911 Models | Porsche International"). A cookie-consent dialog covered the centre of every capture, and consent was deliberately not given.
- **Observed (visible margins only):** a light-grey page, a thin sans-serif wordmark, a large light-weight "Model overview" heading, filter checkboxes, and specification figures ("290 kW / 394 PS", "294 km/h") with small grey captions.
- **Principle:** technical figures set as a large value plus a small caption.
- **Do not copy:** anything. The evidence is too limited to inform the look.
- **Relevance:** low. Recorded for honesty, not used.

### A6. Lusion: https://lusion.co/
- **Inspected:** **no.** Two attempts failed. The second, at 2026-12-06T16:19:43Z, returned `net::ERR_CONNECTION_TIMED_OUT`. No observations are recorded and no prior-knowledge principles are substituted.

### A7. Awwwards (3D category): https://www.awwwards.com/websites/3d/
- **Inspected:** **no.** 2026-12-06T16:12:25Z. HTTP **403**, empty title. The site refused the automated browser, so no content was observed.

### A8. CSS Design Awards: https://www.cssdesignawards.com/
- **Inspected:** yes. 2026-12-06T16:12:40Z. HTTP 200.
- **Observed:** a showcase index of site thumbnails in a card grid. The individual award winners were not opened.
- **Principle:** none specific to the asset. It confirms that card-grid showcase layouts are the commodity pattern to avoid as a primary layout (D03.4 anti-generic checklist).
- **Do not copy:** the grid layout or any showcased site.
- **Relevance:** low.

## B. Manufacturer public product pages (engines)

### B1. GE Aerospace GE9X: https://www.geaerospace.com/commercial/aircraft-engines/ge9x
- **Inspected:** yes. 2026-12-06T16:12:56Z. HTTP 200. Title "GE9X Engine | GE Aerospace". The network did not go idle. A cookie banner was visible but did not obstruct the hero.
- **Observed:**
  - The hero rendered as a full-black field (no imagery appeared in the capture) carrying only large white headings ("GE9X Engine", "Born of power and efficiency") and a short paragraph.
  - Further down: a photograph of a person in front of very large, dark, broad, strongly curved fan blades with lighter edges, and an aircraft above clouds.
- **Principle:**
  - A black field with large light type is enough to set a premium tone.
  - Wide-chord curved blades with a lighter edge make twist and curvature legible.
  - A person for scale is a strong idea, but out of scope here.
- **Do not copy:** GE photography, blade shapes, branding or exact blade count. AEROGUARD uses its own titanium-look generic blade (22 blades) and no human figure.
- **Relevance:** high for the fan frontal render (evidence item 1).

### B2. CFM LEAP: https://www.cfmaeroengines.com/leap/
- **Inspected:** yes. 2026-12-06T16:13:28Z. HTTP 200. Final URL without trailing slash. Title "LEAP Overview - CFM International".
- **Observed:**
  - The hero photograph shows an engine core in a red factory build stand, densely dressed with external pipes, harnesses, brackets and bolted flanges.
  - Below: serif headings and very large purple numerals ("+100m", "+150"), a cookie dialog at the lower left, and an aircraft photograph.
- **Principle:**
  - External dressing (tubes, bosses, flanges and bolt rows) is what makes a core read as real hardware rather than a smooth shape.
  - Density varies: busy on the core, calm on the fan case.
- **Do not copy:** the dressing layout, the engine shape, the stand, or branding.
- **Relevance:** high for the detail hierarchy (rubric C). It justifies fuel-nozzle stems, igniters, bosses and bolt rings on the combustor case.

### B3. Rolls-Royce UltraFan: https://www.rolls-royce.com/innovation/ultrafan.aspx
- **Inspected:** yes. 2026-12-06T16:13:51Z. HTTP 200.
- **Observed:**
  - The hero is a stylised fan render in glowing cyan and teal, with blades that read as luminous and almost translucent, on a muted violet-grey field under a white headline.
  - A later section shows a saturated-blue fan still behind a play button.
  - A cookie banner covered part of each capture.
- **Principle:** a cool teal atmosphere reads at once as aerospace and clean technology. Here, though, the colour is *in the object* (emissive, translucent), which gives up material credibility.
- **Do not copy:** the render, fan geometry, glow or translucency, or colour grading.
- **Relevance:** medium, and partly a counter-reference for lighting (rubric G and J). Keep Petrol Teal in the environment and the falloff; the metal stays metal.

### B4. Pratt & Whitney GTF: https://www.prattwhitney.com/en/products/commercial-engines/gtf
- **Inspected:** yes, partly obstructed. 2026-12-06T16:14:14Z. HTTP 200. Redirected to `https://www.rtx.com/en/prattwhitney/products/commercial-engines/gtf`. A cookie overlay covered part of each capture.
- **Observed:** a front-on nacelle with the fan visible inside the inlet lip, and a light inlet lip against a darker fan face.
- **Principle:** the inlet lip reads as a bright ring framing the darker fan. This is useful for the complete-engine silhouette study.
- **Do not copy:** nacelle shape, branding or photography.
- **Relevance:** medium for the framing and silhouette sheet.

### B5. MTU Aero Engines (engines index): https://www.mtu.de/engines/
- **Inspected:** yes, partly obstructed. 2026-12-06T16:14:37Z. HTTP 200. A privacy dialog covered the centre of every capture, and consent was not given.
- **Observed:**
  - A hero photograph of a technician working on a densely dressed engine.
  - An "engine portfolio" of product renders on pale blue-grey cards: three-quarter engine views with cut-back nacelles exposing fan and core.
  - The metal reads as light satin grey with soft highlights, not mirror chrome.
- **Principle:** satin (mid-roughness) metals keep form legible. Chrome-like low roughness hides shape.
- **Do not copy:** renders or product shapes.
- **Relevance:** high for material plausibility (rubric E). It sets the roughness floor for steel and nickel families (no mirror finishes).

## C. Educational and technical sources

### C1. NASA Glenn: Turbofan Engine: https://www.grc.nasa.gov/www/k-12/airplane/aturbf.html
- **Inspected:** yes. 2026-12-06T16:14:54Z. HTTP 200. Title "Turbofan Engine".
- **Observed:** a flat, colour-coded schematic of a turbofan showing fan, compressor, burner, turbine and nozzle as coloured regions, with station labels. Simple and diagrammatic.
- **Principle:**
  - The educational structure is the module order and station numbering along the axis.
  - This is the semantic backbone of the module hierarchy and hotspots.
- **Do not copy:** the drawing or its colour scheme. Its visual quality is the opposite of the target.
- **Relevance:** high for semantics (module split, station 3 for sensors). Low for look.

### C2. NASA Glenn: Compressors: https://www.grc.nasa.gov/www/k-12/airplane/compress.html
- **Inspected:** yes. 2026-12-06T16:15:11Z. HTTP 200. Title "Compressors".
- **Observed:**
  - A photograph of a large multi-stage axial compressor rotor (labelled "only rotor shown") with a person beside it, and a centrifugal compressor photograph.
  - A simple teal 3D turbojet section with the compressor highlighted.
  - The text explains that a multistage axial compressor multiplies a small pressure rise per stage "from row to row".
- **Principle:**
  - The rotor alone is a drum of many closely spaced blade rows.
  - Stages are repeated rotor-and-stator pairs, and the stator is a separate stationary group.
- **Do not copy:** the drawing.
- **Relevance:** high for the HPC stage (rotor and stator as sibling groups; converging flowpath in `flowpath.py`).

### C3. NASA Glenn: Combustor / Burner: https://www.grc.nasa.gov/www/k-12/airplane/burner.html
- **Inspected:** yes. 2026-12-06T16:15:27Z. HTTP 200. Title "Combustor - Burner".
- **Observed:**
  - Photographs of burner "cans" and of an annular burner liner (a perforated metal ring).
  - Simple 3D diagrams of annular, can and can-annular layouts, with the outer casing in red and the liner in orange.
  - A turbojet section with the burner between compressor and turbine.
  - The text states the liner "is often perforated to enhance mixing".
- **Principle:**
  - In the annular layout, liner rings sit inside an outer casing around the shaft.
  - Rows of perforations are the defining surface feature of a liner.
- **Do not copy:** the drawings or photographs.
- **Relevance:** medium-high for the combustor layout (liner rings inside the case; perforation rows).

### C4. Wikipedia: Turbofan: https://en.wikipedia.org/wiki/Turbofan
- **Inspected:** yes. 2026-12-06T16:15:42Z. HTTP 200.
- **Observed:**
  - The lead image is an animated cutaway render of a two-spool high-bypass turbofan, shaded green and teal.
  - Parts are numbered: nacelle, fan, LP compressor, HP compressor, combustion chamber, HP turbine, LP turbine, core nozzle and fan nozzle. Spools are colour-coded.
  - Body text and an efficiency chart follow.
- **Principle:**
  - The high-bypass proportion is a large fan diameter relative to a slim core.
  - Modules follow a fixed order along the axis.
  - Each spool is a separate rotating group.
- **Do not copy:** diagrams or photos (licences vary per file and none are used).
- **Relevance:** high for silhouette and proportion (rubric A) and the splitter placement.

### C5. Wikipedia: Axial compressor: https://en.wikipedia.org/wiki/Axial_compressor
- **Inspected:** yes. 2026-12-06T16:15:59Z. HTTP 200.
- **Observed:**
  - An animated teal simulation of an axial compressor, whose caption says the static blades are the stators.
  - A photograph of an opened compressor (caption: "The axial compressor in a Pratt & Whitney TF30 turbofan engine") showing many closely spaced, short, high-count steel-grey blade rows inside a split blue-painted casing.
  - The text states that the area between rotor drum and casing decreases along the flow.
- **Principle:**
  - Real HPC rows are dense (high blade counts), with short blades, small chords and tight spacing.
  - The drum and disks are visible between rows.
  - Metal shows directional machining sheen.
- **Do not copy:** the photograph or that engine's specific geometry.
- **Relevance:** high for the HPC stage (48 rotor and 64 stator count, short chords, machined steel material).

### C6. Wikipedia: Combustor: https://en.wikipedia.org/wiki/Combustor
- **Inspected:** yes. 2026-12-06T16:16:15Z. HTTP 200.
- **Observed:** an anatomy diagram labelling diffuser, snout (cowl), swirler, dome and liner with dilution holes, and casing. Article text distinguishes can, can-annular and annular types.
- **Principle:** the combustor reads from front to back as: diffuser → cowl or snout → dome with swirlers and fuel nozzle → liner with primary and dilution hole rows → exit to the turbine.
- **Do not copy:** the diagram.
- **Relevance:** **high.** It is the structural checklist the combustor generator follows (diffuser, cowls, dome, swirlers, nozzles, liners, dilution rows, cases).

### C7. Wikimedia Commons search "turbofan fan blades"
URL: https://commons.wikimedia.org/w/index.php?search=turbofan+fan+blades&title=Special:MediaSearch&type=image
- **Inspected:** yes. 2026-12-06T16:16:31Z. HTTP 200. Search results grid only. Individual files were not opened and no file was downloaded.
- **Observed (15 thumbnails):**
  - Museum and maintenance views of fan faces: metallic blades with strong twist from root to tip, and one gold-anodised exhibit.
  - Exposed compressor drums.
  - An engine on a test stand.
  - An annotated close-up of a blade root showing the dovetail form, with fracture and discolouration labels.
- **Principle:**
  - Blade twist is the first thing that reads in a fan face.
  - The blade root (dovetail into the disk) is a key realism cue in macro views.
  - Blade metal shows streaky, directional reflections.
- **Do not copy:** any image.
- **Relevance:** high for the fan blade macro (evidence item 3) and the titanium streak direction.

### C8. Wikimedia Commons search "turbofan cutaway museum"
URL: https://commons.wikimedia.org/w/index.php?search=turbofan+cutaway+museum&title=Special:MediaSearch&type=image
- **Inspected:** yes. 2026-12-06T16:16:48Z. HTTP 200. Thumbnails only.
- **Observed (9 thumbnails):**
  - Museum-sectioned engines in polished and brushed metal, with fan faces and compressor drums exposed through cut-back casings.
  - In at least one exhibit the **cut faces are painted red**.
  - Two printed cutaway illustrations of a small turbofan (poster style, numbered legend).
- **Principle:**
  - Sectioning convention: the cut face is painted a flat accent colour so the viewer reads where the material was removed.
  - This gives a factual, non-alarming role for the brand red on cut faces in cutaway modes.
- **Do not copy:** any image or exhibit layout.
- **Relevance:** **high** for the cutaway look and brand coherence (rubric J).

### C9. Wikimedia Commons search "annular combustor liner"
URL: https://commons.wikimedia.org/w/index.php?search=annular+combustor+liner&title=Special:MediaSearch&type=image
- **Inspected:** yes. 2026-12-06T16:20:26Z. HTTP 200. Only 2 results.
- **Observed:**
  - (1) A flat orange and teal schematic quadrant of an annular section with a ring of holes.
  - (2) A rendered or photographed annular combustor liner in warm metal, showing **stepped, overlapping liner panels with rows of slots and holes** running around the circumference.
- **Principle:**
  - Liner walls are stepped (louvre and cooling-slot overlaps), not smooth cylinders.
  - Hole rows read as a regular circumferential rhythm.
- **Do not copy:** either image.
- **Relevance:** **high.** Confirms the stepped-liner profile and hole rhythm in `combustor.py`.

### C10. Wikimedia Commons search "jet engine combustion chamber"
URL: https://commons.wikimedia.org/w/index.php?search=jet+engine+combustion+chamber&title=Special:MediaSearch&type=image
- **Inspected:** yes. 2026-12-06T16:21:29Z. HTTP 200. 85 results, thumbnails only.
- **Observed:**
  - Combustor ring schematics with hole patterns.
  - A sectioned engine with red-painted cut faces.
  - Museum combustion cans with heat-discoloured (straw and bronze) metal.
  - A dressed engine core with external pipework.
  - A close view of an annular combustor interior.
  - Numerous unrelated items (aircraft, rockets).
- **Principle:**
  - Hot-section metal shows a heat-discolouration gradient (straw → bronze → blue-grey) that is uneven and localised, not a uniform tint.
  - This supports a subtle, illustrative heat tint along the liner.
- **Do not copy:** any image.
- **Relevance:** high for the nickel liner material and heat-tint restraint.

---

## Synthesis: principles carried into Phase 1A

1. **Palette in light, not paint.** Teal and Ocean live in the environment and falloff (B3, A4). Parts keep neutral alloy colours. Red appears only on cutaway section faces (C8) and as a subtle illustrative heat tint (C10).
2. **Satin, not chrome.** Mid-roughness metals with directional machining or brushing (B5, C5, C7).
3. **Detail density hierarchy.** A calm fan case, a dense core. Bolt rings, bosses, nozzles and pipes make hardware read as real (B2).
4. **Structure follows the textbook order.** Fan → splitter → compressor rows (alternating rotor and stator) → diffuser → dome and swirlers → stepped liners with dilution rows → turbine (C1, C2, C6, C9).
5. **Framing.** A nose-on fan as the identity image (B1). A low 3/4 hero with a dark falloff and a quiet field reserved for type (A3, A4).
6. **Avoid:** particle and glow clichés (A1), card-grid showcase layouts (A8), and toy low-poly forms (A2).
